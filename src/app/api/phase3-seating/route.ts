import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { hasPermission } from "@/lib/permissions";
import { sendTransactionalEmail } from "@/lib/email";
import {
  renderTemplateString,
  resolveEmailTemplate,
  templateTextToHtml,
} from "@/lib/email-templates";
import { formatDualDate } from "@/lib/hijri";
import {
  buildPhase3Context,
  findContiguousBlock,
  sortSeatsByFillDirection,
  type SeatWithMeta,
} from "@/lib/phase3-seating";
import type { SeatType } from "@/types/database";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    !hasPermission(
      ctx.role,
      ctx.adminAccessMode,
      ctx.adminPermissions,
      "admin:phase3_seating"
    )
  ) {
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
  if (
    !ctx ||
    !hasPermission(
      ctx.role,
      ctx.adminAccessMode,
      ctx.adminPermissions,
      "admin:phase3_seating"
    )
  ) {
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
      zone_steps: Array.isArray(body.zone_steps) ? body.zone_steps : [],
      sort_order: body.sort_order ? String(body.sort_order) : "age_desc",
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
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "lq_manual_assign",
      targetType: "event_signups",
      targetId: itsNumber,
      eventId,
      details: { slotId, seatId },
    });
    return NextResponse.json({ success: true });
  }

  if (action === "unassign_seat") {
    const itsNumber = String(body.its_number || "");
    await Promise.all([
      admin
        .from("event_signups")
        .update({ seat_id: null, seat_pinned: false, seat_published: false })
        .eq("slot_id", slotId)
        .eq("its_number", itsNumber)
        .eq("status", "confirmed"),
      admin
        .from("lq_companion_seats")
        .delete()
        .eq("slot_id", slotId)
        .eq("guardian_its_number", itsNumber),
    ]);
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "lq_unassign_seat",
      targetType: "event_signups",
      targetId: itsNumber,
      eventId,
      details: { slotId },
    });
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
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "lq_toggle_pin",
      targetType: "event_signups",
      targetId: itsNumber,
      eventId,
      details: { slotId, pinned: Boolean(body.pinned) },
    });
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
    try {
      const { data: pinnedSignups } = await admin
        .from("event_signups")
        .select("its_number")
        .eq("slot_id", slotId)
        .eq("seat_pinned", true)
        .eq("status", "confirmed");
      const pinnedIts = (pinnedSignups || []).map((p) => p.its_number);
      if (pinnedIts.length > 0) {
        await admin
          .from("lq_companion_seats")
          .delete()
          .eq("slot_id", slotId)
          .not("guardian_its_number", "in", `(${pinnedIts.join(",")})`);
      } else {
        await admin.from("lq_companion_seats").delete().eq("slot_id", slotId);
      }
    } catch {
      // ignore
    }
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "lq_clear_unpinned",
      targetType: "event_days_slots",
      targetId: slotId,
      eventId,
    });
    return NextResponse.json({ success: true });
  }

  if (action === "reset_draft") {
    const { error: resetErr } = await admin
      .from("event_signups")
      .update({ seat_id: null, seat_pinned: false, seat_published: false })
      .eq("slot_id", slotId)
      .eq("seat_published", false)
      .eq("status", "confirmed");
    if (resetErr) {
      return NextResponse.json(
        { error: `Failed resetting draft: ${resetErr.message}` },
        { status: 500 }
      );
    }
    try {
      await admin.from("lq_companion_seats").delete().eq("slot_id", slotId);
    } catch {
      // ignore if 028 migration not run yet
    }
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "lq_reset_draft",
      targetType: "event_days_slots",
      targetId: slotId,
      eventId,
    });
    return NextResponse.json({ success: true });
  }

  if (action === "release_companion") {
    const seatId = String(body.seat_id || "");
    if (!seatId) {
      return NextResponse.json({ error: "Missing seat_id" }, { status: 400 });
    }
    const { error: relErr } = await admin
      .from("lq_companion_seats")
      .delete()
      .eq("slot_id", slotId)
      .eq("seat_id", seatId);
    if (relErr) {
      return NextResponse.json(
        { error: `Failed releasing child hold: ${relErr.message}` },
        { status: 500 }
      );
    }
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "lq_release_companion",
      targetType: "lq_companion_seats",
      targetId: seatId,
      eventId,
      details: { slotId, seatId },
    });
    return NextResponse.json({ success: true });
  }

  if (action === "generate_proposal") {
    const dryRun = Boolean(body.dry_run);
    const targetRuleName = body.target_rule_name
      ? String(body.target_rule_name)
      : null;
    const phase3 = await buildPhase3Context(admin, eventId, slotId);

    const takenSeatIds = new Set<string>();
    const assignedMap = new Map<string, { seatId: string; pinned: boolean }>();
    const companionList: Array<{ guardianIts: string; seatId: string; label: string }> =
      [];

    // 1. Keep existing pinned seats (and any existing assignments when running for a single rule group)
    for (const a of phase3.attendees) {
      const keepExisting =
        a.seat_id && (a.seat_pinned || Boolean(targetRuleName));
      if (keepExisting && a.seat_id) {
        takenSeatIds.add(a.seat_id);
        assignedMap.set(a.its_number, { seatId: a.seat_id, pinned: a.seat_pinned });
      }
    }
    for (const c of phase3.companionSeats || []) {
      if (assignedMap.has(c.guardian_its_number)) {
        takenSeatIds.add(c.seat_id);
        companionList.push({
          guardianIts: c.guardian_its_number,
          seatId: c.seat_id,
          label: c.label,
        });
      }
    }

    // 2. VIP Pre-Pinning (seats with vip_its_number)
    if (!targetRuleName) {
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
    }

    // 3. Sort remaining attendees by rule priority and rule-specific sort_order
    const remaining = phase3.attendees
      .filter((a) => {
        if (assignedMap.has(a.its_number)) return false;
        if (targetRuleName && a.recommended_rule !== targetRuleName) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.recommended_priority !== b.recommended_priority) {
          return a.recommended_priority - b.recommended_priority;
        }
        const sortMode = a.recommended_sort_order || "age_desc";
        if (sortMode === "age_desc" && a.age !== b.age) return b.age - a.age;
        if (sortMode === "age_asc" && a.age !== b.age) return a.age - b.age;
        if (sortMode === "hof_id_asc" && a.hof_id !== b.hof_id) {
          return a.hof_id.localeCompare(b.hof_id);
        }
        if (a.daily !== b.daily) return a.daily ? -1 : 1;
        if (a.phase2_jaali_days !== b.phase2_jaali_days) {
          return a.phase2_jaali_days - b.phase2_jaali_days;
        }
        return a.its_number.localeCompare(b.its_number);
      });

    const matchesSeatType = (s: SeatWithMeta, desiredType: string): boolean => {
      if (desiredType === "chair") return s.seat_type === "chair";
      if (desiredType === "vip") return s.seat_type === "vip";
      // Protected guard: never assign vip or chair seats to non-VIP / non-Chair rules
      if (s.seat_type === "vip" || s.seat_type === "chair") return false;
      if (desiredType === "plus_child") return s.seat_type === "plus_child" || s.seat_type === "general" || s.seat_type === "standard";
      if (desiredType === "child") return s.seat_type === "child" || s.seat_type === "general" || s.seat_type === "standard";
      return true;
    };

    for (const att of remaining) {
      const open = phase3.bookableSeats.filter((s) => !takenSeatIds.has(s.id));
      const steps =
        att.recommended_zone_steps && att.recommended_zone_steps.length > 0
          ? att.recommended_zone_steps
          : att.recommended_zone_name
          ? [{ zone_name: att.recommended_zone_name, fill_direction: "row_ltr" as const }]
          : [];

      let placed = false;

      for (const step of steps) {
        const zn = step.zone_name.trim().toLowerCase();
        const zoneOpen = open.filter(
          (s) =>
            (s.zone_name.toLowerCase().includes(zn) ||
              s.floor_name.toLowerCase().includes(zn)) &&
            matchesSeatType(s, step.seat_type || att.recommended_seat_type)
        );
        if (zoneOpen.length === 0) continue;

        // Contiguous block for +Child with adjacent child seat(s)
        const extraChildren =
          att.recommended_seat_type === "plus_child"
            ? att.adjacent_child_seats_needed || 0
            : 0;
        if (extraChildren > 0) {
          const block = findContiguousBlock(zoneOpen, 1 + extraChildren);
          if (block && block.length >= 1 + extraChildren) {
            takenSeatIds.add(block[0].id);
            assignedMap.set(att.its_number, { seatId: block[0].id, pinned: false });
            for (let k = 1; k <= extraChildren; k++) {
              takenSeatIds.add(block[k].id);
              companionList.push({
                guardianIts: att.its_number,
                seatId: block[k].id,
                label:
                  att.companion_seat_labels?.[k - 1] ||
                  `Child of ${att.first_name?.[0] ? `${att.first_name[0]}. ` : ""}${att.last_name}`,
              });
            }
            placed = true;
            break;
          }
        }

        const ordered = sortSeatsByFillDirection(
          zoneOpen,
          step.fill_direction || "row_ltr"
        );
        if (ordered.length > 0) {
          takenSeatIds.add(ordered[0].id);
          assignedMap.set(att.its_number, { seatId: ordered[0].id, pinned: false });
          placed = true;
          break;
        }
      }

      // Soft fallback if no zone_steps matched (only for non-VIP / non-Chair)
      if (!placed && att.recommended_seat_type !== "vip" && att.recommended_seat_type !== "chair" && steps.length === 0) {
        const fallbackSeats = sortSeatsByFillDirection(
          open.filter((s) => matchesSeatType(s, att.recommended_seat_type)),
          "row_ltr"
        );
        if (fallbackSeats.length > 0) {
          takenSeatIds.add(fallbackSeats[0].id);
          assignedMap.set(att.its_number, { seatId: fallbackSeats[0].id, pinned: false });
        }
      }
    }

    const unassignedAfter = phase3.attendees.filter(
      (a) => !assignedMap.has(a.its_number)
    );
    const openAfter = phase3.bookableSeats.filter((s) => !takenSeatIds.has(s.id));

    if (!dryRun) {
      // 1. Clear unpinned seat assignments in bulk first to avoid unique (slot_id, seat_id) collisions when seats swap
      const unpinnedSignupIds = phase3.attendees
        .filter((att) => {
          const assignment = assignedMap.get(att.its_number);
          return Boolean(att.signup_id) && !assignment?.pinned;
        })
        .map((att) => att.signup_id as string);

      for (let i = 0; i < unpinnedSignupIds.length; i += 200) {
        const chunk = unpinnedSignupIds.slice(i, i + 200);
        const { error: clearErr } = await admin
          .from("event_signups")
          .update({
            seat_id: null,
            seat_pinned: false,
            seat_published: false,
          })
          .in("id", chunk);
        if (clearErr) {
          return NextResponse.json(
            { error: `Failed clearing draft seats: ${clearErr.message}` },
            { status: 500 }
          );
        }
      }

      // 2. Save draft assignments (seat_published = false) in parallel batches
      const toSave = phase3.attendees.filter((att) => {
        const assignment = assignedMap.get(att.its_number);
        return Boolean(assignment?.seatId);
      });

      for (let i = 0; i < toSave.length; i += 25) {
        const batch = toSave.slice(i, i + 25);
        const results = await Promise.all(
          batch.map((att) => {
            const assignment = assignedMap.get(att.its_number)!;
            const seatId = assignment.seatId;
            const pinned = assignment.pinned;
            if (att.signup_id) {
              return admin
                .from("event_signups")
                .update({
                  seat_id: seatId,
                  seat_pinned: pinned,
                  seat_published: false,
                })
                .eq("id", att.signup_id);
            }
            return admin.from("event_signups").insert({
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
          })
        );
        const firstErr = results.find((r) => r.error)?.error;
        if (firstErr) {
          return NextResponse.json(
            { error: `Failed saving draft assignment: ${firstErr.message}` },
            { status: 500 }
          );
        }
      }

      // Sync lq_companion_seats for adjacent child holds
      try {
        await admin.from("lq_companion_seats").delete().eq("slot_id", slotId);
        if (companionList.length > 0) {
          await admin.from("lq_companion_seats").insert(
            companionList.map((c) => ({
              event_id: eventId,
              slot_id: slotId,
              guardian_its_number: c.guardianIts,
              seat_id: c.seatId,
              label: c.label,
            }))
          );
        }
      } catch {
        // ignore if 028 migration not run yet
      }

      await logAuditEvent(admin, {
        actorEmail: ctx.user.email || "unknown",
        action: "lq_generate_proposal",
        targetType: "event_days_slots",
        targetId: slotId,
        eventId,
        details: {
          proposedSeated: assignedMap.size,
          companionSeatsReserved: companionList.length,
          unassignedCount: unassignedAfter.length,
          targetRuleName,
        },
      });
    }

    return NextResponse.json({
      dryRun,
      totalAttendees: phase3.attendees.length,
      proposedSeated: assignedMap.size,
      companionSeatsReserved: companionList.length,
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
        eventId,
        eventType: "sherullah",
        createdBy: ctx.user.email || undefined,
      });
      notifiedCount += 1;
    }

    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "lq_publish_and_notify",
      targetType: "event_days_slots",
      targetId: slotId,
      eventId,
      details: { notifiedCount },
    });

    return NextResponse.json({ success: true, notifiedCount });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
