import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasAnyKpiPermission, hasPermission } from "@/lib/permissions";
import { calculateAgeFromYob } from "@/lib/validation";
import { computeSherullahQuota } from "@/lib/sherullah";
import { computeLqCapacityDemand } from "@/lib/phase3-seating";
import { resolveVersionIdsForSlots } from "@/lib/seat-master";

const BOOKABLE_TYPES = [
  "general",
  "jaali",
  "chair",
  "plus_child",
  "child",
  "vip",
] as const;

type BookableType = (typeof BOOKABLE_TYPES)[number];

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

function emptyTypeCounts(): Record<BookableType, number> {
  return {
    general: 0,
    jaali: 0,
    chair: 0,
    plus_child: 0,
    child: 0,
    vip: 0,
  };
}

function normalizeSeatType(raw: string | null | undefined): BookableType | null {
  if (!raw || raw === "standard") return "general";
  if (raw === "aisle" || raw === "blocked") return null;
  if ((BOOKABLE_TYPES as readonly string[]).includes(raw)) {
    return raw as BookableType;
  }
  return "general";
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    !hasAnyKpiPermission(ctx.role, ctx.adminAccessMode, ctx.adminPermissions)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const canKpi = (kpiId: string) =>
    hasPermission(ctx.role, ctx.adminAccessMode, ctx.adminPermissions, `kpi:${kpiId}`);

  const allowedKpis = [
    "seating",
    "members",
    "sherullah_quota",
    "sherullah_unsigned",
    "lq_capacity",
    "rolling_attendance",
  ].filter(canKpi);

  const admin = createAdminClient();
  const [{ data: versions, error: vErr }, { data: rawCollections }] =
    await Promise.all([
      admin
        .from("seat_master_versions")
        .select("id, version_name, is_active")
        .order("created_at", { ascending: false }),
      admin
        .from("seat_master_collections")
        .select(
          "id, collection_name, is_active, items:seat_master_collection_items(version_id, sort_order)"
        )
        .eq("is_active", true)
        .order("collection_name", { ascending: true }),
    ]);

  if (vErr) {
    return NextResponse.json({ error: vErr.message }, { status: 500 });
  }

  const collections = (rawCollections || []).map((c) => ({
    id: c.id,
    collection_name: c.collection_name,
    is_active: c.is_active,
    version_ids: (
      (c.items || []) as Array<{ version_id: string; sort_order: number }>
    )
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((i) => i.version_id)
      .filter(Boolean),
  }));

  const requestedVersionId = request.nextUrl.searchParams.get("versionId");
  const activeVersions = (versions || []).filter((v) => v.is_active);
  const defaultSelection =
    collections.length > 0
      ? `collection:${collections[0].id}`
      : activeVersions[0]?.id || (versions || [])[0]?.id || null;
  const effectiveSelection = requestedVersionId || defaultSelection;

  let targetVersionIds: string[] = [];
  if (effectiveSelection?.startsWith("collection:")) {
    const colId = effectiveSelection.slice("collection:".length);
    const col = collections.find((c) => c.id === colId);
    targetVersionIds = col ? col.version_ids : [];
  } else if (effectiveSelection) {
    const ver = (versions || []).find((v) => v.id === effectiveSelection);
    if (ver) targetVersionIds = [ver.id];
  }

  const versionNameById = new Map(
    (versions || []).map((v) => [v.id, v.version_name])
  );

  if (targetVersionIds.length === 0) {
    return NextResponse.json({
      versions: versions || [],
      collections: collections.map(({ id, collection_name, is_active }) => ({
        id,
        collection_name,
        is_active,
      })),
      selectedVersionId: effectiveSelection,
      totalCapacity: 0,
      bySeatType: emptyTypeCounts(),
      byFloor: [],
    });
  }

  const { data: zones, error: zErr } = await admin
    .from("seat_zones")
    .select("id, version_id, zone_name, floor_name, row_band, position, seats(seat_type)")
    .in("version_id", targetVersionIds)
    .order("floor_name", { ascending: true })
    .order("row_band", { ascending: true })
    .order("created_at", { ascending: true });

  if (zErr) {
    return NextResponse.json({ error: zErr.message }, { status: 500 });
  }

  const totalByType = emptyTypeCounts();
  let totalCapacity = 0;

  const floorMap = new Map<
    string,
    {
      floor_name: string;
      total: number;
      byType: Record<BookableType, number>;
      sections: Array<{
        id: string;
        zone_name: string;
        position: string;
        total: number;
        byType: Record<BookableType, number>;
      }>;
    }
  >();

  for (const z of zones || []) {
    const rawFloor = z.floor_name || "Floor 1";
    const verName = versionNameById.get(z.version_id);
    const floor =
      targetVersionIds.length > 1 && verName
        ? `${verName} — ${rawFloor}`
        : rawFloor;
    if (!floorMap.has(floor)) {
      floorMap.set(floor, {
        floor_name: floor,
        total: 0,
        byType: emptyTypeCounts(),
        sections: [],
      });
    }
    const floorEntry = floorMap.get(floor)!;
    const secCounts = emptyTypeCounts();
    let secTotal = 0;

    for (const s of (z.seats || []) as Array<{ seat_type: string | null }>) {
      const normalized = normalizeSeatType(s.seat_type);
      if (!normalized) continue;
      secCounts[normalized] += 1;
      secTotal += 1;
      floorEntry.byType[normalized] += 1;
      floorEntry.total += 1;
      totalByType[normalized] += 1;
      totalCapacity += 1;
    }

    floorEntry.sections.push({
      id: z.id,
      zone_name: z.zone_name,
      position: z.position || "full",
      total: secTotal,
      byType: secCounts,
    });
  }

  const [{ data: membersRaw }, { data: ageSettings }] = await Promise.all([
    admin
      .from("member_profiles")
      .select("its_number, hof_id, first_name, middle_name, last_name, yob, guest, chair"),
    admin
      .from("app_settings")
      .select("setting_key, setting_value")
      .in("setting_key", [
        "jaali_child_max_age",
        "jaali_adult_min_age",
        "jaali_adult_max_age",
      ]),
  ]);

  let childMaxAge = 6;
  let adultMinAge = 18;
  let adultMaxAge = 60;
  for (const s of ageSettings || []) {
    const val = Number(s.setting_value);
    if (!Number.isFinite(val) || val < 0) continue;
    if (s.setting_key === "jaali_child_max_age") childMaxAge = val;
    if (s.setting_key === "jaali_adult_min_age") adultMinAge = val;
    if (s.setting_key === "jaali_adult_max_age") adultMaxAge = val;
  }

  const ageGroups = {
    "0-6": 0,
    "7-13": 0,
    "14-18": 0,
    "19-26": 0,
    "27-69": 0,
    ">=70": 0,
  };
  let guestCount = 0;
  let chairCount = 0;

  type HofMemberItem = {
    hof_id: string;
    its_number: string;
    name: string;
    last_name: string;
    age: number;
    redX?: boolean;
  };
  const byHofMap = new Map<string, HofMemberItem[]>();

  for (const m of membersRaw || []) {
    const age = calculateAgeFromYob(m.yob);
    if (m.guest) guestCount += 1;
    if (m.chair) chairCount += 1;

    if (age <= 6) ageGroups["0-6"] += 1;
    else if (age <= 13) ageGroups["7-13"] += 1;
    else if (age <= 18) ageGroups["14-18"] += 1;
    else if (age <= 26) ageGroups["19-26"] += 1;
    else if (age <= 69) ageGroups["27-69"] += 1;
    else ageGroups[">=70"] += 1;

    const hofId = m.hof_id || "—";
    if (!byHofMap.has(hofId)) byHofMap.set(hofId, []);
    byHofMap.get(hofId)!.push({
      hof_id: hofId,
      its_number: m.its_number,
      name: `${m.first_name} ${m.last_name}`.trim(),
      last_name: (m.last_name || "").trim(),
      age,
    });
  }

  let multiAdultHofCount = 0;
  const multiAdultMembers: HofMemberItem[] = [];
  let singleAdultHofCount = 0;
  const singleAdultMembers: HofMemberItem[] = [];

  for (const [, fam] of byHofMap.entries()) {
    const hasChildLe6 = fam.some((m) => m.age <= childMaxAge);
    if (!hasChildLe6) continue;

    // Count adults aged adultMinAge..adultMaxAge only (exclude > adultMaxAge)
    const adultsInRange = fam.filter(
      (m) => m.age >= adultMinAge && m.age <= adultMaxAge
    );

    if (adultsInRange.length > 1) {
      multiAdultHofCount += 1;
      const maxAdult = adultsInRange.reduce((best, cur) =>
        cur.age > best.age ? cur : best
      );
      const flaggedFam = fam.map((m) => ({
        ...m,
        redX: m.age <= 13 || m.its_number === maxAdult.its_number,
      }));
      multiAdultMembers.push(...flaggedFam);
    } else {
      singleAdultHofCount += 1;
      const maxAdult =
        adultsInRange.length > 0
          ? adultsInRange.reduce((best, cur) => (cur.age > best.age ? cur : best))
          : null;
      const flaggedFam = fam.map((m) => ({
        ...m,
        redX: m.age <= 13 || (maxAdult !== null && m.its_number === maxAdult.its_number),
      }));
      singleAdultMembers.push(...flaggedFam);
    }
  }

  const sortByLastNameHofAndAgeDesc = (a: HofMemberItem, b: HofMemberItem) => {
    const lnCmp = a.last_name.localeCompare(b.last_name, undefined, {
      sensitivity: "base",
    });
    if (lnCmp !== 0) return lnCmp;
    const hofCmp = a.hof_id.localeCompare(b.hof_id);
    if (hofCmp !== 0) return hofCmp;
    return b.age - a.age;
  };

  multiAdultMembers.sort(sortByLastNameHofAndAgeDesc);
  singleAdultMembers.sort(sortByLastNameHofAndAgeDesc);

  const memberKpis = {
    totalMembers: (membersRaw || []).length,
    guestCount,
    chairCount,
    ageGroups,
    ageThresholds: { childMaxAge, adultMinAge, adultMaxAge },
    hofGroups: {
      childLe6MultiAdult: {
        hofCount: multiAdultHofCount,
        members: multiAdultMembers,
      },
      childLe6SingleOrNoAdult: {
        hofCount: singleAdultHofCount,
        members: singleAdultMembers,
      },
    },
  };

  // Sherullah Jaali Quota KPI
  const { data: sherullahEvents } = await admin
    .from("events")
    .select("id, title, sherullah_phase")
    .eq("event_type", "sherullah")
    .order("created_at", { ascending: false });

  const requestedEventId = request.nextUrl.searchParams.get("sherullahEventId");
  const targetSherullah =
    (sherullahEvents || []).find((e) => e.id === requestedEventId) ||
    (sherullahEvents || [])[0] ||
    null;

  let sherullahQuotaKpi = null;
  let lqCapacityDemand = null;
  let sherullahUnsignedKpi = null;
  if (targetSherullah) {
    const [
      quotaSummary,
      { data: ineligibleRegs },
      { data: lqSlots },
      { data: allShRegs },
      allShSignups,
    ] = await Promise.all([
      computeSherullahQuota(admin, targetSherullah.id),
      admin
        .from("sherullah_member_registrations")
        .select(
          "its_number, jaali_ineligible_reasons, member:member_profiles(hof_id, first_name, last_name)"
        )
        .eq("event_id", targetSherullah.id)
        .eq("jaali_eligible", false),
      admin
        .from("event_days_slots")
        .select("id")
        .eq("event_id", targetSherullah.id)
        .eq("is_lailat_ul_qadr", true)
        .order("event_date", { ascending: true })
        .limit(1),
      admin
        .from("sherullah_member_registrations")
        .select(
          "its_number, daily, weekend_only, layali_fadhela, lailat_ul_qadr, jaali_eligible, jaali_requested, jaali_quota_days"
        )
        .eq("event_id", targetSherullah.id),
      fetchAllPages<{ its_number: string }>((from, to) =>
        admin
          .from("event_signups")
          .select("its_number")
          .eq("event_id", targetSherullah.id)
          .eq("status", "confirmed")
          .range(from, to)
      ),
    ]);

    const signedUpSet = new Set<string>([
      ...(allShRegs || []).map((r) => r.its_number),
      ...(allShSignups || []).map((s) => s.its_number),
    ]);

    const unsignedAgeGroups = {
      "7-13": 0,
      "14-18": 0,
      "19-26": 0,
      "27-69": 0,
      ">=70": 0,
    };
    const unsignedMembers: HofMemberItem[] = [];
    let totalEligibleMembers = 0;
    let signedUpCount = 0;

    for (const m of membersRaw || []) {
      const age = calculateAgeFromYob(m.yob);
      if (age < 7) continue;
      totalEligibleMembers += 1;
      if (signedUpSet.has(m.its_number)) {
        signedUpCount += 1;
        continue;
      }
      if (age <= 13) unsignedAgeGroups["7-13"] += 1;
      else if (age <= 18) unsignedAgeGroups["14-18"] += 1;
      else if (age <= 26) unsignedAgeGroups["19-26"] += 1;
      else if (age <= 69) unsignedAgeGroups["27-69"] += 1;
      else unsignedAgeGroups[">=70"] += 1;

      unsignedMembers.push({
        hof_id: m.hof_id,
        its_number: m.its_number,
        name: `${m.first_name} ${m.last_name}`.trim(),
        last_name: m.last_name || "",
        age,
      });
    }

    unsignedMembers.sort((a, b) => {
      const ln = a.last_name.localeCompare(b.last_name);
      if (ln !== 0) return ln;
      const hof = a.hof_id.localeCompare(b.hof_id);
      if (hof !== 0) return hof;
      return b.age - a.age;
    });

    sherullahUnsignedKpi = {
      eventId: targetSherullah.id,
      totalEligibleMembers,
      signedUpCount,
      notSignedUpCount: unsignedMembers.length,
      ageGroups: unsignedAgeGroups,
      unsignedMembers,
    };

    if (lqSlots && lqSlots.length > 0) {
      lqCapacityDemand = await computeLqCapacityDemand(
        admin,
        targetSherullah.id,
        lqSlots[0].id
      );
    }

    const memberByIts = new Map(
      (membersRaw || []).map((m) => [m.its_number, m])
    );
    const eligibleQuotaMembers = (allShRegs || [])
      .filter((r) => r.jaali_eligible && r.jaali_requested)
      .map((r) => {
        const mp = memberByIts.get(r.its_number);
        const qInfo = quotaSummary.memberQuotas[r.its_number];
        const signupType = r.daily
          ? "Daily"
          : r.weekend_only
          ? "Weekend"
          : r.layali_fadhela
          ? "Layali Fadhela"
          : "Custom";
        return {
          its_number: r.its_number,
          hof_id: mp?.hof_id || "—",
          name: mp
            ? [mp.first_name, mp.middle_name, mp.last_name]
                .filter(Boolean)
                .join(" ")
                .trim()
            : r.its_number,
          signupType,
          isDaily: Boolean(r.daily),
          signedUpDays: qInfo?.signedUpDays ?? 0,
          calculatedQuota: qInfo?.quota ?? 0,
          assignedQuota: Number(r.jaali_quota_days) || 0,
        };
      })
      .sort(
        (a, b) =>
          b.signedUpDays - a.signedUpDays || a.name.localeCompare(b.name)
      );

    sherullahQuotaKpi = {
      ...quotaSummary,
      eligibleQuotaMembers,
      ineligibleMembers: (ineligibleRegs || []).map((r) => {
        const mp = (r as unknown as {
          member?: { hof_id: string; first_name: string; last_name: string };
        }).member;
        return {
          its_number: r.its_number,
          hof_id: mp?.hof_id || "—",
          name: mp ? `${mp.first_name} ${mp.last_name}` : r.its_number,
          reasons: r.jaali_ineligible_reasons || [],
        };
      }),
    };
  }

  // Rolling 5 Event Days Attendance KPI
  const todayLa = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const { data: upcomingSlotsRaw } = await admin
    .from("event_days_slots")
    .select(
      "id, event_id, sub_event_name, event_date, time_slot_label, seat_master_enabled, seat_master_version_id, seat_master_collection_id, event:events!inner(id, title, is_active)"
    )
    .gte("event_date", todayLa)
    .eq("event.is_active", true)
    .order("event_date", { ascending: true })
    .order("time_slot_label", { ascending: true })
    .limit(5);

  const upcomingSlots = (upcomingSlotsRaw || []) as unknown as Array<{
    id: string;
    event_id: string;
    sub_event_name: string | null;
    event_date: string;
    time_slot_label: string;
    seat_master_enabled: boolean;
    seat_master_version_id: string | null;
    seat_master_collection_id: string | null;
    event: { id: string; title: string; is_active: boolean };
  }>;

  const upcomingSlotIds = upcomingSlots.map((s) => s.id);
  const slotVersionsMap = await resolveVersionIdsForSlots(
    admin,
    upcomingSlots.filter((s) => s.seat_master_enabled)
  );
  const versionIdsForSlots = Array.from(
    new Set(Array.from(slotVersionsMap.values()).flat())
  );

  const [slotSignupsRaw, { data: slotZonesRaw }] = await Promise.all([
    upcomingSlotIds.length > 0
      ? fetchAllPages<{ slot_id: string; its_number: string; seat_id: string | null }>(
          (from, to) =>
            admin
              .from("event_signups")
              .select("slot_id, its_number, seat_id")
              .in("slot_id", upcomingSlotIds)
              .eq("status", "confirmed")
              .range(from, to)
        )
      : Promise.resolve([] as Array<{ slot_id: string; its_number: string; seat_id: string | null }>),
    versionIdsForSlots.length > 0
      ? admin
          .from("seat_zones")
          .select("version_id, seats(id, seat_type)")
          .in("version_id", versionIdsForSlots)
      : Promise.resolve({ data: [] as Array<{ version_id: string; seats: Array<{ id: string; seat_type: string }> }> }),
  ]);

  const jaaliSeatsByVersion = new Map<string, Set<string>>();
  for (const z of slotZonesRaw || []) {
    if (!jaaliSeatsByVersion.has(z.version_id)) {
      jaaliSeatsByVersion.set(z.version_id, new Set());
    }
    const set = jaaliSeatsByVersion.get(z.version_id)!;
    for (const st of (z.seats || []) as Array<{ id: string; seat_type: string }>) {
      if (st.seat_type === "jaali") set.add(st.id);
    }
  }

  const memberAgeByIts = new Map<string, number>();
  for (const m of membersRaw || []) {
    memberAgeByIts.set(m.its_number, calculateAgeFromYob(m.yob));
  }

  const rollingFiveDays = upcomingSlots.map((slot) => {
    const suList = (slotSignupsRaw || []).filter((su) => su.slot_id === slot.id);
    const signedUpIts = new Set(suList.map((su) => su.its_number));
    const ageBreakdown = {
      "0-6": 0,
      "7-13": 0,
      "14-25": 0,
      "26-60": 0,
      ">60": 0,
    };

    for (const its of signedUpIts) {
      const age = memberAgeByIts.get(its);
      if (age === undefined) continue;
      if (age <= 6) ageBreakdown["0-6"] += 1;
      else if (age <= 13) ageBreakdown["7-13"] += 1;
      else if (age <= 25) ageBreakdown["14-25"] += 1;
      else if (age <= 60) ageBreakdown["26-60"] += 1;
      else ageBreakdown[">60"] += 1;
    }

    const resolvedVids = slot.seat_master_enabled
      ? slotVersionsMap.get(slot.id) || []
      : [];
    const jaaliSet =
      resolvedVids.length > 0
        ? new Set(
            resolvedVids.flatMap((vid) =>
              Array.from(jaaliSeatsByVersion.get(vid) || [])
            )
          )
        : null;
    const totalJaaliSeats = jaaliSet ? jaaliSet.size : 0;
    const assignedJaaliSeats = jaaliSet
      ? suList.filter((su) => su.seat_id && jaaliSet.has(su.seat_id)).length
      : 0;

    return {
      slotId: slot.id,
      eventId: slot.event_id,
      eventTitle: slot.event?.title || "Event",
      subEventName: slot.sub_event_name || "",
      eventDate: slot.event_date,
      timeSlotLabel: slot.time_slot_label,
      attendanceCount: signedUpIts.size,
      ageBreakdown,
      seatMasterEnabled: Boolean(slot.seat_master_enabled && resolvedVids.length > 0),
      totalJaaliSeats,
      jaaliSeatsNotAssigned: jaaliSet
        ? Math.max(0, totalJaaliSeats - assignedJaaliSeats)
        : null,
      membersNotSignedUp: Math.max(0, (membersRaw || []).length - signedUpIts.size),
      totalMembers: (membersRaw || []).length,
    };
  });

  return NextResponse.json(
    {
      allowedKpis,
      versions: canKpi("seating") ? versions || [] : [],
      collections: canKpi("seating")
        ? collections.map(({ id, collection_name, is_active }) => ({
            id,
            collection_name,
            is_active,
          }))
        : [],
      selectedVersionId: canKpi("seating") ? effectiveSelection : "",
      totalCapacity: canKpi("seating") ? totalCapacity : 0,
      bySeatType: canKpi("seating") ? totalByType : emptyTypeCounts(),
      byFloor: canKpi("seating") ? Array.from(floorMap.values()) : [],
      memberKpis: canKpi("members") ? memberKpis : null,
      sherullahEvents: sherullahEvents || [],
      sherullahQuotaKpi: canKpi("sherullah_quota") ? sherullahQuotaKpi : null,
      sherullahUnsignedKpi: canKpi("sherullah_unsigned") ? sherullahUnsignedKpi : null,
      lqCapacityDemand: canKpi("lq_capacity") ? lqCapacityDemand : null,
      rollingFiveDays: canKpi("rolling_attendance") ? rollingFiveDays : [],
    },
    {
      headers: {
        "Cache-Control": "private, max-age=30, stale-while-revalidate=60",
      },
    }
  );
}
