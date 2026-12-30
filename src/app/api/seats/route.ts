import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSlotVersionIds } from "@/lib/seat-master";
import type { SeatType } from "@/types/database";

const VALID_SEAT_TYPES: SeatType[] = [
  "general",
  "jaali",
  "chair",
  "plus_child",
  "child",
  "vip",
  "aisle",
  "blocked",
  "standard",
];

function rowIndexToLabel(idx: number): string {
  // 0 -> A, 25 -> Z, 26 -> AA, etc.
  let n = idx;
  let label = "";
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const versionIdParam = request.nextUrl.searchParams.get("versionId");
  const eventId = request.nextUrl.searchParams.get("eventId");
  const slotId = request.nextUrl.searchParams.get("slotId");
  const itsNumber = request.nextUrl.searchParams.get("itsNumber");
  const occupiedOnly = request.nextUrl.searchParams.get("occupiedOnly") === "true";
  const adminMode =
    request.nextUrl.searchParams.get("admin") === "true" &&
    ctx.role === "super_admin";

  if (occupiedOnly && slotId) {
    const admin = createAdminClient();
    const { data: signups } = await admin
      .from("event_signups")
      .select("seat_id")
      .eq("slot_id", slotId)
      .eq("status", "confirmed")
      .not("seat_id", "is", null);

    const occupiedSeatIds = (signups || [])
      .map((s) => s.seat_id)
      .filter((id): id is string => Boolean(id));

    return NextResponse.json(
      { occupiedSeatIds },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!versionIdParam && !eventId && !slotId) {
    return NextResponse.json(
      { error: "Missing versionId, slotId, or eventId" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  let resolvedVersionIds: string[] = versionIdParam ? [versionIdParam] : [];

  if (resolvedVersionIds.length === 0 && slotId) {
    const { data: slot } = await admin
      .from("event_days_slots")
      .select("seat_master_version_id, seat_master_collection_id")
      .eq("id", slotId)
      .maybeSingle();
    resolvedVersionIds = await resolveSlotVersionIds(admin, slot);
  }

  let zonesQuery = admin
    .from("seat_zones")
    .select("*, seats(*), version:seat_master_versions(version_name)")
    .order("floor_name", { ascending: true })
    .order("row_band", { ascending: true })
    .order("created_at", { ascending: true });

  if (resolvedVersionIds.length > 0) {
    zonesQuery = zonesQuery.in("version_id", resolvedVersionIds);
  } else if (eventId) {
    zonesQuery = zonesQuery.eq("event_id", eventId);
  }

  const { data: rawZones, error } = await zonesQuery;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const zones =
    resolvedVersionIds.length > 1
      ? (rawZones || []).map((z) => {
          const vName = (
            z as unknown as { version?: { version_name?: string } }
          ).version?.version_name;
          return vName
            ? { ...z, floor_name: `${vName} — ${z.floor_name || "Main Floor"}` }
            : z;
        })
      : rawZones;

  // Fetch occupied seats for the requested slot
  const occupiedSeatIds = new Set<string>();
  if (slotId) {
    const { data: signups } = await admin
      .from("event_signups")
      .select("seat_id")
      .eq("slot_id", slotId)
      .eq("status", "confirmed")
      .not("seat_id", "is", null);

    (signups || []).forEach((s) => {
      if (s.seat_id) occupiedSeatIds.add(s.seat_id);
    });
  }

  // Determine member's eligible seat types when not in adminMode
  let eligibleSeatTypes: Set<string> | null = null;
  if (!adminMode && itsNumber) {
    const member = ctx.familyMembers.find((m) => m.its_number === itsNumber);
    if (member) {
      eligibleSeatTypes = new Set<string>();
      if (member.is_vip) {
        eligibleSeatTypes.add("vip");
      } else if (member.chair || (member.age ?? 0) >= 65) {
        eligibleSeatTypes.add("chair");
      } else if (ctx.hasSmallChildren) {
        eligibleSeatTypes.add("plus_child");
        eligibleSeatTypes.add("child");
        eligibleSeatTypes.add("children");
      } else {
        eligibleSeatTypes.add("general");
        eligibleSeatTypes.add("standard");
        eligibleSeatTypes.add("jaali");
      }

      // Evaluate any active Rule Sets & individual Rules assigned to this slot
      if (slotId) {
        const [{ data: assignedLinks }, { data: assignedRuleSetLinks }] =
          await Promise.all([
            admin
              .from("event_slot_seating_rules")
              .select("rule:seating_rules(*)")
              .eq("slot_id", slotId),
            admin
              .from("event_slot_rule_sets")
              .select(
                "rule_set:rule_sets(is_active, items:rule_set_items(sequence_no, rule:seating_rules(*)))"
              )
              .eq("slot_id", slotId),
          ]);

        type RuleObj = {
          id: string;
          rule_kind: string;
          scope: string;
          profile_field: string;
          operator: string;
          compare_value: string;
          action: string;
          target_seat_types: string[];
          sequence_no?: number;
          stop_on_match?: boolean;
          is_active: boolean;
        };

        const mergedRules = new Map<string, RuleObj>();

        for (const l of assignedRuleSetLinks || []) {
          const rs = (
            l as unknown as {
              rule_set?: {
                is_active: boolean;
                items?: Array<{ sequence_no: number; rule?: RuleObj }>;
              };
            }
          ).rule_set;
          if (!rs?.is_active) continue;
          for (const item of rs.items || []) {
            if (item.rule?.is_active) {
              mergedRules.set(item.rule.id, {
                ...item.rule,
                sequence_no: item.sequence_no ?? item.rule.sequence_no ?? 100,
              });
            }
          }
        }

        for (const l of assignedLinks || []) {
          const r = (l as unknown as { rule?: RuleObj }).rule;
          if (r?.is_active && !mergedRules.has(r.id)) {
            mergedRules.set(r.id, r);
          }
        }

        const activeRules = Array.from(mergedRules.values()).sort(
          (a, b) => (a.sequence_no ?? 100) - (b.sequence_no ?? 100)
        );

        if (activeRules.length > 0) {
          const { data: ageSettings } = await admin
            .from("app_settings")
            .select("setting_key, setting_value")
            .in("setting_key", [
              "jaali_child_max_age",
              "jaali_adult_min_age",
              "jaali_adult_max_age",
              "jaali_profile_max_excluded_age",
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

          const familyInHof = ctx.familyMembers.filter(
            (m) => m.hof_id === member.hof_id
          );

          const matchesField = (
            target: Record<string, unknown>,
            field: string,
            op: string,
            cmp: string
          ): boolean => {
            const raw = target[field];
            const rawStr =
              typeof raw === "boolean"
                ? raw
                  ? "Y"
                  : "N"
                : String(raw ?? "").trim();
            const numRaw = Number(raw);
            const numCmp = Number(cmp);
            switch (op) {
              case "eq":
                return rawStr.toUpperCase() === cmp.trim().toUpperCase();
              case "neq":
                return rawStr.toUpperCase() !== cmp.trim().toUpperCase();
              case "lte":
                return Number.isFinite(numRaw) && Number.isFinite(numCmp) && numRaw <= numCmp;
              case "gte":
                return Number.isFinite(numRaw) && Number.isFinite(numCmp) && numRaw >= numCmp;
              case "lt":
                return Number.isFinite(numRaw) && Number.isFinite(numCmp) && numRaw < numCmp;
              case "gt":
                return Number.isFinite(numRaw) && Number.isFinite(numCmp) && numRaw > numCmp;
              default:
                return false;
            }
          };

          for (const rule of activeRules) {
            let triggered = false;
            if (rule.rule_kind === "jaali_eligibility_by_age") {
              const hasChild = familyInHof.some(
                (m) => (m.age ?? 99) <= childMaxAge
              );
              if (hasChild) {
                const adultsInRange = familyInHof.filter(
                  (m) =>
                    (m.age ?? 0) >= adultMinAge && (m.age ?? 0) <= adultMaxAge
                );
                const maxAdult =
                  adultsInRange.length > 0
                    ? adultsInRange.reduce((best, cur) =>
                        (cur.age ?? 0) > (best.age ?? 0) ? cur : best
                      )
                    : null;
                if (
                  (member.age ?? 99) <= 13 ||
                  (maxAdult !== null && member.its_number === maxAdult.its_number)
                ) {
                  triggered = true;
                }
              }
            } else if (rule.rule_kind === "jaali_eligibility_by_profile") {
              const hasRibaInHof = familyInHof.some(
                (f) => String(f.riba || "").trim().toUpperCase() === "Y"
              );
              const isGuest = Boolean(member.guest);
              const needsChair = Boolean(member.chair);
              const underAge = (member.age ?? 99) <= profileMaxExcludedAge;
              if (hasRibaInHof || isGuest || needsChair || underAge) {
                triggered = true;
              }
            } else if (rule.rule_kind === "jaali_eligibility_by_attendance") {
              if (eventId) {
                try {
                  const { data: reg } = await admin
                    .from("sherullah_member_registrations")
                    .select("daily, weekend_only")
                    .eq("event_id", eventId)
                    .eq("its_number", member.its_number)
                    .maybeSingle();

                  if (reg && !reg.daily && !reg.weekend_only) {
                    triggered = true;
                  }
                } catch {
                  // Sherullah Phase 1 registration table not yet populated
                }
              }
            } else {
              const targets =
                rule.scope === "hof_family" ? familyInHof : [member];
              triggered = targets.some((t) =>
                matchesField(
                  t as unknown as Record<string, unknown>,
                  rule.profile_field,
                  rule.operator,
                  rule.compare_value
                )
              );
            }

            if (triggered) {
              const targetsSet = new Set(rule.target_seat_types || []);
              if (rule.action === "allow_only") {
                for (const existing of Array.from(eligibleSeatTypes)) {
                  if (!targetsSet.has(existing)) {
                    eligibleSeatTypes.delete(existing);
                  }
                }
              } else {
                for (const blocked of targetsSet) {
                  eligibleSeatTypes.delete(blocked);
                }
              }
              if (rule.stop_on_match) {
                break;
              }
            }
          }
        }
      }
    }
  }

  const enriched = (zones || []).map((z) => ({
    ...z,
    seats: (z.seats || []).map(
      (seat: {
        id: string;
        seat_type: string;
        vip_its_number: string | null;
      }) => {
        const isNonBookable =
          seat.seat_type === "aisle" || seat.seat_type === "blocked";
        const isVipOther =
          Boolean(seat.vip_its_number) && seat.vip_its_number !== itsNumber;
        const failsEligibility =
          eligibleSeatTypes !== null &&
          !eligibleSeatTypes.has(seat.seat_type) &&
          seat.vip_its_number !== itsNumber;

        return {
          ...seat,
          is_occupied:
            !adminMode &&
            (isNonBookable ||
              occupiedSeatIds.has(seat.id) ||
              isVipOther ||
              failsEligibility),
        };
      }
    ),
  }));

  return NextResponse.json({ zones: enriched });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can manage Seat Master." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const admin = createAdminClient();

  if (body.action === "assign_vip") {
    const { seat_id, vip_its_number } = body;
    const { error } = await admin
      .from("seats")
      .update({
        vip_its_number: vip_its_number || null,
        seat_type: vip_its_number ? "vip" : "general",
      })
      .eq("id", seat_id);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  if (body.action === "update_seat_types") {
    const seatIds = Array.isArray(body.seat_ids) ? body.seat_ids : [];
    const seatType = String(body.seat_type || "") as SeatType;
    if (seatIds.length === 0 || !VALID_SEAT_TYPES.includes(seatType)) {
      return NextResponse.json(
        { error: "seat_ids and valid seat_type are required." },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, unknown> = { seat_type: seatType };
    if (seatType !== "vip") {
      updatePayload.vip_its_number = null;
    }

    const { error } = await admin
      .from("seats")
      .update(updatePayload)
      .in("id", seatIds);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  if (body.action === "toggle_walkway_gap") {
    const { version_id, floor_name, row_band, walkway_gap } = body;
    const { error } = await admin
      .from("seat_zones")
      .update({ walkway_gap: Boolean(walkway_gap) })
      .eq("version_id", version_id)
      .eq("floor_name", floor_name || "Floor 1")
      .eq("row_band", Number(row_band || 1));

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  // Create a new Section/Zone in a Seat Master Version (or legacy event_id)
  const {
    version_id,
    event_id,
    zone_name,
    zone_type,
    floor_name,
    row_band,
    position,
    start_row,
    seat_prefix,
    walkway_gap,
    layout_rows,
    layout_cols,
  } = body;

  const rows = Math.min(40, Math.max(1, Number(layout_rows || 5)));
  const cols = Math.min(40, Math.max(1, Number(layout_cols || 10)));
  const startRowNum = Math.max(1, Number(start_row || 1));
  const prefix = seat_prefix ? String(seat_prefix).trim() : "";
  const numberingDirection =
    body.numbering_direction === "rtl" ? "rtl" : "ltr";

  const { data: zone, error: zoneErr } = await admin
    .from("seat_zones")
    .insert({
      version_id: version_id || null,
      event_id: event_id || null,
      zone_name,
      zone_type: zone_type || "general",
      floor_name: floor_name || "Floor 1",
      row_band: Math.max(1, Number(row_band || 1)),
      position: ["left", "middle", "right", "full"].includes(position)
        ? position
        : "full",
      start_row: startRowNum,
      seat_prefix: prefix || null,
      walkway_gap: walkway_gap !== false,
      layout_rows: rows,
      layout_cols: cols,
    })
    .select()
    .single();

  if (zoneErr || !zone) {
    return NextResponse.json(
      { error: zoneErr?.message || "Failed to create section" },
      { status: 400 }
    );
  }

  const seatsToInsert = [];
  for (let r = 0; r < rows; r++) {
    const rowNum = startRowNum + r;
    const rowLabel = String(rowNum);
    for (let c = 1; c <= cols; c++) {
      const seatColNum = numberingDirection === "rtl" ? cols - c + 1 : c;
      seatsToInsert.push({
        zone_id: zone.id,
        row_label: rowLabel,
        seat_number: `${prefix}${rowLabel}-${seatColNum}`,
        grid_x: c,
        grid_y: r + 1,
        seat_type: "general",
      });
    }
  }

  await admin.from("seats").insert(seatsToInsert);
  return NextResponse.json({ zone });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can manage Seat Master." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const zoneId = body.zone_id ? String(body.zone_id) : "";
  if (!zoneId) {
    return NextResponse.json({ error: "Missing zone_id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: existingZone, error: fetchErr } = await admin
    .from("seat_zones")
    .select("*, seats(id, grid_x, grid_y)")
    .eq("id", zoneId)
    .single();

  if (fetchErr || !existingZone) {
    return NextResponse.json(
      { error: fetchErr?.message || "Section not found" },
      { status: 404 }
    );
  }

  const newRows = Math.min(
    40,
    Math.max(1, Number(body.layout_rows ?? existingZone.layout_rows ?? 5))
  );
  const newCols = Math.min(
    40,
    Math.max(1, Number(body.layout_cols ?? existingZone.layout_cols ?? 10))
  );
  const existingSeats = (existingZone.seats || []) as Array<{
    id: string;
    grid_x: number;
    grid_y: number;
  }>;

  const seatsToRemove = existingSeats.filter(
    (s) => s.grid_y > newRows || s.grid_x > newCols
  );

  if (seatsToRemove.length > 0) {
    const removeIds = seatsToRemove.map((s) => s.id);
    const { data: booked } = await admin
      .from("event_signups")
      .select("id")
      .in("seat_id", removeIds)
      .limit(1);

    if (booked && booked.length > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot shrink rows/columns: one or more seats being removed are already assigned to event sign-ups.",
        },
        { status: 409 }
      );
    }

    const { error: delSeatsErr } = await admin
      .from("seats")
      .delete()
      .in("id", removeIds);
    if (delSeatsErr) {
      return NextResponse.json({ error: delSeatsErr.message }, { status: 400 });
    }
  }

  const existingCoordSet = new Set(
    existingSeats.map((s) => `${s.grid_x}:${s.grid_y}`)
  );
  const oldStartRow = Math.max(1, Number(existingZone.start_row || 1));
  const startRowNum =
    body.start_row !== undefined
      ? Math.max(1, Number(body.start_row || 1))
      : oldStartRow;
  const startRowChanged = startRowNum !== oldStartRow;
  const prefix = existingZone.seat_prefix
    ? String(existingZone.seat_prefix).trim()
    : "";
  const seatsToInsert = [];

  const renumberDirection: "ltr" | "rtl" | null =
    body.renumber_direction === "ltr" || body.renumber_direction === "rtl"
      ? body.renumber_direction
      : null;

  for (let r = 0; r < newRows; r++) {
    const rowNum = startRowNum + r;
    const rowLabel = String(rowNum);
    for (let c = 1; c <= newCols; c++) {
      if (!existingCoordSet.has(`${c}:${r + 1}`)) {
        const seatColNum = renumberDirection === "rtl" ? newCols - c + 1 : c;
        seatsToInsert.push({
          zone_id: zoneId,
          row_label: rowLabel,
          seat_number: `${prefix}${rowLabel}-${seatColNum}`,
          grid_x: c,
          grid_y: r + 1,
          seat_type: "general",
        });
      }
    }
  }

  if (seatsToInsert.length > 0) {
    const { error: insErr } = await admin.from("seats").insert(seatsToInsert);
    if (insErr) {
      return NextResponse.json({ error: insErr.message }, { status: 400 });
    }
  }

  if (renumberDirection || startRowChanged) {
    const { data: allZoneSeats } = await admin
      .from("seats")
      .select("id, row_label, seat_number, grid_x, grid_y")
      .eq("zone_id", zoneId);
    const updates = (allZoneSeats || []).map((s) => {
      const nextRowLabel = String(startRowNum + (s.grid_y || 1) - 1);
      let seatColPart = String(s.grid_x);
      if (renumberDirection === "rtl") {
        seatColPart = String(newCols - s.grid_x + 1);
      } else if (renumberDirection === "ltr") {
        seatColPart = String(s.grid_x);
      } else if (s.seat_number && s.seat_number.includes("-")) {
        const parts = s.seat_number.split("-");
        seatColPart = parts[parts.length - 1] || String(s.grid_x);
      }
      return {
        id: s.id,
        row_label: nextRowLabel,
        seat_number: `${prefix}${nextRowLabel}-${seatColPart}`,
      };
    });
    for (let i = 0; i < updates.length; i += 50) {
      const batch = updates.slice(i, i + 50);
      await Promise.all(
        batch.map((u) =>
          admin
            .from("seats")
            .update({ row_label: u.row_label, seat_number: u.seat_number })
            .eq("id", u.id)
        )
      );
    }
  }

  const updatePayload: Record<string, unknown> = {
    layout_rows: newRows,
    layout_cols: newCols,
    start_row: startRowNum,
  };
  if (body.zone_name !== undefined && String(body.zone_name).trim()) {
    updatePayload.zone_name = String(body.zone_name).trim();
  }
  if (body.floor_name !== undefined) {
    updatePayload.floor_name = String(body.floor_name).trim() || "Floor 1";
  }
  if (body.row_band !== undefined) {
    updatePayload.row_band = Math.max(1, Number(body.row_band || 1));
  }
  if (
    body.position !== undefined &&
    ["left", "middle", "right", "full"].includes(body.position)
  ) {
    updatePayload.position = body.position;
  }

  const { data: updatedZone, error: updErr } = await admin
    .from("seat_zones")
    .update(updatePayload)
    .eq("id", zoneId)
    .select()
    .single();

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 400 });
  }

  return NextResponse.json({ zone: updatedZone });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can manage Seat Master." },
      { status: 403 }
    );
  }

  const zoneId = request.nextUrl.searchParams.get("zoneId");
  if (!zoneId) return NextResponse.json({ error: "Missing zoneId" }, { status: 400 });

  const admin = createAdminClient();
  const { data: zoneSeats } = await admin
    .from("seats")
    .select("id")
    .eq("zone_id", zoneId);

  const seatIds = (zoneSeats || []).map((s) => s.id);
  if (seatIds.length > 0) {
    const { data: booked } = await admin
      .from("event_signups")
      .select("id")
      .in("seat_id", seatIds)
      .limit(1);
    if (booked && booked.length > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot delete section: seats in this section are already assigned to event sign-ups.",
        },
        { status: 409 }
      );
    }
  }

  const { error } = await admin.from("seat_zones").delete().eq("id", zoneId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
