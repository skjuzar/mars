import { createAdminClient } from "@/lib/supabase/admin";
import { resolveVersionIdsForSlots } from "@/lib/seat-master";
import { calculateAgeFromYob } from "@/lib/validation";
import type { MemberProfile } from "@/types/database";

export interface SherullahConfigSettings {
  reservedJaaliPerDay: number;
  waitlistBonusCapPct: number;
  editLockoutHours: number;
}

export async function getSherullahSettings(
  admin: ReturnType<typeof createAdminClient>
): Promise<SherullahConfigSettings> {
  const defaults: SherullahConfigSettings = {
    reservedJaaliPerDay: 1,
    waitlistBonusCapPct: 25,
    editLockoutHours: 4,
  };
  const { data } = await admin
    .from("app_settings")
    .select("setting_key, setting_value")
    .in("setting_key", [
      "sherullah_reserved_jaali_per_day",
      "sherullah_waitlist_bonus_cap_pct",
      "sherullah_edit_lockout_hours",
    ]);

  for (const row of data || []) {
    const val = Number(row.setting_value);
    if (!Number.isFinite(val) || val < 0) continue;
    if (row.setting_key === "sherullah_reserved_jaali_per_day") {
      defaults.reservedJaaliPerDay = Math.floor(val);
    } else if (row.setting_key === "sherullah_waitlist_bonus_cap_pct") {
      defaults.waitlistBonusCapPct = Math.floor(val);
    } else if (row.setting_key === "sherullah_edit_lockout_hours") {
      defaults.editLockoutHours = Math.floor(val);
    }
  }
  return defaults;
}

/**
 * Checks whether the current time is within `lockoutHours` of the slot's start time (America/Los_Angeles).
 */
export function isWithinEditLockout(
  slot: { event_date: string; start_time?: string | null },
  lockoutHours: number
): boolean {
  if (lockoutHours <= 0 || !slot.event_date) return false;
  const timeStr = (slot.start_time || "18:00").slice(0, 5);
  const approx = new Date(`${slot.event_date}T${timeStr}:00Z`);
  if (Number.isNaN(approx.getTime())) return false;
  const laStr = approx.toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
  const utcStr = approx.toLocaleString("en-US", { timeZone: "UTC" });
  const offsetMs = new Date(utcStr).getTime() - new Date(laStr).getTime();
  const slotStartUtcMs = approx.getTime() + offsetMs;
  const lockoutStartMs = slotStartUtcMs - lockoutHours * 3600 * 1000;
  return Date.now() >= lockoutStartMs;
}

export interface JaaliAttendanceInput {
  daily: boolean;
  weekend_only: boolean;
  layali_fadhela: boolean;
  lailat_ul_qadr: boolean;
}

export async function evaluateJaaliEligibility(params: {
  admin: ReturnType<typeof createAdminClient>;
  member: MemberProfile;
  familyInHof: MemberProfile[];
  chairNeeded: boolean;
  attendance: JaaliAttendanceInput;
}): Promise<{ eligible: boolean; reasons: string[] }> {
  const { admin, member, familyInHof, chairNeeded, attendance } = params;

  const [{ data: ageSettings }, { data: rules }] = await Promise.all([
    admin
      .from("app_settings")
      .select("setting_key, setting_value")
      .in("setting_key", [
        "jaali_child_max_age",
        "jaali_adult_min_age",
        "jaali_adult_max_age",
        "jaali_profile_max_excluded_age",
      ]),
    admin
      .from("seating_rules")
      .select("rule_name, rule_kind, is_active, sequence_no")
      .in("rule_kind", [
        "jaali_eligibility_by_profile",
        "jaali_eligibility_by_age",
        "jaali_eligibility_by_attendance",
      ])
      .order("sequence_no", { ascending: true }),
  ]);

  let childMaxAge = 6;
  let adultMinAge = 18;
  let adultMaxAge = 60;
  let profileMaxExcludedAge = 13;

  for (const s of ageSettings || []) {
    const val = Number(s.setting_value);
    if (!Number.isFinite(val) || val < 0) continue;
    if (s.setting_key === "jaali_child_max_age") childMaxAge = val;
    if (s.setting_key === "jaali_adult_min_age") adultMinAge = val;
    if (s.setting_key === "jaali_adult_max_age") adultMaxAge = val;
    if (s.setting_key === "jaali_profile_max_excluded_age")
      profileMaxExcludedAge = val;
  }

  const isRuleActive = (kind: string) => {
    const found = (rules || []).find((r) => r.rule_kind === kind);
    return found ? found.is_active : true;
  };

  const getAge = (m: MemberProfile) =>
    typeof m.age === "number" && Number.isFinite(m.age)
      ? m.age
      : calculateAgeFromYob(m.yob);
  const memberAge = getAge(member);

  const reasons: string[] = [];

  // Seq 10: Jaali Eligibility by Profile Parameters
  if (isRuleActive("jaali_eligibility_by_profile")) {
    const hasRibaInHof = familyInHof.some(
      (f) => String(f.riba || "").trim().toUpperCase() === "Y"
    );
    if (hasRibaInHof) {
      reasons.push("Profile Parameters: HOF ID has Riba = Y");
    }
    if (member.guest) {
      reasons.push("Profile Parameters: Member Guest = Y");
    }
    if (chairNeeded) {
      reasons.push("Profile Parameters: Chair Needed = Y");
    }
    if (memberAge <= profileMaxExcludedAge) {
      reasons.push(`Profile Parameters: Member Age <= ${profileMaxExcludedAge}`);
    }
  }

  // Seq 20: Jaali Eligibility by Age (HOF ID guardian rule)
  if (isRuleActive("jaali_eligibility_by_age")) {
    const hasYoungChild = familyInHof.some(
      (m) => getAge(m) <= childMaxAge
    );
    if (hasYoungChild) {
      const adultsInRange = familyInHof.filter((m) => {
        const a = getAge(m);
        return a >= adultMinAge && a <= adultMaxAge;
      });
      const maxAdult =
        adultsInRange.length > 0
          ? adultsInRange.reduce((best, cur) =>
              getAge(cur) > getAge(best) ? cur : best
            )
          : null;

      if (memberAge <= 13) {
        reasons.push("Jaali by Age: Member <= 13 in HOF with young child");
      } else if (maxAdult && member.its_number === maxAdult.its_number) {
        reasons.push(
          `Jaali by Age: Oldest adult (${adultMinAge}–${adultMaxAge}) guardian for child <= ${childMaxAge}`
        );
      }
    }
  }

  // Seq 30: Jaali Eligibility by Attendance
  if (isRuleActive("jaali_eligibility_by_attendance")) {
    if (!attendance.daily && !attendance.weekend_only) {
      reasons.push(
        "Attendance: Daily = N and Weekend Only = N (Layali Fadhela / Lailat-ul Qadr only)"
      );
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export function isWeekendDateStr(dateStr: string): boolean {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return false;
  const day = new Date(y, m - 1, d).getDay(); // 0 = Sun, 5 = Fri, 6 = Sat
  return day === 0 || day === 6;
}

export interface SherullahQuotaSummary {
  eventId: string;
  rawJaaliSeatsPerDay: number;
  reservedJaaliPerDay: number;
  jaaliSeatsPerDay: number;
  nonLqDays: number;
  weekendDays: number;
  totalSeatDays: number;
  eligibleDailyMembers: number;
  eligibleWeekendMembers: number;
  eligibleOtherMembers: number;
  eligibleRequestingMembers: number;
  weightedDemand: number;
  fairShareRate: number;
  dailyQuota: number;
  weekendQuota: number;
  allocatedSeatDays: number;
  bufferSeatDays: number;
  totalRegistered: number;
  ineligibleCount: number;
  memberQuotas: Record<string, { signedUpDays: number; quota: number }>;
}

export async function computeSherullahQuota(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string
): Promise<SherullahQuotaSummary> {
  const [{ data: slots }, { data: regs }, shConfig] = await Promise.all([
    admin
      .from("event_days_slots")
      .select(
        "id, event_date, is_lailat_ul_qadr, seat_master_version_id, seat_master_collection_id"
      )
      .eq("event_id", eventId),
    admin
      .from("sherullah_member_registrations")
      .select("*")
      .eq("event_id", eventId),
    getSherullahSettings(admin),
  ]);

  const signups: Array<{ its_number: string; slot_id: string }> = [];
  for (let from = 0; ; from += 1000) {
    const { data: page } = await admin
      .from("event_signups")
      .select("its_number, slot_id")
      .eq("event_id", eventId)
      .eq("status", "confirmed")
      .range(from, from + 999);
    if (!page || page.length === 0) break;
    signups.push(...page);
    if (page.length < 1000) break;
  }

  const nonLqSlots = (slots || []).filter((s) => !s.is_lailat_ul_qadr);
  const nonLqSlotIds = new Set(nonLqSlots.map((s) => s.id));
  const nonLqDays = nonLqSlots.length;
  const weekendDays = nonLqSlots.filter((s) =>
    isWeekendDateStr(s.event_date)
  ).length;

  const signedUpNonLqByIts = new Map<string, Set<string>>();
  for (const su of signups || []) {
    if (!nonLqSlotIds.has(su.slot_id)) continue;
    if (!signedUpNonLqByIts.has(su.its_number)) {
      signedUpNonLqByIts.set(su.its_number, new Set());
    }
    signedUpNonLqByIts.get(su.its_number)!.add(su.slot_id);
  }

  // Determine Jaali seats from assigned Seat Master collection / version (or legacy event_id)
  const slotVersionsMap = await resolveVersionIdsForSlots(admin, nonLqSlots);
  const firstSlotVersionIds =
    nonLqSlots.length > 0 ? slotVersionsMap.get(nonLqSlots[0].id) || [] : [];

  let jaaliSeatsPerDay = 0;
  if (firstSlotVersionIds.length > 0) {
    const { data: zones } = await admin
      .from("seat_zones")
      .select("id, seats(seat_type)")
      .in("version_id", firstSlotVersionIds);
    for (const z of zones || []) {
      for (const s of (z.seats || []) as Array<{ seat_type: string }>) {
        if (s.seat_type === "jaali") jaaliSeatsPerDay += 1;
      }
    }
  } else {
    const { data: zones } = await admin
      .from("seat_zones")
      .select("id, seats(seat_type)")
      .eq("event_id", eventId);
    for (const z of zones || []) {
      for (const s of (z.seats || []) as Array<{ seat_type: string }>) {
        if (s.seat_type === "jaali") jaaliSeatsPerDay += 1;
      }
    }
  }

  const rawJaaliSeatsPerDay = jaaliSeatsPerDay;
  jaaliSeatsPerDay = Math.max(0, rawJaaliSeatsPerDay - shConfig.reservedJaaliPerDay);

  const allRegs = regs || [];
  const totalRegistered = allRegs.length;
  const ineligibleCount = allRegs.filter((r) => !r.jaali_eligible).length;
  const requesting = allRegs.filter((r) => r.jaali_eligible && r.jaali_requested);

  const eligibleDailyMembers = requesting.filter((r) => r.daily).length;
  const eligibleWeekendMembers = requesting.filter(
    (r) => !r.daily && r.weekend_only
  ).length;
  const eligibleOtherMembers = requesting.filter(
    (r) => !r.daily && !r.weekend_only
  ).length;

  const memberDaysList = requesting.map((r) => {
    const actualDays = signedUpNonLqByIts.get(r.its_number)?.size ?? 0;
    const fallbackDays = r.daily ? nonLqDays : r.weekend_only ? weekendDays : 0;
    return {
      its_number: r.its_number,
      signedUpDays: actualDays > 0 ? actualDays : fallbackDays,
    };
  });

  const totalSeatDays = jaaliSeatsPerDay * nonLqDays;
  const weightedDemand = memberDaysList.reduce(
    (sum, m) => sum + m.signedUpDays,
    0
  );

  const fairShareRate =
    weightedDemand > 0 ? Math.min(1, totalSeatDays / weightedDemand) : 0;

  const memberQuotas: Record<string, { signedUpDays: number; quota: number }> =
    {};
  let allocatedSeatDays = 0;

  for (const m of memberDaysList) {
    const quota =
      m.signedUpDays > 0 && totalSeatDays > 0
        ? Math.min(
            m.signedUpDays,
            Math.max(1, Math.floor(fairShareRate * m.signedUpDays))
          )
        : 0;
    memberQuotas[m.its_number] = {
      signedUpDays: m.signedUpDays,
      quota,
    };
    allocatedSeatDays += quota;
  }

  // Reference quotas for Daily and Weekend-only patterns
  const dailyQuota =
    eligibleDailyMembers > 0 && totalSeatDays > 0
      ? Math.min(nonLqDays, Math.max(1, Math.floor(fairShareRate * nonLqDays)))
      : 0;
  const weekendQuota =
    eligibleWeekendMembers > 0 && weekendDays > 0 && totalSeatDays > 0
      ? Math.min(
          weekendDays,
          Math.max(1, Math.floor(fairShareRate * weekendDays))
        )
      : 0;

  const bufferSeatDays = Math.max(0, totalSeatDays - allocatedSeatDays);

  return {
    eventId,
    rawJaaliSeatsPerDay,
    reservedJaaliPerDay: shConfig.reservedJaaliPerDay,
    jaaliSeatsPerDay,
    nonLqDays,
    weekendDays,
    totalSeatDays,
    eligibleDailyMembers,
    eligibleWeekendMembers,
    eligibleOtherMembers,
    eligibleRequestingMembers: requesting.length,
    weightedDemand,
    fairShareRate,
    dailyQuota,
    weekendQuota,
    allocatedSeatDays,
    bufferSeatDays,
    totalRegistered,
    ineligibleCount,
    memberQuotas,
  };
}
