import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateAgeFromYob } from "@/lib/validation";
import { computeSherullahQuota } from "@/lib/sherullah";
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
  if (!ctx || (ctx.role !== "admin" && ctx.role !== "super_admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: versions, error: vErr } = await admin
    .from("seat_master_versions")
    .select("id, version_name, is_active")
    .order("created_at", { ascending: false });

  if (vErr) {
    return NextResponse.json({ error: vErr.message }, { status: 500 });
  }

  const requestedVersionId = request.nextUrl.searchParams.get("versionId");
  const activeVersions = (versions || []).filter((v) => v.is_active);
  const isAllActive =
    requestedVersionId === "all_active" ||
    (!requestedVersionId && activeVersions.length > 0);
  const activeVersion =
    (versions || []).find((v) => v.id === requestedVersionId) ||
    activeVersions[0] ||
    (versions || [])[0] ||
    null;

  if ((!isAllActive && !activeVersion) || (isAllActive && activeVersions.length === 0)) {
    return NextResponse.json({
      versions: versions || [],
      selectedVersionId: isAllActive ? "all_active" : null,
      totalCapacity: 0,
      bySeatType: emptyTypeCounts(),
      byFloor: [],
    });
  }

  let zonesQuery = admin
    .from("seat_zones")
    .select("id, version_id, zone_name, floor_name, row_band, position, seats(seat_type)")
    .order("floor_name", { ascending: true })
    .order("row_band", { ascending: true })
    .order("created_at", { ascending: true });

  if (isAllActive) {
    zonesQuery = zonesQuery.in(
      "version_id",
      activeVersions.map((v) => v.id)
    );
  } else if (activeVersion) {
    zonesQuery = zonesQuery.eq("version_id", activeVersion.id);
  }

  const { data: zones, error: zErr } = await zonesQuery;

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
    const floor = z.floor_name || "Floor 1";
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

    const versionLabel = isAllActive
      ? versions?.find((v) => v.id === z.version_id)?.version_name
      : null;

    floorEntry.sections.push({
      id: z.id,
      zone_name: versionLabel ? `${versionLabel} — ${z.zone_name}` : z.zone_name,
      position: z.position || "full",
      total: secTotal,
      byType: secCounts,
    });
  }

  const [{ data: membersRaw }, { data: ageSettings }] = await Promise.all([
    admin
      .from("member_profiles")
      .select("its_number, hof_id, first_name, last_name, yob, guest, chair"),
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
  if (targetSherullah) {
    const quotaSummary = await computeSherullahQuota(admin, targetSherullah.id);
    const { data: ineligibleRegs } = await admin
      .from("sherullah_member_registrations")
      .select(
        "its_number, jaali_ineligible_reasons, member:member_profiles(hof_id, first_name, last_name)"
      )
      .eq("event_id", targetSherullah.id)
      .eq("jaali_eligible", false);

    sherullahQuotaKpi = {
      ...quotaSummary,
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

  const [{ data: slotSignupsRaw }, { data: slotZonesRaw }] = await Promise.all([
    upcomingSlotIds.length > 0
      ? admin
          .from("event_signups")
          .select("slot_id, its_number, seat_id")
          .in("slot_id", upcomingSlotIds)
          .eq("status", "confirmed")
      : Promise.resolve({ data: [] as Array<{ slot_id: string; its_number: string; seat_id: string | null }> }),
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

  return NextResponse.json({
    versions: versions || [],
    selectedVersionId: isAllActive ? "all_active" : activeVersion?.id || null,
    totalCapacity,
    bySeatType: totalByType,
    byFloor: Array.from(floorMap.values()),
    memberKpis,
    sherullahEvents: sherullahEvents || [],
    sherullahQuotaKpi,
    rollingFiveDays,
  });
}
