import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/lib/permissions";
import { calculateAgeFromYob } from "@/lib/validation";
import {
  computeSherullahQuota,
  evaluateJaaliEligibility,
} from "@/lib/sherullah";
import { evaluateMemberRule, loadPhase3Config } from "@/lib/phase3-seating";
import type { MemberProfile, Phase3SeatingRule } from "@/types/database";

const RIBA_GUIDELINE_REASON = "Deemed not eligible as per guidelines";

async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null }>
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await fetchPage(from, from + 999);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < 1000) break;
  }
  return all;
}

function sanitizeRibaReason(reason: string): string {
  if (/riba/i.test(reason)) {
    return RIBA_GUIDELINE_REASON;
  }
  return reason;
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    !hasPermission(
      ctx.role,
      ctx.adminAccessMode,
      ctx.adminPermissions,
      "admin:allocation_simulator"
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: sherullahEvents } = await admin
    .from("events")
    .select("id, title, sherullah_phase, event_type")
    .eq("event_type", "sherullah")
    .order("created_at", { ascending: false });

  const requestedEventId = request.nextUrl.searchParams.get("eventId");
  const selectedEvent =
    (sherullahEvents || []).find((e) => e.id === requestedEventId) ||
    (sherullahEvents || [])[0] ||
    null;

  const query = (request.nextUrl.searchParams.get("q") || "").trim();

  if (!selectedEvent) {
    return NextResponse.json({
      events: [],
      selectedEvent: null,
      quotaContext: null,
      hofGroups: [],
      totalHofMatches: 0,
      truncated: false,
    });
  }

  const [
    quotaSummary,
    phase3Cfg,
    { data: rulesRaw },
    { data: slots },
    { data: regsRaw },
    allMembersRaw,
    allSignups,
  ] = await Promise.all([
    computeSherullahQuota(admin, selectedEvent.id),
    loadPhase3Config(admin),
    admin
      .from("phase3_seating_rules")
      .select("*")
      .order("priority_no", { ascending: true }),
    admin
      .from("event_days_slots")
      .select("id, event_date, is_lailat_ul_qadr")
      .eq("event_id", selectedEvent.id),
    admin
      .from("sherullah_member_registrations")
      .select("*")
      .eq("event_id", selectedEvent.id),
    fetchAllPages<MemberProfile>((from, to) =>
      admin
        .from("member_profiles")
        .select("*")
        .order("hof_id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPages<{
      id: string;
      slot_id: string;
      its_number: string;
      seat_id: string | null;
      seat_published: boolean;
      status: string;
    }>((from, to) =>
      admin
        .from("event_signups")
        .select("id, slot_id, its_number, seat_id, seat_published, status")
        .eq("event_id", selectedEvent.id)
        .eq("status", "confirmed")
        .range(from, to)
    ),
  ]);

  const quotaContext = {
    rawJaaliSeatsPerDay: quotaSummary.rawJaaliSeatsPerDay,
    reservedJaaliPerDay: quotaSummary.reservedJaaliPerDay,
    jaaliSeatsPerDay: quotaSummary.jaaliSeatsPerDay,
    nonLqDays: quotaSummary.nonLqDays,
    weekendDays: quotaSummary.weekendDays,
    totalSeatDays: quotaSummary.totalSeatDays,
    weightedDemand: quotaSummary.weightedDemand,
    fairShareRate: quotaSummary.fairShareRate,
    dailyQuota: quotaSummary.dailyQuota,
    weekendQuota: quotaSummary.weekendQuota,
    eligibleRequestingMembers: quotaSummary.eligibleRequestingMembers,
  };

  if (!query) {
    return NextResponse.json({
      events: sherullahEvents || [],
      selectedEvent,
      quotaContext,
      hofGroups: [],
      totalHofMatches: 0,
      truncated: false,
    });
  }

  const qLower = query.toLowerCase();
  const matchedHofIdsOrdered: string[] = [];
  const seenHof = new Set<string>();

  for (const m of allMembersRaw) {
    const fullName = [m.first_name, m.middle_name, m.last_name]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const isMatch =
      m.its_number.toLowerCase().includes(qLower) ||
      (m.hof_id || "").toLowerCase().includes(qLower) ||
      fullName.includes(qLower);
    if (isMatch) {
      const hofKey = m.hof_id || m.its_number;
      if (!seenHof.has(hofKey)) {
        seenHof.add(hofKey);
        matchedHofIdsOrdered.push(hofKey);
      }
    }
  }

  const totalHofMatches = matchedHofIdsOrdered.length;
  const maxGroups = 5;
  const truncated = totalHofMatches > maxGroups;
  const selectedHofIds = matchedHofIdsOrdered.slice(0, maxGroups);

  const membersByHof = new Map<string, MemberProfile[]>();
  for (const m of allMembersRaw) {
    const hofKey = m.hof_id || m.its_number;
    if (!selectedHofIds.includes(hofKey)) continue;
    if (!membersByHof.has(hofKey)) membersByHof.set(hofKey, []);
    membersByHof.get(hofKey)!.push(m);
  }

  const regByIts = new Map((regsRaw || []).map((r) => [r.its_number, r]));
  const nonLqSlotIds = new Set(
    (slots || []).filter((s) => !s.is_lailat_ul_qadr).map((s) => s.id)
  );
  const lqSlot = (slots || []).find((s) => s.is_lailat_ul_qadr) || null;

  const nonLqSignupsByIts = new Map<string, { confirmed: number; jaaliAssigned: number }>();
  const lqSignupByIts = new Map<
    string,
    { seat_id: string | null; seat_published: boolean }
  >();
  const assignedLqSeatIds = new Set<string>();

  for (const su of allSignups) {
    if (nonLqSlotIds.has(su.slot_id)) {
      const cur = nonLqSignupsByIts.get(su.its_number) || {
        confirmed: 0,
        jaaliAssigned: 0,
      };
      cur.confirmed += 1;
      if (su.seat_id) cur.jaaliAssigned += 1;
      nonLqSignupsByIts.set(su.its_number, cur);
    }
    if (lqSlot && su.slot_id === lqSlot.id) {
      lqSignupByIts.set(su.its_number, {
        seat_id: su.seat_id,
        seat_published: su.seat_published,
      });
      if (su.seat_id) assignedLqSeatIds.add(su.seat_id);
    }
  }

  const lqSeatMetaMap = new Map<
    string,
    { seat_number: string; zone_name: string; floor_name: string }
  >();
  if (assignedLqSeatIds.size > 0) {
    const { data: seatRows } = await admin
      .from("seats")
      .select("id, seat_number, zone:seat_zones(zone_name, floor_name)")
      .in("id", Array.from(assignedLqSeatIds));
    for (const s of seatRows || []) {
      const zoneObj = s.zone as unknown as
        | { zone_name?: string; floor_name?: string }
        | null;
      lqSeatMetaMap.set(s.id, {
        seat_number: s.seat_number,
        zone_name: zoneObj?.zone_name || "Unknown Zone",
        floor_name: zoneObj?.floor_name || "Floor 1",
      });
    }
  }

  const rules = (rulesRaw || []) as Phase3SeatingRule[];
  const getAge = (m: MemberProfile) =>
    typeof m.age === "number" && Number.isFinite(m.age)
      ? m.age
      : calculateAgeFromYob(m.yob);

  const hofGroups = await Promise.all(
    selectedHofIds.map(async (hofId) => {
      const fam = [...(membersByHof.get(hofId) || [])].sort((a, b) => {
        if (a.its_number === hofId && b.its_number !== hofId) return -1;
        if (b.its_number === hofId && a.its_number !== hofId) return 1;
        return getAge(b) - getAge(a);
      });

      const hofHasRiba = fam.some(
        (f) => String(f.riba || "").trim().toUpperCase() === "Y"
      );
      const hasYoungChild = fam.some(
        (m) => getAge(m) <= phase3Cfg.jaaliChildMaxAge
      );
      let guardianIts: string | null = null;
      if (hasYoungChild) {
        const adultsInRange = fam.filter((m) => {
          const a = getAge(m);
          return a >= phase3Cfg.jaaliAdultMinAge && a <= phase3Cfg.jaaliAdultMaxAge;
        });
        if (adultsInRange.length > 0) {
          guardianIts = adultsInRange.reduce((best, cur) =>
            getAge(cur) > getAge(best) ? cur : best
          ).its_number;
        }
      }

      const members = await Promise.all(
        fam.map(async (m) => {
          const age = getAge(m);
          const reg = regByIts.get(m.its_number) || null;
          const nonLqInfo = nonLqSignupsByIts.get(m.its_number) || {
            confirmed: 0,
            jaaliAssigned: 0,
          };
          const lqSu = lqSignupByIts.get(m.its_number) || null;

          const attendanceInput = {
            daily: Boolean(reg?.daily),
            weekend_only: Boolean(reg?.weekend_only),
            layali_fadhela: Boolean(reg?.layali_fadhela),
            lailat_ul_qadr: Boolean(reg?.lailat_ul_qadr),
          };

          const rawEligibility = await evaluateJaaliEligibility({
            admin,
            member: m,
            familyInHof: fam,
            chairNeeded: Boolean(reg?.chair_needed),
            attendance: attendanceInput,
          });

          const sanitizedReasons = Array.from(
            new Set(rawEligibility.reasons.map(sanitizeRibaReason))
          );

          const quotaEntry = quotaSummary.memberQuotas[m.its_number];
          const fallbackDays = reg?.daily
            ? quotaSummary.nonLqDays
            : reg?.weekend_only
            ? quotaSummary.weekendDays
            : 0;
          const signedUpDays =
            nonLqInfo.confirmed > 0 ? nonLqInfo.confirmed : fallbackDays;

          const jaaliTrace: string[] = [];
          if (!reg) {
            jaaliTrace.push("Not registered for this Sherullah event.");
          } else {
            jaaliTrace.push(
              `Registration pattern: ${
                reg.daily
                  ? "Daily"
                  : reg.weekend_only
                  ? "Weekend Only"
                  : reg.layali_fadhela
                  ? "Layali Fadhela"
                  : reg.lailat_ul_qadr
                  ? "Lailat-ul Qadr Only"
                  : "Custom"
              } | Jaali Requested: ${reg.jaali_requested ? "Yes" : "No"}`
            );
          }

          if (!rawEligibility.eligible) {
            jaaliTrace.push(
              `Eligibility check failed: ${sanitizedReasons.join("; ")}`
            );
          } else if (!reg) {
            jaaliTrace.push("Meets profile & age eligibility, awaiting registration.");
          } else if (!reg.jaali_requested) {
            jaaliTrace.push("Eligible for Jaali, but Jaali was not requested.");
          } else {
            const rawWeighted = quotaSummary.fairShareRate * signedUpDays;
            jaaliTrace.push(
              `Supply / Demand Fair-Share Rate = ${quotaSummary.totalSeatDays} seat-days ÷ ${quotaSummary.weightedDemand} demand-days = ${(
                quotaSummary.fairShareRate * 100
              ).toFixed(1)}%`
            );
            jaaliTrace.push(
              `Member signed-up / pattern days = ${signedUpDays} → ${(
                quotaSummary.fairShareRate * 100
              ).toFixed(1)}% × ${signedUpDays} = ${rawWeighted.toFixed(2)} → Quota = ${
                quotaEntry?.quota ?? 0
              } day(s)`
            );
          }

          // LQ Seating simulation
          const attendingLq = Boolean(
            lqSu || reg?.daily || reg?.lailat_ul_qadr
          );
          const isGuardian = guardianIts === m.its_number;
          const rec = evaluateMemberRule(
            { ...m, age, chair_needed: Boolean(reg?.chair_needed) },
            isGuardian,
            hofHasRiba,
            rules,
            phase3Cfg
          );

          const matchedRibaRule =
            hofHasRiba && /riba/i.test(rec.ruleName);
          const displayRuleName = matchedRibaRule
            ? "Guidelines-Based Seating"
            : rec.ruleName;

          const lqTrace: string[] = [];
          if (!attendingLq) {
            lqTrace.push(
              "Not marked as attending Lailat-ul Qadr (no LQ signup, Daily = N, Lailat-ul Qadr = N)."
            );
          } else {
            if (m.is_vip) lqTrace.push("Profile flag: VIP = Yes");
            if (m.chair || reg?.chair_needed) {
              lqTrace.push(`Chair needed = Yes (Age ${age})`);
            }
            if (isGuardian) {
              lqTrace.push(
                `Designated guardian in HOF for child ≤ ${phase3Cfg.jaaliChildMaxAge} (oldest adult ${phase3Cfg.jaaliAdultMinAge}–${phase3Cfg.jaaliAdultMaxAge})`
              );
            }
            if (hofHasRiba) {
              lqTrace.push(RIBA_GUIDELINE_REASON);
            }
            lqTrace.push(
              `Matched Rule: Priority ${rec.priority} — ${displayRuleName} (Seat Type: ${rec.targetSeatType.toUpperCase()})`
            );
            if (rec.zoneSteps.length > 0) {
              lqTrace.push(
                `Target Zones (in order): ${rec.zoneSteps
                  .map((z) => z.zone_name)
                  .join(" → ")}`
              );
            }
          }

          const actualSeatMeta =
            lqSu?.seat_id ? lqSeatMetaMap.get(lqSu.seat_id) || null : null;

          return {
            its_number: m.its_number,
            hof_id: m.hof_id,
            full_name: [m.title, m.first_name, m.middle_name, m.last_name]
              .filter(Boolean)
              .join(" "),
            age,
            is_hof_self: m.its_number === hofId,
            guest: Boolean(m.guest),
            chair: Boolean(m.chair || reg?.chair_needed),
            is_vip: Boolean(m.is_vip),
            registered: Boolean(reg),
            jaali: {
              eligible: rawEligibility.eligible,
              requested: Boolean(reg?.jaali_requested),
              reasons: sanitizedReasons,
              signedUpDays,
              quota:
                rawEligibility.eligible && reg?.jaali_requested
                  ? quotaEntry?.quota ?? 0
                  : 0,
              assignedDays: nonLqInfo.jaaliAssigned,
              trace: jaaliTrace,
            },
            lq: {
              attending: attendingLq,
              priority: rec.priority,
              ruleName: displayRuleName,
              guidelineNotice: hofHasRiba ? RIBA_GUIDELINE_REASON : null,
              targetSeatType: rec.targetSeatType,
              targetZones: rec.zoneSteps.map((z) => z.zone_name),
              isGuardian,
              actualSeat: actualSeatMeta
                ? {
                    seatNumber: actualSeatMeta.seat_number,
                    zoneName: actualSeatMeta.zone_name,
                    floorName: actualSeatMeta.floor_name,
                    published: Boolean(lqSu?.seat_published),
                  }
                : null,
              trace: lqTrace,
            },
          };
        })
      );

      const hofHead =
        fam.find((m) => m.its_number === hofId) || fam[0] || null;

      return {
        hof_id: hofId,
        hof_name: hofHead
          ? [hofHead.title, hofHead.first_name, hofHead.middle_name, hofHead.last_name]
              .filter(Boolean)
              .join(" ")
          : hofId,
        memberCount: members.length,
        guidelineNotice: hofHasRiba ? RIBA_GUIDELINE_REASON : null,
        members,
      };
    })
  );

  return NextResponse.json({
    events: sherullahEvents || [],
    selectedEvent,
    quotaContext,
    hofGroups,
    totalHofMatches,
    truncated,
  });
}
