import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import {
  computeSherullahQuota,
  evaluateJaaliEligibility,
  getSherullahSettings,
  isWeekendDateStr,
  isWithinEditLockout,
} from "@/lib/sherullah";
import {
  resolveSlotVersionIds,
  resolveVersionIdsForSlots,
} from "@/lib/seat-master";
import { sendTransactionalEmail } from "@/lib/email";
import {
  renderTemplateString,
  resolveEmailTemplate,
  templateTextToHtml,
} from "@/lib/email-templates";
import { calculateAgeFromYob } from "@/lib/validation";
import { formatDualDate } from "@/lib/hijri";
import type { EmailTriggerType } from "@/types/database";

function formatUtcToPst(iso: string | null | undefined): string {
  if (!iso) return "See Miqaat Management Portal";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "See Miqaat Management Portal";
  return (
    d.toLocaleString("en-US", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }) + " PST"
  );
}

async function sendSlotNotificationEmail(
  admin: ReturnType<typeof createAdminClient>,
  params: {
    eventId: string;
    eventTitle: string;
    triggerType: EmailTriggerType;
    itsNumber: string;
    subEventName: string;
    eventDate: string;
    eventTime: string;
    seatNumber: string;
    createdBy?: string;
  }
) {
  const [{ data: mp }, { data: contacts }] = await Promise.all([
    admin
      .from("member_profiles")
      .select("first_name, last_name")
      .eq("its_number", params.itsNumber)
      .maybeSingle(),
    admin
      .from("member_contacts")
      .select("contact_value, is_default")
      .eq("its_number", params.itsNumber)
      .eq("contact_type", "email"),
  ]);

  const email =
    contacts?.find((c) => c.is_default)?.contact_value ||
    contacts?.[0]?.contact_value;
  if (!email) return;

  const memberName = mp
    ? `${mp.first_name} ${mp.last_name}`.trim()
    : params.itsNumber;
  const dual = formatDualDate(params.eventDate);
  const tmpl = await resolveEmailTemplate(params.eventId, params.triggerType);
  const vars = {
    event_title: params.eventTitle,
    member_name: memberName,
    its_number: params.itsNumber,
    sub_event_name: params.subEventName || "Sherullah",
    event_date: `${dual.gregorian} (${dual.hijri})`,
    event_time: params.eventTime || "",
    seat_number: params.seatNumber,
  };
  await sendTransactionalEmail({
    toEmail: email,
    toName: memberName,
    subject: renderTemplateString(tmpl.subject_template, vars),
    htmlContent: templateTextToHtml(
      renderTemplateString(tmpl.body_template, vars)
    ),
    eventId: params.eventId,
    eventType: "sherullah",
    createdBy: params.createdBy,
  });
}

async function upsertMemberSlotSeat(
  admin: ReturnType<typeof createAdminClient>,
  params: {
    eventId: string;
    slotId: string;
    itsNumber: string;
    seatId: string;
    actorId: string;
  }
) {
  const { data: existing } = await admin
    .from("event_signups")
    .select("id")
    .eq("event_id", params.eventId)
    .eq("slot_id", params.slotId)
    .eq("its_number", params.itsNumber)
    .eq("status", "confirmed")
    .maybeSingle();

  if (existing) {
    return admin
      .from("event_signups")
      .update({ seat_id: params.seatId, no_show_hadiya: false })
      .eq("id", existing.id)
      .select()
      .single();
  }

  return admin
    .from("event_signups")
    .insert({
      event_id: params.eventId,
      slot_id: params.slotId,
      its_number: params.itsNumber,
      signed_up_by_auth_id: params.actorId,
      seat_id: params.seatId,
      signup_role: "attendee",
      raza_status: "not_required",
      status: "confirmed",
      no_show_hadiya: false,
    })
    .select()
    .single();
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const eventId = request.nextUrl.searchParams.get("eventId");
  const slotIdParam = request.nextUrl.searchParams.get("slotId");
  if (!eventId) {
    return NextResponse.json({ error: "Missing eventId" }, { status: 400 });
  }

  const admin = createAdminClient();
  const isStaff = ctx.role === "admin" || ctx.role === "super_admin";
  const familyIts = ctx.familyMembers.map((m) => m.its_number);

  let regsQuery = admin
    .from("sherullah_member_registrations")
    .select("*")
    .eq("event_id", eventId);

  if (!isStaff && familyIts.length > 0) {
    regsQuery = regsQuery.in("its_number", familyIts);
  }

  const [{ data: regs }, { data: slots }, { data: waitlistRaw }, shConfig] =
    await Promise.all([
      regsQuery,
      admin
        .from("event_days_slots")
        .select(
          "id, sub_event_name, event_date, time_slot_label, start_time, is_lailat_ul_qadr, seat_master_version_id, seat_master_collection_id"
        )
        .eq("event_id", eventId)
        .order("event_date", { ascending: true }),
      admin
        .from("sherullah_jaali_waitlist")
        .select(
          "*, seat:seats(id, seat_number), member:member_profiles(hof_id, first_name, last_name)"
        )
        .eq("event_id", eventId)
        .order("priority_tier", { ascending: true })
        .order("registered_at", { ascending: true }),
      getSherullahSettings(admin),
    ]);

  const signups: Array<Record<string, unknown>> = [];
  for (let from = 0; ; from += 1000) {
    const { data: page } = await admin
      .from("event_signups")
      .select(
        "id, slot_id, its_number, seat_id, no_show_hadiya, seat:seats(id, seat_number), member:member_profiles(hof_id, first_name, middle_name, last_name)"
      )
      .eq("event_id", eventId)
      .eq("status", "confirmed")
      .range(from, from + 999);
    if (!page || page.length === 0) break;
    signups.push(...page);
    if (page.length < 1000) break;
  }

  // Never expose jaali_ineligible_reasons to regular members
  const sanitizedRegs = (regs || []).map((r) =>
    isStaff ? r : { ...r, jaali_ineligible_reasons: undefined }
  );

  // Compute remaining Jaali seats per slot
  const slotVersionMap = await resolveVersionIdsForSlots(admin, slots || []);
  const versionIds = Array.from(
    new Set(Array.from(slotVersionMap.values()).flat())
  );

  const jaaliSeatsByVersion = new Map<string, Array<{ id: string; seat_number: string }>>();
  for (const vid of versionIds) {
    const { data: zones } = await admin
      .from("seat_zones")
      .select("seats(id, seat_type, seat_number)")
      .eq("version_id", vid);
    const list: Array<{ id: string; seat_number: string }> = [];
    for (const z of zones || []) {
      for (const s of (z.seats || []) as Array<{
        id: string;
        seat_type: string;
        seat_number: string;
      }>) {
        if (s.seat_type === "jaali") list.push({ id: s.id, seat_number: s.seat_number });
      }
    }
    jaaliSeatsByVersion.set(vid, list);
  }

  const slotAvailability = (slots || []).map((slot) => {
    const vIds = slotVersionMap.get(slot.id) || [];
    const jaaliSeats = vIds.flatMap((vid) => jaaliSeatsByVersion.get(vid) || []);
    const occupiedIds = new Set(
      (signups || [])
        .filter((su) => su.slot_id === slot.id && su.seat_id)
        .map((su) => su.seat_id as string)
    );
    const openCount = jaaliSeats.filter((s) => !occupiedIds.has(s.id)).length;
    const reservedCount = slot.is_lailat_ul_qadr ? 0 : shConfig.reservedJaaliPerDay;
    const bookableAvailable = Math.max(0, openCount - reservedCount);
    return {
      ...slot,
      total_jaali_seats: jaaliSeats.length,
      reserved_jaali_seats: reservedCount,
      open_jaali_seats_including_reserved: openCount,
      available_jaali_seats: bookableAvailable,
      is_locked: isWithinEditLockout(slot, shConfig.editLockoutHours),
    };
  });

  const phoneByIts = new Map<string, string>();
  if (isStaff) {
    const { data: phoneRows } = await admin
      .from("member_contacts")
      .select("its_number, contact_value, is_default")
      .eq("contact_type", "phone");
    for (const p of phoneRows || []) {
      if (!phoneByIts.has(p.its_number) || p.is_default) {
        phoneByIts.set(p.its_number, p.contact_value);
      }
    }
  }

  // Compute waitlist position per slot & privacy-filtered waitlist
  const pendingBySlot = new Map<string, string[]>();
  for (const w of waitlistRaw || []) {
    if (w.status !== "pending") continue;
    if (!pendingBySlot.has(w.slot_id)) pendingBySlot.set(w.slot_id, []);
    pendingBySlot.get(w.slot_id)!.push(w.id);
  }

  const waitlistFormatted = (waitlistRaw || [])
    .filter((w) => isStaff || familyIts.includes(w.its_number))
    .map((w) => {
      const queue = pendingBySlot.get(w.slot_id) || [];
      const pos = w.status === "pending" ? queue.indexOf(w.id) + 1 : null;
      const mp = (w as unknown as {
        member?: { hof_id: string; first_name: string; last_name: string };
      }).member;
      return {
        id: w.id,
        event_id: w.event_id,
        slot_id: w.slot_id,
        its_number: w.its_number,
        priority_tier: w.priority_tier,
        status: w.status,
        assigned_seat_id: w.assigned_seat_id,
        seat_number: (w as unknown as { seat?: { seat_number?: string } }).seat
          ?.seat_number,
        registered_at: w.registered_at,
        notified_at: w.notified_at,
        position: pos && pos > 0 ? pos : null,
        ...(isStaff
          ? {
              member_name: mp ? `${mp.first_name} ${mp.last_name}` : w.its_number,
              hof_id: mp?.hof_id || "—",
              phone: phoneByIts.get(w.its_number) || null,
            }
          : {}),
      };
    });

  let assignedSeatsForSlot: Array<{
    signup_id: string;
    its_number: string;
    member_name: string;
    first_name: string;
    middle_name: string | null;
    last_name: string;
    hof_id: string;
    phone: string | null;
    seat_id: string;
    seat_number: string;
  }> = [];

  if (isStaff && slotIdParam) {
    assignedSeatsForSlot = (signups || [])
      .filter((su) => su.slot_id === slotIdParam && su.seat_id)
      .map((su) => {
        const mp = (su as unknown as {
          member?: {
            hof_id: string;
            first_name: string;
            middle_name?: string | null;
            last_name: string;
          };
        }).member;
        const st = (su as unknown as { seat?: { id: string; seat_number: string } })
          .seat;
        const its = String(su.its_number);
        return {
          signup_id: String(su.id),
          its_number: its,
          member_name: mp
            ? [mp.first_name, mp.middle_name, mp.last_name].filter(Boolean).join(" ")
            : its,
          first_name: mp?.first_name || its,
          middle_name: mp?.middle_name || null,
          last_name: mp?.last_name || "",
          hof_id: mp?.hof_id || "—",
          phone: phoneByIts.get(its) || null,
          seat_id: String(su.seat_id),
          seat_number: st?.seat_number || "—",
        };
      })
      .sort((a, b) => a.seat_number.localeCompare(b.seat_number));
  }

  return NextResponse.json({
    registrations: sanitizedRegs,
    slots: slotAvailability,
    settings: shConfig,
    waitlist: waitlistFormatted,
    assignedSeats: isStaff ? assignedSeatsForSlot : undefined,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const action = String(body.action || "");
  const eventId = String(body.event_id || "");
  if (!eventId) {
    return NextResponse.json({ error: "Missing event_id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const shConfig = await getSherullahSettings(admin);

  if (action === "check_eligibility" || action === "register_phase1") {
    const itsNumber = String(body.its_number || "");
    const member = ctx.familyMembers.find((m) => m.its_number === itsNumber);
    if (!member && ctx.role === "member") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!member) {
      return NextResponse.json({ error: "Member not found in context" }, { status: 404 });
    }

    const familyInHof = ctx.familyMembers.filter((m) => m.hof_id === member.hof_id);
    const chairNeeded = Boolean(body.chair_needed);
    const daily = Boolean(body.daily);
    const weekendOnly = daily ? false : Boolean(body.weekend_only);
    const layaliFadhela = daily ? false : Boolean(body.layali_fadhela);
    const lailatUlQadr = daily ? true : Boolean(body.lailat_ul_qadr);

    const { eligible, reasons } = await evaluateJaaliEligibility({
      admin,
      member,
      familyInHof,
      chairNeeded,
      attendance: {
        daily,
        weekend_only: weekendOnly,
        layali_fadhela: layaliFadhela,
        lailat_ul_qadr: lailatUlQadr,
      },
    });

    if (action === "check_eligibility") {
      return NextResponse.json({ eligible });
    }

    if (!daily && !weekendOnly && !layaliFadhela && !lailatUlQadr) {
      return NextResponse.json(
        { error: "Please select at least one Attendance option." },
        { status: 400 }
      );
    }

    const jaaliRequested = eligible ? Boolean(body.jaali_requested) : false;

    // Fetch existing registration & booked Phase 2 Jaali signups to handle post-quota ineligibility
    const [{ data: prevReg }, { data: eventSlots }] = await Promise.all([
      admin
        .from("sherullah_member_registrations")
        .select("jaali_quota_days")
        .eq("event_id", eventId)
        .eq("its_number", itsNumber)
        .maybeSingle(),
      admin
        .from("event_days_slots")
        .select("id, event_date, start_time, sub_event_name, is_lailat_ul_qadr")
        .eq("event_id", eventId),
    ]);

    const allSlots = eventSlots || [];
    const nonLqSlotIds = new Set(
      allSlots.filter((s) => !s.is_lailat_ul_qadr).map((s) => s.id)
    );
    const slotById = new Map(allSlots.map((s) => [s.id, s]));

    const { data: existingSignups } = await admin
      .from("event_signups")
      .select("id, slot_id, seat_id")
      .eq("event_id", eventId)
      .eq("its_number", itsNumber)
      .eq("status", "confirmed");

    // If becoming ineligible (or turning off Jaali request), check lockout window & release Phase 2 Jaali seats
    if (!eligible || !jaaliRequested) {
      const bookedPhase2 = (existingSignups || []).filter(
        (su) => su.seat_id && nonLqSlotIds.has(su.slot_id)
      );
      if (ctx.role === "member") {
        for (const su of bookedPhase2) {
          const sl = slotById.get(su.slot_id);
          if (sl && isWithinEditLockout(sl, shConfig.editLockoutHours)) {
            return NextResponse.json(
              {
                error: `Cannot change Jaali eligibility within ${shConfig.editLockoutHours} hours of an assigned event day.`,
              },
              { status: 403 }
            );
          }
        }
      }
      if (bookedPhase2.length > 0) {
        await admin
          .from("event_signups")
          .update({ seat_id: null })
          .in(
            "id",
            bookedPhase2.map((b) => b.id)
          );
      }
      await admin
        .from("sherullah_jaali_waitlist")
        .update({ status: "cancelled" })
        .eq("event_id", eventId)
        .eq("its_number", itsNumber)
        .eq("status", "pending");
    }

    // 1. Update Member Profile chair field
    await admin
      .from("member_profiles")
      .update({ chair: chairNeeded, updated_at: new Date().toISOString() })
      .eq("its_number", itsNumber);

    // 2. Upsert Phase 1 Registration (reset quota to 0 if newly ineligible)
    const upsertPayload: Record<string, unknown> = {
      event_id: eventId,
      its_number: itsNumber,
      chair_needed: chairNeeded,
      daily,
      weekend_only: weekendOnly,
      layali_fadhela: layaliFadhela,
      lailat_ul_qadr: lailatUlQadr,
      jaali_eligible: eligible,
      jaali_ineligible_reasons: reasons,
      jaali_requested: jaaliRequested,
      updated_at: new Date().toISOString(),
    };
    if (!eligible || !jaaliRequested) {
      upsertPayload.jaali_quota_days = 0;
    } else if (!prevReg) {
      upsertPayload.jaali_quota_days = 0;
    }

    const { data: reg, error: regErr } = await admin
      .from("sherullah_member_registrations")
      .upsert(upsertPayload, { onConflict: "event_id,its_number" })
      .select()
      .single();

    if (regErr) {
      return NextResponse.json({ error: regErr.message }, { status: 400 });
    }

    // 2b. Auto-signup member for selected / rule-matched Event Days/Slots
    const allSlotIds = new Set(allSlots.map((s) => s.id));
    let targetSlotIds: string[] = [];

    if (daily) {
      targetSlotIds = allSlots.map((s) => s.id);
    } else if (Array.isArray(body.selected_slot_ids)) {
      targetSlotIds = Array.from(
        new Set(
          body.selected_slot_ids
            .map((id: unknown) => String(id))
            .filter((id: string) => allSlotIds.has(id))
        )
      );
    } else {
      targetSlotIds = allSlots
        .filter((s) => {
          if (weekendOnly && isWeekendDateStr(s.event_date)) return true;
          if (
            layaliFadhela &&
            /\bsherullah\s+(16|18|20)\b/i.test(s.sub_event_name || "")
          ) {
            return true;
          }
          if (lailatUlQadr && s.is_lailat_ul_qadr) return true;
          return false;
        })
        .map((s) => s.id);
    }

    const targetSet = new Set(targetSlotIds);
    const existingSlotIds = new Set((existingSignups || []).map((su) => su.slot_id));
    const toDeleteIds = (existingSignups || [])
      .filter((su) => !targetSet.has(su.slot_id) && !su.seat_id)
      .map((su) => su.id);

    if (toDeleteIds.length > 0) {
      await admin.from("event_signups").delete().in("id", toDeleteIds);
    }

    const toInsert = targetSlotIds
      .filter((slotId) => !existingSlotIds.has(slotId))
      .map((slotId) => ({
        event_id: eventId,
        slot_id: slotId,
        its_number: itsNumber,
        signed_up_by_auth_id: ctx.user.id,
        seat_id: null,
        signup_role: "attendee",
        raza_status: "not_required",
        status: "confirmed",
      }));

    if (toInsert.length > 0) {
      await admin.from("event_signups").insert(toInsert);
    }

    // 3. Send Phase 1 Confirmation Email
    const [{ data: ev }, { data: contacts }] = await Promise.all([
      admin.from("events").select("title").eq("id", eventId).single(),
      admin
        .from("member_contacts")
        .select("contact_type, contact_value, is_default")
        .eq("its_number", itsNumber)
        .eq("contact_type", "email"),
    ]);

    const email =
      contacts?.find((c) => c.is_default)?.contact_value ||
      contacts?.[0]?.contact_value;

    if (email && ev) {
      const attendanceParts = [];
      if (daily) attendanceParts.push("Daily");
      else {
        if (weekendOnly) attendanceParts.push("Weekend Only");
        if (layaliFadhela) attendanceParts.push("Layali Fadhela");
        if (lailatUlQadr) attendanceParts.push("Lailat-ul Qadr");
      }
      const tmpl = await resolveEmailTemplate(
        eventId,
        "sherullah_phase1_confirmation"
      );
      const vars = {
        event_title: ev.title,
        member_name: `${member.first_name} ${member.last_name}`,
        its_number: itsNumber,
        chair_needed: chairNeeded ? "Yes" : "No",
        attendance_summary: attendanceParts.join(", "),
        jaali_requested: jaaliRequested ? "Yes" : "No",
      };
      await sendTransactionalEmail({
        toEmail: email,
        toName: `${member.first_name} ${member.last_name}`,
        subject: renderTemplateString(tmpl.subject_template, vars),
        htmlContent: templateTextToHtml(
          renderTemplateString(tmpl.body_template, vars)
        ),
        eventId,
        eventType: "sherullah",
        createdBy: ctx.user.email || undefined,
      });
    }

    return NextResponse.json({
      registration: { ...reg, jaali_ineligible_reasons: undefined },
    });
  }

  if (action === "allocate_phase2_jaali") {
    const itsNumber = String(body.its_number || "");
    const slotId = String(body.slot_id || "");
    const requestedSeatId = body.seat_id ? String(body.seat_id) : null;
    const member = ctx.familyMembers.find((m) => m.its_number === itsNumber);
    if (!member && ctx.role === "member") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const [{ data: reg }, { data: slot }, { data: allSlots }] = await Promise.all([
      admin
        .from("sherullah_member_registrations")
        .select("*")
        .eq("event_id", eventId)
        .eq("its_number", itsNumber)
        .maybeSingle(),
      admin
        .from("event_days_slots")
        .select("*")
        .eq("id", slotId)
        .single(),
      admin
        .from("event_days_slots")
        .select("id, is_lailat_ul_qadr")
        .eq("event_id", eventId),
    ]);

    if (!reg || reg.jaali_quota_days <= 0) {
      return NextResponse.json(
        { error: "No Jaali allocation quota available for this member." },
        { status: 403 }
      );
    }

    const slotVersionIds = await resolveSlotVersionIds(admin, slot);
    if (!slot || slot.is_lailat_ul_qadr || slotVersionIds.length === 0) {
      return NextResponse.json(
        { error: "Invalid slot or Seat Master not configured." },
        { status: 400 }
      );
    }

    if (
      ctx.role === "member" &&
      isWithinEditLockout(slot, shConfig.editLockoutHours)
    ) {
      return NextResponse.json(
        {
          error: `Seat changes are locked within ${shConfig.editLockoutHours} hours of the event.`,
        },
        { status: 403 }
      );
    }

    // Attempt atomic Postgres RPC first (burst-safe); fall back if RPC not yet migrated
    const { data: rpcRows, error: rpcErr } = await admin.rpc(
      "claim_jaali_seat_atomic",
      {
        p_event_id: eventId,
        p_slot_id: slotId,
        p_its_number: itsNumber,
        p_actor_id: ctx.user.id,
        p_seat_id: requestedSeatId,
        p_version_ids: slotVersionIds,
        p_reserved_per_day: shConfig.reservedJaaliPerDay,
      }
    );

    if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
      const r = rpcRows[0] as {
        ok: boolean;
        code: string;
        message: string;
        signup_id: string | null;
        assigned_seat_id: string | null;
      };
      if (!r.ok) {
        const status =
          r.code === "NO_QUOTA"
            ? 403
            : r.code === "QUOTA_REACHED"
            ? 400
            : 409;
        return NextResponse.json(
          { code: r.code, error: r.message },
          { status }
        );
      }
      const { data: seatRow } = await admin
        .from("seats")
        .select("seat_number")
        .eq("id", r.assigned_seat_id)
        .maybeSingle();
      const dual = formatDualDate(slot.event_date);
      return NextResponse.json({
        signup: { id: r.signup_id, seat_id: r.assigned_seat_id },
        seat_number: seatRow?.seat_number || "",
        date: `${dual.gregorian} (${dual.hijri})`,
      });
    }

    const nonLqIds = new Set(
      (allSlots || []).filter((s) => !s.is_lailat_ul_qadr).map((s) => s.id)
    );

    const { data: existingSignups } = await admin
      .from("event_signups")
      .select("id, slot_id, seat_id")
      .eq("event_id", eventId)
      .eq("its_number", itsNumber)
      .eq("status", "confirmed")
      .not("seat_id", "is", null);

    const phase2Booked = (existingSignups || []).filter((s) =>
      nonLqIds.has(s.slot_id)
    );

    if (phase2Booked.some((s) => s.slot_id === slotId)) {
      return NextResponse.json(
        { error: "Already allocated a Jaali seat for this date." },
        { status: 409 }
      );
    }

    if (phase2Booked.length >= reg.jaali_quota_days) {
      return NextResponse.json(
        {
          error: `Jaali quota reached (${reg.jaali_quota_days} day(s)). Release an earlier date first to change.`,
        },
        { status: 400 }
      );
    }

    const { data: zones } = await admin
      .from("seat_zones")
      .select("seats(id, seat_type, seat_number)")
      .in("version_id", slotVersionIds);

    const jaaliSeats: Array<{ id: string; seat_number: string }> = [];
    for (const z of zones || []) {
      for (const s of (z.seats || []) as Array<{
        id: string;
        seat_type: string;
        seat_number: string;
      }>) {
        if (s.seat_type === "jaali") jaaliSeats.push(s);
      }
    }

    const { data: slotSignups } = await admin
      .from("event_signups")
      .select("seat_id")
      .eq("slot_id", slotId)
      .eq("status", "confirmed")
      .not("seat_id", "is", null);

    const occupied = new Set((slotSignups || []).map((s) => s.seat_id));
    const freeSeats = jaaliSeats.filter((s) => !occupied.has(s.id));

    if (freeSeats.length <= shConfig.reservedJaaliPerDay) {
      return NextResponse.json(
        { error: "No Seats available for this date" },
        { status: 409 }
      );
    }

    const chosenSeat = requestedSeatId
      ? freeSeats.find((s) => s.id === requestedSeatId)
      : freeSeats[0];

    if (!chosenSeat) {
      return NextResponse.json(
        {
          code: "SEAT_TAKEN",
          error: "This seat was just taken by another member. Please select another seat.",
        },
        { status: 409 }
      );
    }

    const { data: signup, error: insErr } = await upsertMemberSlotSeat(admin, {
      eventId,
      slotId,
      itsNumber,
      seatId: chosenSeat.id,
      actorId: ctx.user.id,
    });

    if (insErr) {
      const isSeatConflict = insErr.code === "23505";
      return NextResponse.json(
        {
          code: isSeatConflict ? "SEAT_TAKEN" : "ALLOCATE_FAILED",
          error: isSeatConflict
            ? "This seat was just taken by another member. Please select another seat."
            : "No Seats available for this date",
        },
        { status: 409 }
      );
    }

    const dual = formatDualDate(slot.event_date);
    return NextResponse.json({
      signup,
      seat_number: chosenSeat.seat_number,
      date: `${dual.gregorian} (${dual.hijri})`,
    });
  }

  if (action === "release_phase2_jaali") {
    const itsNumber = String(body.its_number || "");
    const slotId = String(body.slot_id || "");
    const member = ctx.familyMembers.find((m) => m.its_number === itsNumber);
    if (!member && ctx.role === "member") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data: slot } = await admin
      .from("event_days_slots")
      .select("id, event_date, start_time")
      .eq("id", slotId)
      .single();

    if (
      ctx.role === "member" &&
      slot &&
      isWithinEditLockout(slot, shConfig.editLockoutHours)
    ) {
      return NextResponse.json(
        {
          error: `Seat changes are locked within ${shConfig.editLockoutHours} hours of the event.`,
        },
        { status: 403 }
      );
    }

    const { error: relErr } = await admin
      .from("event_signups")
      .update({ seat_id: null })
      .eq("event_id", eventId)
      .eq("slot_id", slotId)
      .eq("its_number", itsNumber)
      .eq("status", "confirmed");

    if (relErr) {
      return NextResponse.json({ error: relErr.message }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  }

  if (action === "register_waitlist") {
    const itsNumber = String(body.its_number || "");
    const slotId = String(body.slot_id || "");
    const member = ctx.familyMembers.find((m) => m.its_number === itsNumber);
    if (!member && ctx.role === "member") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const [{ data: reg }, { data: slotSignups }, { data: allSlots }, { data: wlRows }] =
      await Promise.all([
        admin
          .from("sherullah_member_registrations")
          .select("*")
          .eq("event_id", eventId)
          .eq("its_number", itsNumber)
          .maybeSingle(),
        admin
          .from("event_signups")
          .select("id, slot_id, seat_id")
          .eq("event_id", eventId)
          .eq("its_number", itsNumber)
          .eq("status", "confirmed"),
        admin
          .from("event_days_slots")
          .select("id, is_lailat_ul_qadr")
          .eq("event_id", eventId),
        admin
          .from("sherullah_jaali_waitlist")
          .select("id, slot_id, status, priority_tier")
          .eq("event_id", eventId)
          .eq("its_number", itsNumber),
      ]);

    if (!reg || !reg.jaali_eligible || !reg.jaali_requested) {
      return NextResponse.json(
        { error: "Member is not eligible for Jaali waitlist." },
        { status: 403 }
      );
    }

    const isAttendingSlot =
      reg.daily || (slotSignups || []).some((su) => su.slot_id === slotId);
    if (!isAttendingSlot) {
      return NextResponse.json(
        { error: "Member must be signed up to attend this Event Day." },
        { status: 400 }
      );
    }

    if ((slotSignups || []).some((su) => su.slot_id === slotId && su.seat_id)) {
      return NextResponse.json(
        { error: "Member already has an assigned seat for this day." },
        { status: 409 }
      );
    }

    const nonLqIds = new Set(
      (allSlots || []).filter((s) => !s.is_lailat_ul_qadr).map((s) => s.id)
    );
    const usedQuotaCount = (slotSignups || []).filter(
      (su) => su.seat_id && nonLqIds.has(su.slot_id)
    ).length;

    let priorityTier = 3;
    if (reg.jaali_quota_days === 0) {
      priorityTier = 1;
    } else if (usedQuotaCount < reg.jaali_quota_days) {
      priorityTier = 2;
    } else {
      priorityTier = 3;
      const maxBonus =
        shConfig.waitlistBonusCapPct > 0
          ? Math.ceil(
              reg.jaali_quota_days * (shConfig.waitlistBonusCapPct / 100)
            )
          : 0;
      const bonusAssigned = (wlRows || []).filter(
        (w) => w.status === "assigned" && w.priority_tier === 3
      ).length;
      if (bonusAssigned >= maxBonus) {
        return NextResponse.json(
          {
            error: `You have reached your waitlist limit (${bonusAssigned} of ${maxBonus} bonus days used).`,
          },
          { status: 400 }
        );
      }
    }

    const { data: entry, error: wlErr } = await admin
      .from("sherullah_jaali_waitlist")
      .upsert(
        {
          event_id: eventId,
          slot_id: slotId,
          its_number: itsNumber,
          priority_tier: priorityTier,
          status: "pending",
          assigned_seat_id: null,
          registered_at: new Date().toISOString(),
        },
        { onConflict: "slot_id,its_number" }
      )
      .select()
      .single();

    if (wlErr) {
      return NextResponse.json({ error: wlErr.message }, { status: 400 });
    }

    return NextResponse.json({ waitlistEntry: entry });
  }

  // Admin + Super Admin: No-Show Hadiya Reassignment
  if (action === "reassign_noshow_hadiya") {
    if (ctx.role !== "admin" && ctx.role !== "super_admin") {
      return NextResponse.json(
        { error: "Admin or Super Admin access required." },
        { status: 403 }
      );
    }

    const slotId = String(body.slot_id || "");
    const noshowSignupId = String(body.noshow_signup_id || "");
    const waitlistId = String(body.waitlist_id || "");

    const [{ data: noshowSu }, { data: wlEntry }, { data: slot }, { data: ev }] =
      await Promise.all([
        admin
          .from("event_signups")
          .select("id, its_number, seat_id, seat:seats(id, seat_number)")
          .eq("id", noshowSignupId)
          .eq("slot_id", slotId)
          .single(),
        admin
          .from("sherullah_jaali_waitlist")
          .select("id, its_number, status")
          .eq("id", waitlistId)
          .eq("slot_id", slotId)
          .eq("status", "pending")
          .single(),
        admin
          .from("event_days_slots")
          .select("id, sub_event_name, event_date, time_slot_label")
          .eq("id", slotId)
          .single(),
        admin.from("events").select("title").eq("id", eventId).single(),
      ]);

    if (!noshowSu || !noshowSu.seat_id) {
      return NextResponse.json(
        { error: "No-show signup or assigned seat not found." },
        { status: 404 }
      );
    }
    if (!wlEntry) {
      return NextResponse.json(
        { error: "Pending waitlist member not found." },
        { status: 404 }
      );
    }

    const seatId = noshowSu.seat_id as string;
    const seatNumber =
      (noshowSu as unknown as { seat?: { seat_number?: string } }).seat
        ?.seat_number || "Jaali";

    // 1. Clear seat from no-show member
    await admin
      .from("event_signups")
      .update({ seat_id: null, no_show_hadiya: true })
      .eq("id", noshowSu.id);

    // 2. Assign seat to waitlisted member
    await upsertMemberSlotSeat(admin, {
      eventId,
      slotId,
      itsNumber: wlEntry.its_number,
      seatId,
      actorId: ctx.user.id,
    });

    // 3. Mark waitlist entry assigned
    await admin
      .from("sherullah_jaali_waitlist")
      .update({
        status: "assigned",
        assigned_seat_id: seatId,
        notified_at: new Date().toISOString(),
      })
      .eq("id", wlEntry.id);

    // 4. Send both emails
    if (ev && slot) {
      await Promise.all([
        sendSlotNotificationEmail(admin, {
          eventId,
          eventTitle: ev.title,
          triggerType: "sherullah_waitlist_seat_assigned",
          itsNumber: wlEntry.its_number,
          subEventName: slot.sub_event_name || "",
          eventDate: slot.event_date,
          eventTime: slot.time_slot_label,
          seatNumber,
          createdBy: ctx.user.email || undefined,
        }),
        sendSlotNotificationEmail(admin, {
          eventId,
          eventTitle: ev.title,
          triggerType: "sherullah_noshow_hadiya_thanks",
          itsNumber: noshowSu.its_number,
          subEventName: slot.sub_event_name || "",
          eventDate: slot.event_date,
          eventTime: slot.time_slot_label,
          seatNumber,
          createdBy: ctx.user.email || undefined,
        }),
      ]);
    }

    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "jaali_noshow_hadiya",
      targetType: "event_signups",
      targetId: seatId,
      eventId,
      details: {
        slotId,
        seatNumber,
        assignedTo: wlEntry.its_number,
        hadiyaFrom: noshowSu.its_number,
      },
    });

    return NextResponse.json({
      success: true,
      seat_number: seatNumber,
      assigned_to: wlEntry.its_number,
      hadiya_from: noshowSu.its_number,
    });
  }

  // Super Admin actions: calculate_quotas, send_phase1_reminder, manual_assign_jaali, release_waitlist_for_day
  if (ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Super Admin access required." },
      { status: 403 }
    );
  }

  if (action === "manual_assign_jaali") {
    const slotId = String(body.slot_id || "");
    const itsNumber = String(body.its_number || "").trim();
    const requestedSeatId = body.seat_id ? String(body.seat_id) : null;
    const [{ data: slot }, { data: ev }] = await Promise.all([
      admin.from("event_days_slots").select("*").eq("id", slotId).single(),
      admin.from("events").select("title").eq("id", eventId).single(),
    ]);
    const slotVersionIds = await resolveSlotVersionIds(admin, slot);
    if (!slot || slotVersionIds.length === 0) {
      return NextResponse.json({ error: "Invalid slot." }, { status: 400 });
    }
    const { data: zones } = await admin
      .from("seat_zones")
      .select("seats(id, seat_type, seat_number)")
      .in("version_id", slotVersionIds);

    const jaaliSeats: Array<{ id: string; seat_number: string }> = [];
    for (const z of zones || []) {
      for (const s of (z.seats || []) as Array<{
        id: string;
        seat_type: string;
        seat_number: string;
      }>) {
        if (s.seat_type === "jaali") jaaliSeats.push(s);
      }
    }
    const { data: slotSignups } = await admin
      .from("event_signups")
      .select("seat_id")
      .eq("slot_id", slotId)
      .eq("status", "confirmed")
      .not("seat_id", "is", null);

    const occupied = new Set((slotSignups || []).map((s) => s.seat_id));
    const freeSeat = requestedSeatId
      ? jaaliSeats.find((s) => s.id === requestedSeatId && !occupied.has(s.id))
      : jaaliSeats.find((s) => !occupied.has(s.id));
    if (!freeSeat) {
      return NextResponse.json(
        {
          error: requestedSeatId
            ? "Selected seat is not available."
            : "No Jaali seats remaining for this day.",
        },
        { status: 409 }
      );
    }
    await upsertMemberSlotSeat(admin, {
      eventId,
      slotId,
      itsNumber,
      seatId: freeSeat.id,
      actorId: ctx.user.id,
    });
    if (ev) {
      await sendSlotNotificationEmail(admin, {
        eventId,
        eventTitle: ev.title,
        triggerType: "sherullah_waitlist_seat_assigned",
        itsNumber,
        subEventName: slot.sub_event_name || "",
        eventDate: slot.event_date,
        eventTime: slot.time_slot_label,
        seatNumber: freeSeat.seat_number,
        createdBy: ctx.user.email || undefined,
      });
    }
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "jaali_manual_assign",
      targetType: "event_signups",
      targetId: itsNumber,
      eventId,
      details: { slotId, seatId: freeSeat.id, seatNumber: freeSeat.seat_number },
    });

    return NextResponse.json({
      success: true,
      seat_number: freeSeat.seat_number,
    });
  }

  if (action === "release_waitlist_for_day") {
    const slotId = String(body.slot_id || "");
    const includeReserved = body.include_reserved !== false;
    const [{ data: slot }, { data: ev }, { data: pendingWl }, { data: allWl }, { data: regs }, { data: slotSignups }] =
      await Promise.all([
        admin.from("event_days_slots").select("*").eq("id", slotId).single(),
        admin.from("events").select("title").eq("id", eventId).single(),
        admin
          .from("sherullah_jaali_waitlist")
          .select("*")
          .eq("slot_id", slotId)
          .eq("status", "pending"),
        admin
          .from("sherullah_jaali_waitlist")
          .select("its_number, status, priority_tier")
          .eq("event_id", eventId)
          .eq("status", "assigned")
          .eq("priority_tier", 3),
        admin
          .from("sherullah_member_registrations")
          .select("its_number, daily")
          .eq("event_id", eventId),
        admin
          .from("event_signups")
          .select("its_number, seat_id")
          .eq("slot_id", slotId)
          .eq("status", "confirmed"),
      ]);

    const slotVersionIds = await resolveSlotVersionIds(admin, slot);
    if (!slot || slotVersionIds.length === 0) {
      return NextResponse.json({ error: "Invalid slot." }, { status: 400 });
    }

    const { data: zones } = await admin
      .from("seat_zones")
      .select("seats(id, seat_type, seat_number)")
      .in("version_id", slotVersionIds);

    const jaaliSeats: Array<{ id: string; seat_number: string }> = [];
    for (const z of zones || []) {
      for (const s of (z.seats || []) as Array<{
        id: string;
        seat_type: string;
        seat_number: string;
      }>) {
        if (s.seat_type === "jaali") jaaliSeats.push(s);
      }
    }

    const occupied = new Set(
      (slotSignups || [])
        .filter((s) => s.seat_id)
        .map((s) => s.seat_id as string)
    );
    const openSeats = jaaliSeats.filter((s) => !occupied.has(s.id));
    const maxToRelease = includeReserved
      ? openSeats.length
      : Math.max(0, openSeats.length - shConfig.reservedJaaliPerDay);

    const dailySet = new Set(
      (regs || []).filter((r) => r.daily).map((r) => r.its_number)
    );
    const attendingSlotSet = new Set(
      (slotSignups || []).map((s) => s.its_number)
    );
    const alreadySeatedSet = new Set(
      (slotSignups || []).filter((s) => s.seat_id).map((s) => s.its_number)
    );
    const bonusCountMap = new Map<string, number>();
    for (const w of allWl || []) {
      bonusCountMap.set(
        w.its_number,
        (bonusCountMap.get(w.its_number) || 0) + 1
      );
    }

    const eligibleCandidates = (pendingWl || [])
      .filter(
        (w) =>
          !alreadySeatedSet.has(w.its_number) &&
          (dailySet.has(w.its_number) || attendingSlotSet.has(w.its_number))
      )
      .sort((a, b) => {
        if (a.priority_tier !== b.priority_tier) {
          return a.priority_tier - b.priority_tier;
        }
        if (a.priority_tier === 3) {
          const ba = bonusCountMap.get(a.its_number) || 0;
          const bb = bonusCountMap.get(b.its_number) || 0;
          if (ba !== bb) return ba - bb;
        }
        return (
          new Date(a.registered_at).getTime() -
          new Date(b.registered_at).getTime()
        );
      });

    let assignedCount = 0;
    for (let i = 0; i < Math.min(maxToRelease, eligibleCandidates.length); i++) {
      const cand = eligibleCandidates[i];
      const seat = openSeats[i];
      await upsertMemberSlotSeat(admin, {
        eventId,
        slotId,
        itsNumber: cand.its_number,
        seatId: seat.id,
        actorId: ctx.user.id,
      });
      await admin
        .from("sherullah_jaali_waitlist")
        .update({
          status: "assigned",
          assigned_seat_id: seat.id,
          notified_at: new Date().toISOString(),
        })
        .eq("id", cand.id);
      if (ev) {
        await sendSlotNotificationEmail(admin, {
          eventId,
          eventTitle: ev.title,
          triggerType: "sherullah_waitlist_seat_assigned",
          itsNumber: cand.its_number,
          subEventName: slot.sub_event_name || "",
          eventDate: slot.event_date,
          eventTime: slot.time_slot_label,
          seatNumber: seat.seat_number,
          createdBy: ctx.user.email || undefined,
        });
      }
      assignedCount += 1;
    }

    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "jaali_release_waitlist",
      targetType: "event_days_slots",
      targetId: slotId,
      eventId,
      details: { assignedCount, includeReserved },
    });

    return NextResponse.json({ success: true, assignedCount });
  }

  if (action === "calculate_quotas") {
    const summary = await computeSherullahQuota(admin, eventId);
    const { data: regs } = await admin
      .from("sherullah_member_registrations")
      .select("id, its_number, daily, weekend_only, jaali_eligible, jaali_requested")
      .eq("event_id", eventId);

    const { data: ev } = await admin
      .from("events")
      .select("title, phase2_start_at")
      .eq("id", eventId)
      .single();

    let updatedCount = 0;
    const notifiedEmails: string[] = [];

    for (const r of regs || []) {
      let quota = 0;
      if (r.jaali_eligible && r.jaali_requested) {
        quota = summary.memberQuotas[r.its_number]?.quota ?? 0;
      }
      await admin
        .from("sherullah_member_registrations")
        .update({ jaali_quota_days: quota, updated_at: new Date().toISOString() })
        .eq("id", r.id);
      updatedCount += 1;

      if (quota > 0 && body.notify_members && ev) {
        const [{ data: mp }, { data: contacts }] = await Promise.all([
          admin
            .from("member_profiles")
            .select("first_name, last_name")
            .eq("its_number", r.its_number)
            .single(),
          admin
            .from("member_contacts")
            .select("contact_value, is_default")
            .eq("its_number", r.its_number)
            .eq("contact_type", "email"),
        ]);
        const email =
          contacts?.find((c) => c.is_default)?.contact_value ||
          contacts?.[0]?.contact_value;
        if (email) {
          const memberName = mp ? `${mp.first_name} ${mp.last_name}` : r.its_number;
          const tmpl = await resolveEmailTemplate(eventId, "sherullah_phase2_open");
          const vars = {
            event_title: ev.title,
            member_name: memberName,
            its_number: r.its_number,
            jaali_quota_days: String(quota),
            phase2_start_pst: formatUtcToPst(ev.phase2_start_at),
          };
          await sendTransactionalEmail({
            toEmail: email,
            toName: memberName,
            subject: renderTemplateString(tmpl.subject_template, vars),
            htmlContent: templateTextToHtml(
              renderTemplateString(tmpl.body_template, vars)
            ),
            eventId,
            eventType: "sherullah",
            createdBy: ctx.user.email || undefined,
          });
          notifiedEmails.push(email);
        }
      }
    }

    const calculatedAt = new Date().toISOString();
    await admin
      .from("events")
      .update({ quotas_calculated_at: calculatedAt })
      .eq("id", eventId);

    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "calculate_jaali_quotas",
      targetType: "event",
      targetId: eventId,
      eventId,
      details: {
        updatedCount,
        notifiedCount: notifiedEmails.length,
        fairShareRate: summary.fairShareRate,
      },
    });

    return NextResponse.json({
      summary,
      updatedCount,
      notifiedCount: notifiedEmails.length,
      quotasCalculatedAt: calculatedAt,
      message: `Calculated individual quotas for ${summary.eligibleRequestingMembers} eligible members (${(summary.fairShareRate * 100).toFixed(1)}% fair-share rate across ${summary.weightedDemand} signed-up non-LQ member-days; ${summary.allocatedSeatDays} seat-days allocated, ${summary.bufferSeatDays} buffer).`,
    });
  }

  if (action === "reset_jaali_quotas") {
    const { data: nonLqSlots } = await admin
      .from("event_days_slots")
      .select("id")
      .eq("event_id", eventId)
      .eq("is_lailat_ul_qadr", false);

    const nonLqSlotIds = (nonLqSlots || []).map((s) => s.id);

    const [{ data: resetRegs }] = await Promise.all([
      admin
        .from("sherullah_member_registrations")
        .update({ jaali_quota_days: 0, updated_at: new Date().toISOString() })
        .eq("event_id", eventId)
        .select("id"),
      nonLqSlotIds.length > 0
        ? admin
            .from("event_signups")
            .update({ seat_id: null, no_show_hadiya: false })
            .eq("event_id", eventId)
            .in("slot_id", nonLqSlotIds)
        : Promise.resolve(),
      admin
        .from("sherullah_jaali_waitlist")
        .delete()
        .eq("event_id", eventId),
      admin
        .from("events")
        .update({ sherullah_phase: "phase_1", quotas_calculated_at: null })
        .eq("id", eventId),
    ]);

    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "reset_jaali_quotas",
      targetType: "event",
      targetId: eventId,
      eventId,
      details: { resetCount: (resetRegs || []).length },
    });

    return NextResponse.json({
      success: true,
      resetCount: (resetRegs || []).length,
    });
  }

  if (action === "send_phase1_reminder") {
    const { data: ev } = await admin
      .from("events")
      .select("id, title, registration_end_at")
      .eq("id", eventId)
      .single();

    if (!ev) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    const [{ data: members }, { data: regs }, { data: contacts }] =
      await Promise.all([
        admin.from("member_profiles").select("its_number, yob"),
        admin
          .from("sherullah_member_registrations")
          .select("its_number")
          .eq("event_id", eventId),
        admin
          .from("member_contacts")
          .select("its_number, contact_value, is_default")
          .eq("contact_type", "email"),
      ]);

    const registeredSet = new Set((regs || []).map((r) => r.its_number));
    const unregisteredAdults = (members || [])
      .filter((m) => calculateAgeFromYob(m.yob) >= 7 && !registeredSet.has(m.its_number))
      .map((m) => m.its_number);

    const emailByIts = new Map<string, string>();
    for (const c of contacts || []) {
      if (!emailByIts.has(c.its_number) || c.is_default) {
        emailByIts.set(c.its_number, c.contact_value);
      }
    }

    const bccEmails = Array.from(
      new Set(
        unregisteredAdults
          .map((its) => emailByIts.get(its))
          .filter((e): e is string => Boolean(e))
      )
    );

    const tmpl = await resolveEmailTemplate(eventId, "sherullah_phase1_reminder");
    const vars = {
      event_title: ev.title,
      registration_end_pst: formatUtcToPst(ev.registration_end_at),
    };
    const subject = renderTemplateString(tmpl.subject_template, vars);
    const htmlContent = templateTextToHtml(
      renderTemplateString(tmpl.body_template, vars)
    );

    for (let i = 0; i < bccEmails.length; i += 50) {
      await sendTransactionalEmail({
        bcc: bccEmails.slice(i, i + 50).map((email) => ({ email })),
        subject,
        htmlContent,
        eventId,
        eventType: "sherullah",
        createdBy: ctx.user.email || undefined,
      });
    }

    await admin
      .from("events")
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq("id", eventId);

    return NextResponse.json({
      success: true,
      remindedCount: bccEmails.length,
    });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
