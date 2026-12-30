import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { formatDualDate } from "@/lib/hijri";
import { sendTransactionalEmail } from "@/lib/email";
import {
  renderTemplateString,
  resolveEmailTemplate,
  templateTextToHtml,
} from "@/lib/email-templates";
import type { EmailTriggerType } from "@/types/database";

function formatUtcToPstLabel(iso: string | null): string {
  if (!iso) return "Immediately upon activation";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Immediately upon activation";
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

async function syncEventTemplateOverrides(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string,
  overrides: Record<string, string> | undefined
) {
  if (!overrides || typeof overrides !== "object") return;
  for (const [trigger, templateId] of Object.entries(overrides)) {
    if (!templateId) {
      await admin
        .from("event_email_templates")
        .delete()
        .eq("event_id", eventId)
        .eq("trigger_type", trigger);
    } else {
      await admin.from("event_email_templates").upsert(
        {
          event_id: eventId,
          trigger_type: trigger,
          template_id: templateId,
        },
        { onConflict: "event_id,trigger_type" }
      );
    }
  }
}

export async function GET(request: NextRequest) {
  const admin = createAdminClient();
  const includeInactive =
    request.nextUrl.searchParams.get("all") === "true";
  const includeUpcoming =
    request.nextUrl.searchParams.get("includeUpcoming") === "true";

  // Auto-activate events whose Registration Start Date & Time has arrived
  await admin
    .from("events")
    .update({ is_active: true, updated_at: new Date().toISOString() })
    .eq("is_active", false)
    .not("registration_start_at", "is", null)
    .lte("registration_start_at", new Date().toISOString());

  const query = admin
    .from("events")
    .select("*, slots:event_days_slots(*)")
    .order("created_at", { ascending: false });

  if (!includeInactive && !includeUpcoming) {
    query.eq("is_active", true);
  } else if (includeUpcoming && !includeInactive) {
    query.or("is_active.eq.true,registration_start_at.not.is.null");
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const [{ data: overridesData }, { data: slotRulesData }, { data: slotRuleSetsData }] =
    await Promise.all([
      admin
        .from("event_email_templates")
        .select("event_id, trigger_type, template_id"),
      admin.from("event_slot_seating_rules").select("slot_id, rule_id"),
      admin.from("event_slot_rule_sets").select("slot_id, rule_set_id"),
    ]);

  const overrideMap = new Map<string, Partial<Record<EmailTriggerType, string>>>();
  for (const row of overridesData || []) {
    const cur = overrideMap.get(row.event_id) || {};
    cur[row.trigger_type as EmailTriggerType] = row.template_id;
    overrideMap.set(row.event_id, cur);
  }

  const slotRulesMap = new Map<string, string[]>();
  for (const r of slotRulesData || []) {
    if (!slotRulesMap.has(r.slot_id)) slotRulesMap.set(r.slot_id, []);
    slotRulesMap.get(r.slot_id)!.push(r.rule_id);
  }

  const slotRuleSetsMap = new Map<string, string[]>();
  for (const rs of slotRuleSetsData || []) {
    if (!slotRuleSetsMap.has(rs.slot_id)) slotRuleSetsMap.set(rs.slot_id, []);
    slotRuleSetsMap.get(rs.slot_id)!.push(rs.rule_set_id);
  }

  const enriched = (data || []).map((ev) => ({
    ...ev,
    template_overrides: overrideMap.get(ev.id) || {},
    slots: (ev.slots || [])
      .sort((a: { event_date: string }, b: { event_date: string }) =>
        a.event_date.localeCompare(b.event_date)
      )
      .map((s: { id: string; event_date: string }) => ({
        ...s,
        assigned_rule_ids: slotRulesMap.get(s.id) || [],
        assigned_rule_set_ids: slotRuleSetsMap.get(s.id) || [],
        dual_date: formatDualDate(s.event_date),
      })),
  }));

  return NextResponse.json({ events: enriched });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can create events." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const admin = createAdminClient();

  const { data: event, error } = await admin
    .from("events")
    .insert({
      title: body.title,
      description: body.description || null,
      event_type: ["standard", "sherullah", "jaman_serving", "masjid_cleaning"].includes(
        String(body.event_type)
      )
        ? String(body.event_type)
        : "standard",
      allow_multi_day: Boolean(body.allow_multi_day),
      allow_other_location: Boolean(body.allow_other_location),
      default_location: body.default_location || null,
      requires_raza: Boolean(body.requires_raza),
      jotform_id: body.jotform_id || null,
      is_slot_exclusive: Boolean(body.is_slot_exclusive),
      is_active: Boolean(body.is_active),
      registration_start_at: body.registration_start_at || null,
      registration_end_at: body.registration_end_at || null,
      phase2_start_at: body.phase2_start_at || null,
      phase3_start_at: body.phase3_start_at || null,
      sherullah_phase: ["phase_1", "phase_2", "phase_3"].includes(
        body.sherullah_phase
      )
        ? body.sherullah_phase
        : "phase_1",
      max_co_hosts: Math.max(0, Number(body.max_co_hosts) || 0),
      created_by: ctx.familyMembers[0]?.its_number || null,
    })
    .select()
    .single();

  if (error || !event) {
    return NextResponse.json(
      { error: error?.message || "Failed to create event" },
      { status: 400 }
    );
  }

  if (Array.isArray(body.slots) && body.slots.length > 0) {
    const slotsPayload = body.slots.map((s: Record<string, unknown>) => ({
      event_id: event.id,
      sub_event_name: s.sub_event_name || null,
      event_date: s.event_date,
      time_slot_label: s.time_slot_label || "Morning",
      start_time: s.start_time || null,
      end_time: s.end_time || null,
      capacity: s.capacity ? Number(s.capacity) : null,
      attendee_signup_needed: s.attendee_signup_needed !== false,
      seat_master_enabled:
        s.attendee_signup_needed !== false && Boolean(s.seat_master_enabled),
      seat_master_version_id:
        s.attendee_signup_needed !== false &&
        s.seat_master_enabled &&
        s.seat_master_version_id
          ? String(s.seat_master_version_id)
          : null,
      seat_master_collection_id:
        s.attendee_signup_needed !== false &&
        s.seat_master_enabled &&
        s.seat_master_collection_id
          ? String(s.seat_master_collection_id)
          : null,
      is_lailat_ul_qadr: Boolean(s.is_lailat_ul_qadr),
    }));
    const { data: insertedSlots } = await admin
      .from("event_days_slots")
      .insert(slotsPayload)
      .select("id");

    if (Array.isArray(insertedSlots)) {
      const ruleLinks: Array<{ slot_id: string; rule_id: string }> = [];
      const ruleSetLinks: Array<{ slot_id: string; rule_set_id: string }> = [];
      insertedSlots.forEach((createdSlot, idx) => {
        const rawSlot = body.slots[idx] as {
          assigned_rule_ids?: string[];
          assigned_rule_set_ids?: string[];
        };
        if (Array.isArray(rawSlot?.assigned_rule_ids)) {
          for (const ruleId of rawSlot.assigned_rule_ids) {
            if (ruleId) ruleLinks.push({ slot_id: createdSlot.id, rule_id: ruleId });
          }
        }
        if (Array.isArray(rawSlot?.assigned_rule_set_ids)) {
          for (const rsId of rawSlot.assigned_rule_set_ids) {
            if (rsId) ruleSetLinks.push({ slot_id: createdSlot.id, rule_set_id: rsId });
          }
        }
      });
      if (ruleLinks.length > 0) {
        await admin.from("event_slot_seating_rules").insert(ruleLinks);
      }
      if (ruleSetLinks.length > 0) {
        await admin.from("event_slot_rule_sets").insert(ruleSetLinks);
      }
    }
  }

  await syncEventTemplateOverrides(admin, event.id, body.template_overrides);

  // Send Event Created Announcement BCC email to members with age > configured threshold
  try {
    const { data: ageSetting } = await admin
      .from("app_settings")
      .select("setting_value")
      .eq("setting_key", "event_announcement_min_age")
      .maybeSingle();

    const minAge =
      ageSetting && Number.isFinite(Number(ageSetting.setting_value))
        ? Number(ageSetting.setting_value)
        : 18;

    const currentYear = new Date().getFullYear();
    const { data: members } = await admin
      .from("member_profiles")
      .select("its_number, yob");

    const eligibleIts = (members || [])
      .filter((m) => currentYear - Number(m.yob || 0) > minAge)
      .map((m) => m.its_number);

    if (eligibleIts.length > 0) {
      const { data: emailRows } = await admin
        .from("member_contacts")
        .select("its_number, contact_value, is_default")
        .eq("contact_type", "email")
        .in("its_number", eligibleIts);

      const perItsEmail = new Map<string, string>();
      for (const row of emailRows || []) {
        if (!perItsEmail.has(row.its_number) || row.is_default) {
          perItsEmail.set(row.its_number, row.contact_value);
        }
      }

      const uniqueEmails = Array.from(
        new Set(Array.from(perItsEmail.values()).filter(Boolean))
      );

      if (uniqueEmails.length > 0) {
        const slotsList = Array.isArray(body.slots)
          ? (body.slots as Array<{
              sub_event_name?: string;
              event_date: string;
              time_slot_label: string;
            }>)
          : [];
        const slotsSummary =
          slotsList
            .filter((s) => s.event_date)
            .map((s) => {
              const dual = formatDualDate(s.event_date);
              return `- ${s.sub_event_name ? `${s.sub_event_name} — ` : ""}${
                s.time_slot_label
              } on ${dual.gregorian} (${dual.hijri})`;
            })
            .join("\n") || "See portal for schedule";

        const tmpl = await resolveEmailTemplate(
          event.id,
          "event_created_announcement"
        );
        const vars = {
          event_title: event.title,
          event_type: event.event_type,
          location: event.default_location || "Community Masjid / Center",
          registration_start_pst: formatUtcToPstLabel(
            event.registration_start_at
          ),
          slots_summary: slotsSummary,
        };
        const subject = renderTemplateString(tmpl.subject_template, vars);
        const htmlContent = templateTextToHtml(
          renderTemplateString(tmpl.body_template, vars)
        );

        const BATCH_SIZE = 50;
        for (let i = 0; i < uniqueEmails.length; i += BATCH_SIZE) {
          const batch = uniqueEmails
            .slice(i, i + BATCH_SIZE)
            .map((email) => ({ email }));
          await sendTransactionalEmail({
            bcc: batch,
            subject,
            htmlContent,
          });
        }
      }
    }
  } catch (mailErr) {
    console.warn("Event created announcement email error:", mailErr);
  }

  return NextResponse.json({ event });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can modify events." },
      { status: 403 }
    );
  }

  const body = await request.json();
  if (!body.id) {
    return NextResponse.json({ error: "Missing event id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const updateFields: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  const mutableKeys = [
    "title",
    "description",
    "event_type",
    "allow_multi_day",
    "allow_other_location",
    "default_location",
    "requires_raza",
    "jotform_id",
    "is_slot_exclusive",
    "is_active",
    "registration_start_at",
    "registration_end_at",
    "phase2_start_at",
    "phase3_start_at",
    "sherullah_phase",
    "max_co_hosts",
  ];
  for (const key of mutableKeys) {
    if (body[key] !== undefined) {
      updateFields[key] =
        key === "max_co_hosts"
          ? Math.max(0, Number(body[key]) || 0)
          : body[key];
    }
  }

  const { error } = await admin
    .from("events")
    .update(updateFields)
    .eq("id", body.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await syncEventTemplateOverrides(admin, body.id, body.template_overrides);

  // Sync slots if provided during Change Event
  if (Array.isArray(body.slots)) {
    const keepIds = body.slots
      .map((s: { id?: string }) => s.id)
      .filter((id: unknown): id is string => typeof id === "string" && id.length > 0);

    if (keepIds.length > 0) {
      await admin
        .from("event_days_slots")
        .delete()
        .eq("event_id", body.id)
        .not("id", "in", `(${keepIds.join(",")})`);
    } else {
      await admin.from("event_days_slots").delete().eq("event_id", body.id);
    }

    for (const s of body.slots as Array<{
      id?: string;
      sub_event_name?: string;
      event_date: string;
      time_slot_label: string;
      start_time?: string | null;
      attendee_signup_needed?: boolean;
      seat_master_enabled?: boolean;
      seat_master_version_id?: string | null;
      seat_master_collection_id?: string | null;
      is_lailat_ul_qadr?: boolean;
      assigned_rule_ids?: string[];
      assigned_rule_set_ids?: string[];
    }>) {
      if (!s.event_date) continue;
      const attendeeNeeded = s.attendee_signup_needed !== false;
      const seatMasterEnabled = attendeeNeeded && Boolean(s.seat_master_enabled);
      const seatMasterVersionId =
        seatMasterEnabled && s.seat_master_version_id
          ? String(s.seat_master_version_id)
          : null;
      const seatMasterCollectionId =
        seatMasterEnabled && s.seat_master_collection_id
          ? String(s.seat_master_collection_id)
          : null;
      let targetSlotId = s.id;
      if (s.id) {
        await admin
          .from("event_days_slots")
          .update({
            sub_event_name: s.sub_event_name || null,
            event_date: s.event_date,
            time_slot_label: s.time_slot_label || "6:00 PM",
            start_time: s.start_time || null,
            attendee_signup_needed: attendeeNeeded,
            seat_master_enabled: seatMasterEnabled,
            seat_master_version_id: seatMasterVersionId,
            seat_master_collection_id: seatMasterCollectionId,
            is_lailat_ul_qadr: Boolean(s.is_lailat_ul_qadr),
          })
          .eq("id", s.id);
      } else {
        const { data: newSlot } = await admin
          .from("event_days_slots")
          .insert({
            event_id: body.id,
            sub_event_name: s.sub_event_name || null,
            event_date: s.event_date,
            time_slot_label: s.time_slot_label || "6:00 PM",
            start_time: s.start_time || null,
            attendee_signup_needed: attendeeNeeded,
            seat_master_enabled: seatMasterEnabled,
            seat_master_version_id: seatMasterVersionId,
            seat_master_collection_id: seatMasterCollectionId,
            is_lailat_ul_qadr: Boolean(s.is_lailat_ul_qadr),
          })
          .select("id")
          .single();
        targetSlotId = newSlot?.id;
      }

      if (targetSlotId && Array.isArray(s.assigned_rule_ids)) {
        await admin
          .from("event_slot_seating_rules")
          .delete()
          .eq("slot_id", targetSlotId);
        if (s.assigned_rule_ids.length > 0) {
          await admin.from("event_slot_seating_rules").insert(
            s.assigned_rule_ids.map((ruleId) => ({
              slot_id: targetSlotId!,
              rule_id: ruleId,
            }))
          );
        }
      }

      if (targetSlotId && Array.isArray(s.assigned_rule_set_ids)) {
        await admin
          .from("event_slot_rule_sets")
          .delete()
          .eq("slot_id", targetSlotId);
        if (s.assigned_rule_set_ids.length > 0) {
          await admin.from("event_slot_rule_sets").insert(
            s.assigned_rule_set_ids.map((rsId) => ({
              slot_id: targetSlotId!,
              rule_set_id: rsId,
            }))
          );
        }
      }
    }
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can delete events." },
      { status: 403 }
    );
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const admin = createAdminClient();
  const { data: ev } = await admin
    .from("events")
    .select("title")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin.from("events").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await logAuditEvent(admin, {
    actorEmail: ctx.user.email || "unknown",
    action: "delete_event",
    targetType: "event",
    targetId: id,
    eventId: id,
    details: { title: ev?.title || null },
  });
  return NextResponse.json({ success: true });
}
