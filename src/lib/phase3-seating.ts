import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSlotVersionIds } from "@/lib/seat-master";
import { calculateAgeFromYob } from "@/lib/validation";
import type {
  LqCompanionSeat,
  MemberProfile,
  Phase3SeatingRule,
  SeatType,
  ZoneFillDirection,
  ZoneStep,
} from "@/types/database";

export interface Phase3Config {
  lqChildMinAge: number;
  lqChildMaxAge: number;
  lqInfantMaxAge: number;
  jaaliChildMaxAge: number;
  jaaliAdultMinAge: number;
  jaaliAdultMaxAge: number;
}

export interface SeatWithMeta {
  id: string;
  zone_id: string;
  zone_name: string;
  floor_name: string;
  version_id: string;
  version_name: string;
  row_label: string;
  seat_number: string;
  grid_x: number;
  grid_y: number;
  seat_type: SeatType;
  vip_its_number: string | null;
}

export async function loadPhase3Config(
  admin: ReturnType<typeof createAdminClient>
): Promise<Phase3Config> {
  const cfg: Phase3Config = {
    lqChildMinAge: 7,
    lqChildMaxAge: 12,
    lqInfantMaxAge: 3,
    jaaliChildMaxAge: 6,
    jaaliAdultMinAge: 18,
    jaaliAdultMaxAge: 60,
  };
  const { data } = await admin
    .from("app_settings")
    .select("setting_key, setting_value")
    .in("setting_key", [
      "lq_child_zone_min_age",
      "lq_child_zone_max_age",
      "lq_infant_max_age",
      "jaali_child_max_age",
      "jaali_adult_min_age",
      "jaali_adult_max_age",
    ]);

  for (const row of data || []) {
    const val = Number(row.setting_value);
    if (!Number.isFinite(val) || val < 0) continue;
    if (row.setting_key === "lq_child_zone_min_age") cfg.lqChildMinAge = Math.floor(val);
    else if (row.setting_key === "lq_child_zone_max_age") cfg.lqChildMaxAge = Math.floor(val);
    else if (row.setting_key === "lq_infant_max_age") cfg.lqInfantMaxAge = Math.floor(val);
    else if (row.setting_key === "jaali_child_max_age") cfg.jaaliChildMaxAge = Math.floor(val);
    else if (row.setting_key === "jaali_adult_min_age") cfg.jaaliAdultMinAge = Math.floor(val);
    else if (row.setting_key === "jaali_adult_max_age") cfg.jaaliAdultMaxAge = Math.floor(val);
  }
  return cfg;
}

export function sortSeatsByFillDirection(
  seats: SeatWithMeta[],
  direction: ZoneFillDirection = "row_ltr"
): SeatWithMeta[] {
  return [...seats].sort((a, b) => {
    if (direction === "col_down_ltr") {
      return a.grid_x - b.grid_x || a.grid_y - b.grid_y;
    }
    if (direction === "col_down_rtl") {
      return b.grid_x - a.grid_x || a.grid_y - b.grid_y;
    }
    // row_ltr
    return a.grid_y - b.grid_y || a.grid_x - b.grid_x;
  });
}

export function findContiguousBlock(
  openSeatsInZone: SeatWithMeta[],
  blockSize: number
): SeatWithMeta[] | null {
  if (blockSize <= 1) {
    const sorted = sortSeatsByFillDirection(openSeatsInZone, "row_ltr");
    return sorted.length > 0 ? [sorted[0]] : null;
  }
  const byRow = new Map<number, SeatWithMeta[]>();
  for (const s of openSeatsInZone) {
    if (!byRow.has(s.grid_y)) byRow.set(s.grid_y, []);
    byRow.get(s.grid_y)!.push(s);
  }
  const sortedRowKeys = Array.from(byRow.keys()).sort((a, b) => a - b);
  for (const gy of sortedRowKeys) {
    const rowSeats = byRow.get(gy)!.sort((a, b) => a.grid_x - b.grid_x);
    for (let i = 0; i <= rowSeats.length - blockSize; i++) {
      let contiguous = true;
      for (let k = 1; k < blockSize; k++) {
        if (rowSeats[i + k].grid_x !== rowSeats[i + k - 1].grid_x + 1) {
          contiguous = false;
          break;
        }
      }
      if (contiguous) {
        return rowSeats.slice(i, i + blockSize);
      }
    }
  }
  return null;
}

export function evaluateMemberRule(
  member: MemberProfile & { age: number; chair_needed: boolean },
  isGuardianOfSmallChild: boolean,
  hofHasRiba: boolean,
  rules: Phase3SeatingRule[],
  cfg: Phase3Config
): {
  priority: number;
  ruleName: string;
  targetSeatType: SeatType;
  targetZoneName: string | null;
  zoneSteps: ZoneStep[];
  sortOrder: string;
} {
  const activeRules = [...rules]
    .filter((r) => r.is_active)
    .sort((a, b) => a.priority_no - b.priority_no);

  for (const r of activeRules) {
    const conf = (r.condition_config || {}) as Record<string, unknown>;
    let matched = false;
    switch (r.condition_type) {
      case "vip":
        matched = Boolean(member.is_vip);
        break;
      case "chair_age_gte": {
        const minA = typeof conf.min_age === "number" ? conf.min_age : 75;
        matched = Boolean(member.chair || member.chair_needed) && member.age >= minA;
        break;
      }
      case "chair":
        matched = Boolean(member.chair || member.chair_needed);
        break;
      case "plus_child":
        matched = isGuardianOfSmallChild;
        break;
      case "hof_riba":
        matched = hofHasRiba;
        break;
      case "age_range": {
        const minA =
          typeof conf.min_age === "number" ? conf.min_age : cfg.lqChildMinAge;
        const maxA =
          typeof conf.max_age === "number" ? conf.max_age : cfg.lqChildMaxAge;
        matched = member.age >= minA && member.age <= maxA;
        break;
      }
      case "title": {
        const targetTitle = String(conf.title || "").trim().toLowerCase();
        const memTitle = String(member.title || "").trim().toLowerCase();
        matched = Boolean(targetTitle && memTitle === targetTitle);
        break;
      }
      case "general_age_gte": {
        const minA = typeof conf.min_age === "number" ? conf.min_age : 65;
        matched = member.age >= minA;
        break;
      }
      case "general":
        matched = true;
        break;
      case "custom": {
        const field = String(conf.field || "");
        const expected = String(conf.value || "").trim().toLowerCase();
        const actual = String(
          (member as unknown as Record<string, unknown>)[field] ?? ""
        )
          .trim()
          .toLowerCase();
        matched = Boolean(field && expected && actual === expected);
        break;
      }
    }

    if (matched) {
      const baseSteps: ZoneStep[] =
        Array.isArray(r.zone_steps) && r.zone_steps.length > 0
          ? r.zone_steps
          : r.target_zone_name
          ? [{ zone_name: r.target_zone_name, fill_direction: "row_ltr" }]
          : [];
      const needsChairInRiba =
        r.condition_type === "hof_riba" &&
        Boolean(member.chair || member.chair_needed);
      const steps: ZoneStep[] = needsChairInRiba
        ? [
            {
              zone_name: baseSteps[0]?.zone_name || "Mawaid Mardo",
              fill_direction: "row_ltr",
              seat_type: "chair",
            },
            ...baseSteps,
          ]
        : baseSteps;
      return {
        priority: r.priority_no,
        ruleName: r.rule_name,
        targetSeatType: needsChairInRiba
          ? "chair"
          : (r.target_seat_type as SeatType) || "general",
        targetZoneName: r.target_zone_name || steps[0]?.zone_name || null,
        zoneSteps: steps,
        sortOrder: r.sort_order || "age_desc",
      };
    }
  }

  return {
    priority: 999,
    ruleName: "General",
    targetSeatType: "general",
    targetZoneName: null,
    zoneSteps: [],
    sortOrder: "age_desc",
  };
}

export async function buildPhase3Context(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string,
  slotId: string
) {
  const [
    { data: slot },
    { data: collections },
    { data: rules },
    { data: membersRaw },
    { data: regs },
    { data: allSlots },
    cfg,
    companionRes,
  ] = await Promise.all([
    admin.from("event_days_slots").select("*").eq("id", slotId).single(),
    admin
      .from("seat_master_collections")
      .select(
        "*, items:seat_master_collection_items(version_id, sort_order, version:seat_master_versions(id, version_name))"
      )
      .order("created_at", { ascending: false }),
    admin
      .from("phase3_seating_rules")
      .select("*")
      .order("priority_no", { ascending: true }),
    admin.from("member_profiles").select("*"),
    admin
      .from("sherullah_member_registrations")
      .select("*")
      .eq("event_id", eventId),
    admin
      .from("event_days_slots")
      .select("id, is_lailat_ul_qadr")
      .eq("event_id", eventId),
    loadPhase3Config(admin),
    admin
      .from("lq_companion_seats")
      .select("id, event_id, slot_id, guardian_its_number, seat_id, label")
      .eq("slot_id", slotId),
  ]);

  const allEventSignups: Array<{
    id: string;
    slot_id: string;
    its_number: string;
    seat_id: string | null;
    seat_published: boolean;
    seat_pinned: boolean;
    status: string;
  }> = [];
  for (let from = 0; ; from += 1000) {
    const { data: page } = await admin
      .from("event_signups")
      .select("id, slot_id, its_number, seat_id, seat_published, seat_pinned, status")
      .eq("event_id", eventId)
      .eq("status", "confirmed")
      .range(from, from + 999);
    if (!page || page.length === 0) break;
    allEventSignups.push(...page);
    if (page.length < 1000) break;
  }

  const companionSeats: LqCompanionSeat[] = companionRes.error
    ? []
    : ((companionRes.data || []) as LqCompanionSeat[]);

  const versionIds = await resolveSlotVersionIds(admin, slot);
  const { data: rawZones } =
    versionIds.length > 0
      ? await admin
          .from("seat_zones")
          .select("*, seats(*), version:seat_master_versions(id, version_name)")
          .in("version_id", versionIds)
          .order("floor_name", { ascending: true })
          .order("row_band", { ascending: true })
          .order("created_at", { ascending: true })
      : { data: [] };

  const allSeats: SeatWithMeta[] = [];
  const layoutsMap = new Map<
    string,
    { version_id: string; version_name: string; zones: unknown[] }
  >();

  for (const vid of versionIds) {
    layoutsMap.set(vid, {
      version_id: vid,
      version_name: "Layout",
      zones: [],
    });
  }

  for (const z of rawZones || []) {
    const vObj = (z as unknown as { version?: { id: string; version_name: string } })
      .version;
    const vId = z.version_id || "default";
    const vName = vObj?.version_name || "Layout";
    if (!layoutsMap.has(vId)) {
      layoutsMap.set(vId, { version_id: vId, version_name: vName, zones: [] });
    }
    const layout = layoutsMap.get(vId)!;
    layout.version_name = vName;
    layout.zones.push(z);

    for (const s of (z.seats || []) as Array<{
      id: string;
      zone_id: string;
      row_label: string;
      seat_number: string;
      grid_x: number;
      grid_y: number;
      seat_type: SeatType;
      vip_its_number: string | null;
    }>) {
      allSeats.push({
        ...s,
        zone_name: z.zone_name,
        floor_name: z.floor_name || "Floor 1",
        version_id: vId,
        version_name: vName,
      });
    }
  }

  const membersWithAge = (membersRaw || []).map((m) => ({
    ...m,
    age: calculateAgeFromYob(m.yob),
  }));
  const hofHasSmallChild = new Set<string>();
  const hofHasRibaSet = new Set<string>();
  const membersByHof = new Map<string, typeof membersWithAge>();
  for (const m of membersWithAge) {
    if (m.hof_id) {
      if (!membersByHof.has(m.hof_id)) membersByHof.set(m.hof_id, []);
      membersByHof.get(m.hof_id)!.push(m);
      if (m.age <= cfg.jaaliChildMaxAge) {
        hofHasSmallChild.add(m.hof_id);
      }
      if (String(m.riba || "").trim().toUpperCase() === "Y") {
        hofHasRibaSet.add(m.hof_id);
      }
    }
  }

  // Apply Jaali Rule by Age: pick the 1 oldest adult (jaaliAdultMinAge..jaaliAdultMaxAge) per HOF with child <= jaaliChildMaxAge
  // Also compute adjacent child seats needed: 1 per child (lqInfantMaxAge+1..jaaliChildMaxAge) + ceil(count(0..lqInfantMaxAge)/2)
  const guardianItsByHof = new Map<string, string>();
  const adjacentChildSeatsByHof = new Map<string, number>();
  const companionSeatLabelsByHof = new Map<string, string[]>();
  const companionFullNamesByHof = new Map<string, string[]>();
  const formatChildSeatName = (c: {
    first_name: string;
    middle_name?: string | null;
    last_name: string;
  }) =>
    [
      c.first_name?.[0] ? `${c.first_name[0].toUpperCase()}.` : "",
      c.middle_name || "",
      c.last_name || "",
    ]
      .filter(Boolean)
      .join(" ");
  const formatChildFullName = (c: {
    first_name: string;
    middle_name?: string | null;
    last_name: string;
    age: number;
  }) =>
    `${[c.first_name, c.middle_name || "", c.last_name].filter(Boolean).join(" ")} (Age ${c.age})`;

  for (const hofId of hofHasSmallChild) {
    const fam = membersByHof.get(hofId) || [];
    const adultsInRange = fam.filter(
      (m) => m.age >= cfg.jaaliAdultMinAge && m.age <= cfg.jaaliAdultMaxAge
    );
    if (adultsInRange.length > 0) {
      const maxAdult = adultsInRange.reduce((best, cur) =>
        cur.age > best.age ? cur : best
      );
      guardianItsByHof.set(hofId, maxAdult.its_number);

      const infants = fam
        .filter((m) => m.age <= cfg.lqInfantMaxAge)
        .sort((a, b) => b.age - a.age);
      const youngChildren = fam
        .filter(
          (m) => m.age > cfg.lqInfantMaxAge && m.age <= cfg.jaaliChildMaxAge
        )
        .sort((a, b) => b.age - a.age);

      const labels: string[] = [];
      const fullLabels: string[] = [];
      for (const yc of youngChildren) {
        labels.push(formatChildSeatName(yc));
        fullLabels.push(formatChildFullName(yc));
      }
      for (let i = 0; i < infants.length; i += 2) {
        const pair = infants.slice(i, i + 2);
        if (pair.length === 1) {
          labels.push(formatChildSeatName(pair[0]));
          fullLabels.push(formatChildFullName(pair[0]));
        } else {
          const firstInits = pair
            .map((p) => (p.first_name?.[0] ? `${p.first_name[0].toUpperCase()}.` : ""))
            .filter(Boolean)
            .join(" & ");
          labels.push(
            [firstInits, pair[0].middle_name || "", pair[0].last_name || ""]
              .filter(Boolean)
              .join(" ")
          );
          const firstFull = pair
            .map((p) => `${p.first_name} (Age ${p.age})`)
            .join(" & ");
          fullLabels.push(
            [firstFull, pair[0].middle_name || "", pair[0].last_name || ""]
              .filter(Boolean)
              .join(" ")
          );
        }
      }

      adjacentChildSeatsByHof.set(hofId, labels.length);
      companionSeatLabelsByHof.set(hofId, labels);
      companionFullNamesByHof.set(hofId, fullLabels);
    }
  }

  const regByIts = new Map((regs || []).map((r) => [r.its_number, r]));
  const nonLqIds = new Set(
    (allSlots || []).filter((s) => !s.is_lailat_ul_qadr).map((s) => s.id)
  );
  const phase2JaaliCountByIts = new Map<string, number>();
  for (const su of allEventSignups || []) {
    if (su.seat_id && nonLqIds.has(su.slot_id)) {
      phase2JaaliCountByIts.set(
        su.its_number,
        (phase2JaaliCountByIts.get(su.its_number) || 0) + 1
      );
    }
  }

  const slotSignups = (allEventSignups || []).filter((s) => s.slot_id === slotId);
  const signupByIts = new Map(slotSignups.map((s) => [s.its_number, s]));

  // Attending Lailat-ul Qadr: confirmed signup on LQ slot OR reg.daily OR reg.lailat_ul_qadr
  const attendingItsSet = new Set<string>();
  for (const su of slotSignups) attendingItsSet.add(su.its_number);
  for (const r of regs || []) {
    if (r.daily || r.lailat_ul_qadr) attendingItsSet.add(r.its_number);
  }

  const attendees = membersWithAge
    .filter((m) => attendingItsSet.has(m.its_number))
    .map((m) => {
      const reg = regByIts.get(m.its_number);
      const su = signupByIts.get(m.its_number);
      const isGuardian = guardianItsByHof.get(m.hof_id) === m.its_number;
      const hofHasRiba = hofHasRibaSet.has(m.hof_id);
      const rec = evaluateMemberRule(
        { ...m, chair_needed: Boolean(reg?.chair_needed) },
        isGuardian,
        hofHasRiba,
        (rules || []) as Phase3SeatingRule[],
        cfg
      );
      return {
        its_number: m.its_number,
        hof_id: m.hof_id,
        first_name: m.first_name,
        middle_name: m.middle_name || null,
        last_name: m.last_name,
        name: [m.first_name, m.middle_name, m.last_name]
          .filter(Boolean)
          .join(" ")
          .trim(),
        initials: `${m.first_name?.[0] || ""}${m.last_name?.[0] || ""}`.toUpperCase(),
        age: m.age,
        title: m.title || null,
        guest: Boolean(m.guest),
        hof_riba: hofHasRiba,
        chair: Boolean(m.chair || reg?.chair_needed),
        is_vip: Boolean(m.is_vip),
        has_small_child: isGuardian,
        adjacent_child_seats_needed: isGuardian
          ? adjacentChildSeatsByHof.get(m.hof_id) || 0
          : 0,
        companion_seat_labels: isGuardian
          ? companionSeatLabelsByHof.get(m.hof_id) || []
          : [],
        daily: Boolean(reg?.daily),
        phase2_jaali_days: phase2JaaliCountByIts.get(m.its_number) || 0,
        signup_id: su?.id || null,
        seat_id: su?.seat_id || null,
        seat_published: su?.seat_published ?? true,
        seat_pinned: Boolean(su?.seat_pinned),
        recommended_priority: rec.priority,
        recommended_rule: rec.ruleName,
        recommended_seat_type: rec.targetSeatType,
        recommended_zone_name: rec.targetZoneName,
        recommended_zone_steps: rec.zoneSteps,
        recommended_sort_order: rec.sortOrder,
      };
    });

  // Compute Deficit
  const bookableSeats = allSeats.filter(
    (s) => s.seat_type !== "aisle" && s.seat_type !== "blocked"
  );
  const occupiedSeatIds = new Set([
    ...attendees.map((a) => a.seat_id).filter((id): id is string => Boolean(id)),
    ...companionSeats.map((c) => c.seat_id).filter(Boolean),
  ]);
  const openBookableSeats = bookableSeats.filter((s) => !occupiedSeatIds.has(s.id));
  const unassignedAttendees = attendees.filter((a) => !a.seat_id);

  const byCategory: Array<{
    category: string;
    unassigned: number;
    openSeats: number;
    deficit: number;
  }> = [];
  const categories = Array.from(
    new Set(unassignedAttendees.map((a) => a.recommended_rule))
  );
  for (const cat of categories) {
    const need = unassignedAttendees.filter((a) => a.recommended_rule === cat);
    const targetType = need[0]?.recommended_seat_type || "general";
    const openForType = openBookableSeats.filter((s) =>
      targetType === "chair"
        ? s.seat_type === "chair"
        : targetType === "general"
        ? s.seat_type === "general" ||
          s.seat_type === "standard" ||
          s.seat_type === "jaali"
        : s.seat_type === targetType
    ).length;
    byCategory.push({
      category: cat,
      unassigned: need.length,
      openSeats: openForType,
      deficit: Math.max(0, need.length - openForType),
    });
  }

  const hofByIts = new Map(membersWithAge.map((m) => [m.its_number, m.hof_id]));
  const enrichedCompanionSeats = companionSeats.map((c) => {
    const hofId = hofByIts.get(c.guardian_its_number);
    const shortLabels = hofId ? companionSeatLabelsByHof.get(hofId) || [] : [];
    const fullLabels = hofId ? companionFullNamesByHof.get(hofId) || [] : [];
    const idx = shortLabels.indexOf(c.label);
    return {
      ...c,
      full_name: idx >= 0 ? fullLabels[idx] : fullLabels[0] || c.label,
    };
  });

  return {
    slot,
    collections: collections || [],
    rules: (rules || []) as Phase3SeatingRule[],
    layouts: Array.from(layoutsMap.values()),
    allSeats,
    bookableSeats,
    attendees,
    companionSeats: enrichedCompanionSeats,
    deficit: {
      totalUnassigned: unassignedAttendees.length,
      totalOpenSeats: openBookableSeats.length,
      overallDeficit: Math.max(
        0,
        unassignedAttendees.length - openBookableSeats.length
      ),
      byCategory,
    },
  };
}

export interface LqCapacityDemandRow {
  seatType: "chair" | "plus_child" | "child" | "jaali" | "vip" | "general";
  label: string;
  capacity: number;
  demand: number;
  assigned: number;
  surplusOrDeficit: number;
  strict: boolean;
}

export interface LqZoneBreakdownRow {
  zoneId: string;
  versionName: string;
  floorName: string;
  zoneName: string;
  capacity: number;
  assigned: number;
  open: number;
  targetedRuleDemand: number;
  byType: Record<LqCapacityDemandRow["seatType"], number>;
}

export interface LqRuleGroupDemandRow {
  ruleName: string;
  priority: number;
  targetZones: string;
  memberCount: number;
  adjacentChildSeats: number;
  demandSeats: number;
  note?: string;
  targetCapacity: number;
  assigned: number;
  surplusOrDeficit: number;
  members: Array<{
    hof_id: string;
    its_number: string;
    name: string;
    last_name: string;
    age: number;
  }>;
}

export interface LqZonePoolSummary {
  poolId: string;
  poolName: string;
  poolCapacity: number;
  combinedDemand: number;
  totalAssigned: number;
  surplusOrDeficit: number;
  ruleGroups: LqRuleGroupDemandRow[];
}

export interface LqCapacityDemandSummary {
  eventId: string;
  slotId: string;
  slotLabel: string;
  eventDate: string;
  totalCapacity: number;
  totalDemand: number;
  totalAssigned: number;
  netSurplusOrDeficit: number;
  guestDemandCount: number;
  rows: LqCapacityDemandRow[];
  byZone: LqZoneBreakdownRow[];
  byRuleGroup: LqRuleGroupDemandRow[];
  byZonePool: LqZonePoolSummary[];
}

export async function computeLqCapacityDemand(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string,
  slotId: string
): Promise<LqCapacityDemandSummary> {
  const phase3 = await buildPhase3Context(admin, eventId, slotId);

  const TYPES: Array<{
    seatType: LqCapacityDemandRow["seatType"];
    label: string;
    strict: boolean;
  }> = [
    { seatType: "chair", label: "Chair", strict: true },
    { seatType: "plus_child", label: "+Child", strict: true },
    { seatType: "child", label: "Child", strict: true },
    { seatType: "jaali", label: "Jaali", strict: false },
    { seatType: "vip", label: "VIP", strict: false },
    { seatType: "general", label: "General", strict: false },
  ];

  const normalizeSeatType = (
    raw: SeatType | string | null | undefined
  ): LqCapacityDemandRow["seatType"] | null => {
    if (!raw || raw === "standard") return "general";
    if (raw === "aisle" || raw === "blocked") return null;
    if (
      raw === "chair" ||
      raw === "plus_child" ||
      raw === "child" ||
      raw === "jaali" ||
      raw === "vip" ||
      raw === "general"
    ) {
      return raw;
    }
    return "general";
  };

  const capMap = new Map<LqCapacityDemandRow["seatType"], number>();
  const demandMap = new Map<LqCapacityDemandRow["seatType"], number>();
  const assignedMap = new Map<LqCapacityDemandRow["seatType"], number>();
  for (const t of TYPES) {
    capMap.set(t.seatType, 0);
    demandMap.set(t.seatType, 0);
    assignedMap.set(t.seatType, 0);
  }

  for (const s of phase3.bookableSeats) {
    const norm = normalizeSeatType(s.seat_type);
    if (norm) capMap.set(norm, (capMap.get(norm) || 0) + 1);
  }

  let guestDemandCount = 0;
  for (const a of phase3.attendees) {
    if (a.guest) guestDemandCount += 1;
    const norm = normalizeSeatType(a.recommended_seat_type) || "general";
    demandMap.set(norm, (demandMap.get(norm) || 0) + 1);
    if (a.seat_id) {
      assignedMap.set(norm, (assignedMap.get(norm) || 0) + 1);
    }
  }

  const rows: LqCapacityDemandRow[] = TYPES.map((t) => {
    const capacity = capMap.get(t.seatType) || 0;
    const demand = demandMap.get(t.seatType) || 0;
    const assigned = assignedMap.get(t.seatType) || 0;
    return {
      seatType: t.seatType,
      label: t.label,
      capacity,
      demand,
      assigned,
      surplusOrDeficit: capacity - demand,
      strict: t.strict,
    };
  });

  const totalCapacity = phase3.bookableSeats.length;
  const totalDemand = phase3.attendees.length;
  const totalAssigned = phase3.attendees.filter((a) => Boolean(a.seat_id)).length;

  const assignedSeatIdSet = new Set(
    phase3.attendees
      .map((a) => a.seat_id)
      .filter((id): id is string => Boolean(id))
  );
  const targetedDemandByZone = new Map<string, number>();
  for (const a of phase3.attendees) {
    const zn = (a.recommended_zone_name || "").trim().toLowerCase();
    if (zn) {
      targetedDemandByZone.set(zn, (targetedDemandByZone.get(zn) || 0) + 1);
    }
  }

  const zoneMap = new Map<string, LqZoneBreakdownRow>();
  for (const s of phase3.bookableSeats) {
    const norm = normalizeSeatType(s.seat_type);
    if (!norm) continue;
    if (!zoneMap.has(s.zone_id)) {
      zoneMap.set(s.zone_id, {
        zoneId: s.zone_id,
        versionName: s.version_name,
        floorName: s.floor_name,
        zoneName: s.zone_name,
        capacity: 0,
        assigned: 0,
        open: 0,
        targetedRuleDemand:
          targetedDemandByZone.get(s.zone_name.trim().toLowerCase()) || 0,
        byType: {
          chair: 0,
          plus_child: 0,
          child: 0,
          jaali: 0,
          vip: 0,
          general: 0,
        },
      });
    }
    const zRow = zoneMap.get(s.zone_id)!;
    zRow.capacity += 1;
    zRow.byType[norm] += 1;
    if (assignedSeatIdSet.has(s.id)) {
      zRow.assigned += 1;
    } else {
      zRow.open += 1;
    }
  }

  // Rule-group Demand vs Target Zone(s) Capacity
  const ruleGroupMap = new Map<
    string,
    {
      ruleName: string;
      priority: number;
      steps: ZoneStep[];
      seatType: string;
      memberCount: number;
      adjacentChildSeats: number;
      assigned: number;
      members: LqRuleGroupDemandRow["members"];
    }
  >();

  for (const a of phase3.attendees) {
    const key = a.recommended_rule;
    if (!ruleGroupMap.has(key)) {
      ruleGroupMap.set(key, {
        ruleName: a.recommended_rule,
        priority: a.recommended_priority,
        steps: a.recommended_zone_steps || [],
        seatType: a.recommended_seat_type,
        memberCount: 0,
        adjacentChildSeats: 0,
        assigned: 0,
        members: [],
      });
    }
    const grp = ruleGroupMap.get(key)!;
    grp.memberCount += 1;
    if (a.recommended_seat_type === "plus_child") {
      grp.adjacentChildSeats += a.adjacent_child_seats_needed || 0;
    }
    if (a.seat_id) grp.assigned += 1;
    grp.members.push({
      hof_id: a.hof_id,
      its_number: a.its_number,
      name: a.name,
      last_name: a.last_name,
      age: a.age,
    });
  }

  const byRuleGroup: LqRuleGroupDemandRow[] = Array.from(ruleGroupMap.values())
    .sort((a, b) => a.priority - b.priority)
    .map((g) => {
      const zoneNames = Array.from(
        new Set(g.steps.map((s) => s.zone_name.trim().toLowerCase()))
      );
      const targetZones =
        g.steps.length > 0
          ? g.steps.map((s) => s.zone_name).join(" → ")
          : "Any Open Zone";
      const matchingSeats = phase3.bookableSeats.filter((s) => {
        const zoneOk =
          zoneNames.length === 0 ||
          zoneNames.some((zn) => s.zone_name.toLowerCase().includes(zn));
        if (!zoneOk) return false;
        if (g.seatType === "chair") return s.seat_type === "chair";
        if (g.seatType === "vip") return s.seat_type === "vip";
        return s.seat_type !== "chair" && s.seat_type !== "vip";
      });
      const demandSeats = g.memberCount + g.adjacentChildSeats;
      const sortedMembers = [...g.members].sort((a, b) => {
        const ln = a.last_name.localeCompare(b.last_name);
        if (ln !== 0) return ln;
        const hof = a.hof_id.localeCompare(b.hof_id);
        if (hof !== 0) return hof;
        return b.age - a.age;
      });
      return {
        ruleName: g.ruleName,
        priority: g.priority,
        targetZones,
        memberCount: g.memberCount,
        adjacentChildSeats: g.adjacentChildSeats,
        demandSeats,
        targetCapacity: matchingSeats.length,
        assigned: g.assigned,
        surplusOrDeficit: matchingSeats.length - demandSeats,
        members: sortedMembers,
      };
    });

  // Group Rule Groups into non-overlapping Capacity Pools
  const POOL_DEFS: Array<{
    poolId: string;
    poolName: string;
    matchSeat: (s: SeatWithMeta) => boolean;
    matchRule: (
      seatType: string,
      zoneNames: string[],
      ruleName: string
    ) => boolean;
  }> = [
    {
      poolId: "vip",
      poolName: "VIP Seats",
      matchSeat: (s) => s.seat_type === "vip",
      matchRule: (st) => st === "vip",
    },
    {
      poolId: "sehen_chair",
      poolName: "Masjid Sehen (Chair)",
      matchSeat: (s) =>
        s.seat_type === "chair" &&
        s.zone_name.toLowerCase().includes("sehen"),
      matchRule: (st, zones) =>
        st === "chair" && zones.some((z) => z.includes("sehen")),
    },
    {
      poolId: "bms_chair",
      poolName: "Burhani / Mohammedi / Saifee (Chair)",
      matchSeat: (s) =>
        s.seat_type === "chair" &&
        ["burhani", "mohammedi", "saifee"].some((k) =>
          s.zone_name.toLowerCase().includes(k)
        ),
      matchRule: (st, zones) =>
        st === "chair" &&
        zones.some((z) =>
          ["burhani", "mohammedi", "saifee"].some((k) => z.includes(k))
        ),
    },
    {
      poolId: "bms_floor",
      poolName: "Burhani / Mohammedi / Saifee (Floor)",
      matchSeat: (s) =>
        s.seat_type !== "chair" &&
        s.seat_type !== "vip" &&
        ["burhani", "mohammedi", "saifee"].some((k) =>
          s.zone_name.toLowerCase().includes(k)
        ),
      matchRule: (st, zones, ruleName) =>
        st !== "chair" &&
        st !== "vip" &&
        !ruleName.toLowerCase().includes("general") &&
        zones.some((z) =>
          ["burhani", "mohammedi", "saifee"].some((k) => z.includes(k))
        ),
    },
    {
      poolId: "sehen_child",
      poolName: "Masjid Sehen (Child / Floor)",
      matchSeat: (s) =>
        s.seat_type !== "chair" &&
        s.seat_type !== "vip" &&
        s.zone_name.toLowerCase().includes("sehen"),
      matchRule: (st, zones) =>
        st !== "chair" &&
        st !== "vip" &&
        zones.some((z) => z.includes("sehen")),
    },
    {
      poolId: "mawaid_pool",
      poolName: "Mawaid Behno + Mawaid Mardo",
      matchSeat: (s) =>
        s.seat_type !== "chair" &&
        s.seat_type !== "vip" &&
        s.zone_name.toLowerCase().includes("mawaid"),
      matchRule: (st, zones) =>
        st !== "chair" &&
        st !== "vip" &&
        (zones.length === 0 || zones.some((z) => z.includes("mawaid"))),
    },
  ];

  const poolBuckets = new Map<string, LqRuleGroupDemandRow[]>();
  const otherGroups: LqRuleGroupDemandRow[] = [];

  for (const rg of byRuleGroup) {
    const rawGrp = ruleGroupMap.get(rg.ruleName);
    const zoneNames = (rawGrp?.steps || []).map((s) =>
      s.zone_name.trim().toLowerCase()
    );
    const matchedDef = POOL_DEFS.find((p) =>
      p.matchRule(rawGrp?.seatType || "general", zoneNames, rg.ruleName)
    );
    if (matchedDef) {
      if (!poolBuckets.has(matchedDef.poolId)) {
        poolBuckets.set(matchedDef.poolId, []);
      }
      poolBuckets.get(matchedDef.poolId)!.push(rg);
    } else {
      otherGroups.push(rg);
    }
  }

  const byZonePool: LqZonePoolSummary[] = [];
  for (const def of POOL_DEFS) {
    const groups = poolBuckets.get(def.poolId) || [];
    const poolCapacity = phase3.bookableSeats.filter(def.matchSeat).length;
    if (groups.length === 0 && poolCapacity === 0) continue;
    const combinedDemand = groups.reduce((s, g) => s + g.demandSeats, 0);
    const totalAssigned = groups.reduce((s, g) => s + g.assigned, 0);
    byZonePool.push({
      poolId: def.poolId,
      poolName: def.poolName,
      poolCapacity,
      combinedDemand,
      totalAssigned,
      surplusOrDeficit: poolCapacity - combinedDemand,
      ruleGroups: groups,
    });
  }
  if (otherGroups.length > 0) {
    const combinedDemand = otherGroups.reduce((s, g) => s + g.demandSeats, 0);
    const totalAssigned = otherGroups.reduce((s, g) => s + g.assigned, 0);
    byZonePool.push({
      poolId: "other",
      poolName: "Other / Custom Zones",
      poolCapacity: 0,
      combinedDemand,
      totalAssigned,
      surplusOrDeficit: -combinedDemand,
      ruleGroups: otherGroups,
    });
  }

  // Account for General (< 65) overflowing into remaining Burhani/Mohammedi/Saifee Floor seats first
  const bmsPool = byZonePool.find((p) => p.poolId === "bms_floor");
  const mawaidPool = byZonePool.find((p) => p.poolId === "mawaid_pool");
  if (bmsPool && mawaidPool && bmsPool.surplusOrDeficit > 0) {
    const genUnder65 = mawaidPool.ruleGroups.find(
      (g) =>
        g.ruleName.toLowerCase().includes("general") &&
        (g.ruleName.includes("< 65") || !g.ruleName.includes(">="))
    );
    const genTargetsBms =
      genUnder65 &&
      ["burhani", "mohammedi", "saifee"].some((k) =>
        genUnder65.targetZones.toLowerCase().includes(k)
      );
    if (genUnder65 && genTargetsBms) {
      const absorbedInBms = Math.min(
        bmsPool.surplusOrDeficit,
        genUnder65.demandSeats
      );
      if (absorbedInBms > 0) {
        const remainingInMawaid = genUnder65.demandSeats - absorbedInBms;
        genUnder65.demandSeats = remainingInMawaid;
        genUnder65.note = `${absorbedInBms} in BMS Floor, ${remainingInMawaid} in Mawaid`;
        mawaidPool.combinedDemand = mawaidPool.ruleGroups.reduce(
          (s, g) => s + g.demandSeats,
          0
        );
        mawaidPool.surplusOrDeficit =
          mawaidPool.poolCapacity - mawaidPool.combinedDemand;

        bmsPool.ruleGroups.push({
          ...genUnder65,
          ruleName: `${genUnder65.ruleName} (Overflow)`,
          demandSeats: absorbedInBms,
          assigned: 0,
          note: "Absorbed from General (< 65)",
          members: genUnder65.members,
        });
        bmsPool.combinedDemand += absorbedInBms;
        bmsPool.surplusOrDeficit =
          bmsPool.poolCapacity - bmsPool.combinedDemand;
      }
    }
  }

  return {
    eventId,
    slotId,
    slotLabel:
      phase3.slot?.sub_event_name ||
      phase3.slot?.time_slot_label ||
      "Lailat-ul Qadr",
    eventDate: phase3.slot?.event_date || "",
    totalCapacity,
    totalDemand,
    totalAssigned,
    netSurplusOrDeficit: totalCapacity - totalDemand,
    guestDemandCount,
    rows,
    byZone: Array.from(zoneMap.values()),
    byRuleGroup,
    byZonePool,
  };
}
