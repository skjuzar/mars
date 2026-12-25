import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSlotVersionIds } from "@/lib/seat-master";
import { calculateAgeFromYob } from "@/lib/validation";
import { sendTransactionalEmail } from "@/lib/email";
import {
  renderTemplateString,
  resolveEmailTemplate,
  templateTextToHtml,
} from "@/lib/email-templates";
import { formatDualDate } from "@/lib/hijri";
import type { MemberProfile, Phase3SeatingRule, SeatType } from "@/types/database";

interface Phase3Config {
  lqChildMinAge: number;
  lqChildMaxAge: number;
  jaaliChildMaxAge: number;
  jaaliAdultMinAge: number;
  jaaliAdultMaxAge: number;
}

interface SeatWithMeta {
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

async function loadPhase3Config(
  admin: ReturnType<typeof createAdminClient>
): Promise<Phase3Config> {
  const cfg: Phase3Config = {
    lqChildMinAge: 7,
    lqChildMaxAge: 12,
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
      "jaali_child_max_age",
      "jaali_adult_min_age",
      "jaali_adult_max_age",
    ]);

  for (const row of data || []) {
    const val = Number(row.setting_value);
    if (!Number.isFinite(val) || val < 0) continue;
    if (row.setting_key === "lq_child_zone_min_age") cfg.lqChildMinAge = Math.floor(val);
    else if (row.setting_key === "lq_child_zone_max_age") cfg.lqChildMaxAge = Math.floor(val);
    else if (row.setting_key === "jaali_child_max_age") cfg.jaaliChildMaxAge = Math.floor(val);
    else if (row.setting_key === "jaali_adult_min_age") cfg.jaaliAdultMinAge = Math.floor(val);
    else if (row.setting_key === "jaali_adult_max_age") cfg.jaaliAdultMaxAge = Math.floor(val);
  }
  return cfg;
}

function evaluateMemberRule(
  member: MemberProfile & { age: number; chair_needed: boolean },
  hofHasSmallChild: boolean,
  rules: Phase3SeatingRule[],
  cfg: Phase3Config
): {
  priority: number;
  ruleName: string;
  targetSeatType: SeatType;
  targetZoneName: string | null;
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
      case "chair":
        matched = Boolean(member.chair || member.chair_needed);
        break;
      case "plus_child":
        matched =
          hofHasSmallChild &&
          member.age >= cfg.jaaliAdultMinAge &&
          member.age <= cfg.jaaliAdultMaxAge;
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
      return {
        priority: r.priority_no,
        ruleName: r.rule_name,
        targetSeatType: (r.target_seat_type as SeatType) || "general",
        targetZoneName: r.target_zone_name || null,
      };
    }
  }

  return {
    priority: 999,
    ruleName: "General",
    targetSeatType: "general",
    targetZoneName: null,
  };
}

async function buildPhase3Context(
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
    { data: allEventSignups },
    { data: allSlots },
    cfg,
  ] = await Promise.all([
    admin.from("event_days_slots").select("*").eq("id", slotId).single(),
    admin
      .from("seat_master_collections")
      .select("*, items:seat_master_collection_items(version_id, sort_order, version:seat_master_versions(id, version_name))")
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
      .from("event_signups")
      .select("id, slot_id, its_number, seat_id, seat_published, seat_pinned, status")
      .eq("event_id", eventId)
      .eq("status", "confirmed"),
    admin
      .from("event_days_slots")
      .select("id, is_lailat_ul_qadr")
      .eq("event_id", eventId),
    loadPhase3Config(admin),
  ]);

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
  for (const m of membersWithAge) {
    if (m.age <= cfg.jaaliChildMaxAge && m.hof_id) {
      hofHasSmallChild.add(m.hof_id);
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
      const rec = evaluateMemberRule(
        { ...m, chair_needed: Boolean(reg?.chair_needed) },
        hofHasSmallChild.has(m.hof_id),
        (rules || []) as Phase3SeatingRule[],
        cfg
      );
      return {
        its_number: m.its_number,
        hof_id: m.hof_id,
        first_name: m.first_name,
        last_name: m.last_name,
        name: `${m.first_name} ${m.last_name}`.trim(),
        initials: `${m.first_name?.[0] || ""}${m.last_name?.[0] || ""}`.toUpperCase(),
        age: m.age,
        title: m.title || null,
        chair: Boolean(m.chair || reg?.chair_needed),
        is_vip: Boolean(m.is_vip),
        has_small_child:
          hofHasSmallChild.has(m.hof_id) &&
          m.age >= cfg.jaaliAdultMinAge &&
          m.age <= cfg.jaaliAdultMaxAge,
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
      };
    });

  // Compute Deficit
  const bookableSeats = allSeats.filter(
    (s) => s.seat_type !== "aisle" && s.seat_type !== "blocked"
  );
  const occupiedSeatIds = new Set(
    attendees.map((a) => a.seat_id).filter((id): id is string => Boolean(id))
  );
  const openBookableSeats = bookableSeats.filter((s) => !occupiedSeatIds.has(s.id));
  const unassignedAttendees = attendees.filter((a) => !a.seat_id);

  const byCategory: Array<{ category: string; unassigned: number; openSeats: number; deficit: number }> = [];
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
        ? s.seat_type === "general" || s.seat_type === "standard" || s.seat_type === "jaali"
        : s.seat_type === targetType
    ).length;
    byCategory.push({
      category: cat,
      unassigned: need.length,
      openSeats: openForType,
      deficit: Math.max(0, need.length - openForType),
    });
  }

  return {
    slot,
    collections: collections || [],
    rules: (rules || []) as Phase3SeatingRule[],
    layouts: Array.from(layoutsMap.values()),
    allSeats,
    bookableSeats,
    attendees,
    deficit: {
      totalUnassigned: unassignedAttendees.length,
      totalOpenSeats: openBookableSeats.length,
      overallDeficit: Math.max(0, unassignedAttendees.length - openBookableSeats.length),
      byCategory,
    },
  };
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || (ctx.role !== "admin" && ctx.role !== "super_admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const eventId = request.nextUrl.searchParams.get("eventId");
  const slotId = request.nextUrl.searchParams.get("slotId");
  if (!eventId || !slotId) {
    return NextResponse.json(
      { error: "Missing eventId or slotId" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const data = await buildPhase3Context(admin, eventId, slotId);
  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || (ctx.role !== "admin" && ctx.role !== "super_admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const action = String(body.action || "");
  const eventId = String(body.event_id || "");
  const slotId = String(body.slot_id || "");
  const admin = createAdminClient();

  if (action === "assign_collection") {
    const collectionId = body.collection_id ? String(body.collection_id) : null;
    await admin
      .from("event_days_slots")
      .update({
        seat_master_enabled: Boolean(collectionId),
        seat_master_collection_id: collectionId,
      })
      .eq("id", slotId);
    return NextResponse.json({ success: true });
  }

  if (action === "save_rule" || action === "delete_rule") {
    if (ctx.role !== "super_admin") {
      return NextResponse.json(
        { error: "Super Admin access required." },
        { status: 403 }
      );
    }
    if (action === "delete_rule") {
      await admin.from("phase3_seating_rules").delete().eq("id", body.id);
      return NextResponse.json({ success: true });
    }
    const payload = {
      rule_name: String(body.rule_name || "").trim(),
      priority_no: Number(body.priority_no) || 100,
      condition_type: String(body.condition_type || "custom"),
      condition_config: body.condition_config || {},
      target_seat_type: body.target_seat_type || "general",
      target_zone_name: body.target_zone_name ? String(body.target_zone_name).trim() : null,
      is_active: body.is_active !== false,
    };
    if (body.id) {
      await admin.from("phase3_seating_rules").update(payload).eq("id", body.id);
    } else {
      await admin.from("phase3_seating_rules").insert(payload);
    }
    return NextResponse.json({ success: true });
  }

  if (!eventId || !slotId) {
    return NextResponse.json(
      { error: "Missing event_id or slot_id" },
      { status: 400 }
    );
  }

  if (action === "assign_seat") {
    const itsNumber = String(body.its_number || "");
    const seatId = String(body.seat_id || "");

    // Check if seat is currently occupied by someone else
    const { data: occupant } = await admin
      .from("event_signups")
      .select("id, its_number, seat_id")
      .eq("slot_id", slotId)
      .eq("seat_id", seatId)
      .eq("status", "confirmed")
      .maybeSingle();

    const { data: targetExisting } = await admin
      .from("event_signups")
      .select("id, seat_id")
      .eq("slot_id", slotId)
      .eq("its_number", itsNumber)
      .eq("status", "confirmed")
      .maybeSingle();

    if (occupant && occupant.its_number !== itsNumber) {
      if (body.swap_if_occupied) {
        await admin
          .from("event_signups")
          .update({
            seat_id: targetExisting?.seat_id || null,
            seat_published: false,
          })
          .eq("id", occupant.id);
      } else {
        await admin
          .from("event_signups")
          .update({ seat_id: null, seat_pinned: false, seat_published: false })
          .eq("id", occupant.id);
      }
    }

    if (targetExisting) {
      await admin
        .from("event_signups")
        .update({ seat_id: seatId, seat_published: false })
        .eq("id", targetExisting.id);
    } else {
      await admin.from("event_signups").insert({
        event_id: eventId,
        slot_id: slotId,
        its_number: itsNumber,
        signed_up_by_auth_id: ctx.user.id,
        seat_id: seatId,
        signup_role: "attendee",
        raza_status: "not_required",
        status: "confirmed",
        seat_published: false,
        seat_pinned: false,
      });
    }
    return NextResponse.json({ success: true });
  }

  if (action === "unassign_seat") {
    const itsNumber = String(body.its_number || "");
    await admin
      .from("event_signups")
      .update({ seat_id: null, seat_pinned: false, seat_published: false })
      .eq("slot_id", slotId)
      .eq("its_number", itsNumber)
      .eq("status", "confirmed");
    return NextResponse.json({ success: true });
  }

  if (action === "toggle_pin") {
    const itsNumber = String(body.its_number || "");
    await admin
      .from("event_signups")
      .update({ seat_pinned: Boolean(body.pinned) })
      .eq("slot_id", slotId)
      .eq("its_number", itsNumber)
      .eq("status", "confirmed");
    return NextResponse.json({ success: true });
  }

  if (action === "clear_unpinned") {
    await admin
      .from("event_signups")
      .update({ seat_id: null })
      .eq("slot_id", slotId)
      .eq("seat_pinned", false)
      .eq("seat_published", false)
      .eq("status", "confirmed");
    return NextResponse.json({ success: true });
  }

  if (action === "generate_proposal") {
    const dryRun = Boolean(body.dry_run);
    const phase3 = await buildPhase3Context(admin, eventId, slotId);

    const takenSeatIds = new Set<string>();
    const assignedMap = new Map<string, { seatId: string; pinned: boolean }>();

    // 1. Keep existing pinned seats
    for (const a of phase3.attendees) {
      if (a.seat_id && a.seat_pinned) {
        takenSeatIds.add(a.seat_id);
        assignedMap.set(a.its_number, { seatId: a.seat_id, pinned: true });
      }
    }

    // 2. VIP Pre-Pinning (seats with vip_its_number)
    for (const seat of phase3.bookableSeats) {
      if (!seat.vip_its_number || takenSeatIds.has(seat.id)) continue;
      const vipAttendee = phase3.attendees.find(
        (a) => a.its_number === seat.vip_its_number && !assignedMap.has(a.its_number)
      );
      if (vipAttendee) {
        takenSeatIds.add(seat.id);
        assignedMap.set(vipAttendee.its_number, { seatId: seat.id, pinned: true });
      }
    }

    // 3. Sort remaining attendees by rule priority, HOF grouping, Daily & Phase 2 fairness
    const remaining = phase3.attendees
      .filter((a) => !assignedMap.has(a.its_number))
      .sort((a, b) => {
        if (a.recommended_priority !== b.recommended_priority) {
          return a.recommended_priority - b.recommended_priority;
        }
        if (a.daily !== b.daily) return a.daily ? -1 : 1;
        if (a.phase2_jaali_days !== b.phase2_jaali_days) {
          return a.phase2_jaali_days - b.phase2_jaali_days;
        }
        if (a.hof_id !== b.hof_id) return a.hof_id.localeCompare(b.hof_id);
        return a.its_number.localeCompare(b.its_number);
      });

    const pickSeatForAttendee = (
      att: (typeof remaining)[number]
    ): SeatWithMeta | null => {
      const open = phase3.bookableSeats.filter((s) => !takenSeatIds.has(s.id));
      const zoneMatch = (s: SeatWithMeta) =>
        !att.recommended_zone_name ||
        s.zone_name.toLowerCase().includes(att.recommended_zone_name.toLowerCase()) ||
        s.floor_name.toLowerCase().includes(att.recommended_zone_name.toLowerCase());

      // Strict Chair rule: Chair members get Chair seats only
      if (att.recommended_seat_type === "chair") {
        return open.find((s) => s.seat_type === "chair" && zoneMatch(s)) || null;
      }

      // Try exact seat_type + zone match
      const exact = open.find(
        (s) =>
          zoneMatch(s) &&
          (att.recommended_seat_type === "general"
            ? s.seat_type === "general" ||
              s.seat_type === "standard" ||
              s.seat_type === "jaali"
            : s.seat_type === att.recommended_seat_type)
      );
      if (exact) return exact;

      // Fallback within target zone (general/standard) if zone specified
      if (att.recommended_zone_name) {
        const inZone = open.find(
          (s) =>
            zoneMatch(s) &&
            (s.seat_type === "general" ||
              s.seat_type === "standard" ||
              s.seat_type === "jaali")
        );
        if (inZone) return inZone;
      }

      // General fallback (only if rule is general or non-chair soft zone)
      if (att.recommended_seat_type !== "vip") {
        return (
          open.find(
            (s) =>
              s.seat_type === "general" ||
              s.seat_type === "standard" ||
              s.seat_type === "jaali"
          ) || null
        );
      }
      return null;
    };

    for (const att of remaining) {
      const seat = pickSeatForAttendee(att);
      if (seat) {
        takenSeatIds.add(seat.id);
        assignedMap.set(att.its_number, { seatId: seat.id, pinned: false });
      }
    }

    const unassignedAfter = phase3.attendees.filter(
      (a) => !assignedMap.has(a.its_number)
    );
    const openAfter = phase3.bookableSeats.filter((s) => !takenSeatIds.has(s.id));

    if (!dryRun) {
      // Save draft assignments (seat_published = false)
      for (const att of phase3.attendees) {
        const assignment = assignedMap.get(att.its_number);
        const seatId = assignment?.seatId || null;
        const pinned = assignment?.pinned || false;
        if (att.signup_id) {
          await admin
            .from("event_signups")
            .update({
              seat_id: seatId,
              seat_pinned: pinned,
              seat_published: false,
            })
            .eq("id", att.signup_id);
        } else if (seatId) {
          await admin.from("event_signups").insert({
            event_id: eventId,
            slot_id: slotId,
            its_number: att.its_number,
            signed_up_by_auth_id: ctx.user.id,
            seat_id: seatId,
            signup_role: "attendee",
            raza_status: "not_required",
            status: "confirmed",
            seat_published: false,
            seat_pinned: pinned,
          });
        }
      }
    }

    return NextResponse.json({
      dryRun,
      totalAttendees: phase3.attendees.length,
      proposedSeated: assignedMap.size,
      unassignedCount: unassignedAfter.length,
      openSeatsRemaining: openAfter.length,
      overallDeficit: Math.max(0, unassignedAfter.length - openAfter.length),
    });
  }

  if (action === "publish_and_notify") {
    const phase3 = await buildPhase3Context(admin, eventId, slotId);
    const { data: ev } = await admin
      .from("events")
      .select("title")
      .eq("id", eventId)
      .single();

    await admin
      .from("event_signups")
      .update({ seat_published: true })
      .eq("slot_id", slotId)
      .eq("status", "confirmed")
      .not("seat_id", "is", null);

    const seatById = new Map(phase3.allSeats.map((s) => [s.id, s]));
    const dual = phase3.slot ? formatDualDate(phase3.slot.event_date) : null;
    const tmpl = await resolveEmailTemplate(
      eventId,
      "sherullah_phase3_seat_published"
    );

    let notifiedCount = 0;
    for (const att of phase3.attendees) {
      if (!att.seat_id) continue;
      const seat = seatById.get(att.seat_id);
      if (!seat) continue;

      const { data: contacts } = await admin
        .from("member_contacts")
        .select("contact_value, is_default")
        .eq("its_number", att.its_number)
        .eq("contact_type", "email");

      const email =
        contacts?.find((c) => c.is_default)?.contact_value ||
        contacts?.[0]?.contact_value;
      if (!email) continue;

      const vars = {
        event_title: ev?.title || "Sherullah",
        member_name: att.name,
        its_number: att.its_number,
        sub_event_name: phase3.slot?.sub_event_name || "Lailat-ul Qadr",
        event_date: dual ? `${dual.gregorian} (${dual.hijri})` : "",
        event_time: phase3.slot?.time_slot_label || "",
        floor_name: `${seat.version_name} — ${seat.floor_name}`,
        zone_name: seat.zone_name,
        seat_number: seat.seat_number,
      };
      await sendTransactionalEmail({
        toEmail: email,
        toName: att.name,
        subject: renderTemplateString(tmpl.subject_template, vars),
        htmlContent: templateTextToHtml(
          renderTemplateString(tmpl.body_template, vars)
        ),
      });
      notifiedCount += 1;
    }

    return NextResponse.json({ success: true, notifiedCount });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
