import { after, NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDualDate } from "@/lib/hijri";
import { submitRazaToJotForm } from "@/lib/jotform";
import { getSherullahSettings, isWithinEditLockout } from "@/lib/sherullah";
import { sendTransactionalEmail } from "@/lib/email";
import {
  renderTemplateString,
  resolveEmailTemplate,
  templateTextToHtml,
} from "@/lib/email-templates";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const eventId = request.nextUrl.searchParams.get("eventId");
  const admin = createAdminClient();

  const allRows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    let query = admin
      .from("event_signups")
      .select(
        `
        *,
        member:member_profiles(its_number, first_name, last_name, hof_id),
        slot:event_days_slots(id, sub_event_name, event_date, time_slot_label, is_lailat_ul_qadr),
        seat:seats(id, row_label, seat_number, zone_id)
        `
      )
      .eq("status", "confirmed")
      .order("created_at", { ascending: false })
      .range(from, from + 999);

    if (eventId) {
      query = query.eq("event_id", eventId);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < 1000) break;
  }

  const isStaff = ctx.role === "admin" || ctx.role === "super_admin";
  const signups = allRows.map((row) =>
    !isStaff && row.seat_published === false
      ? { ...row, seat_id: null, seat: null }
      : row
  );

  return NextResponse.json({ signups });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const eventId = String(body.event_id || "");
  const slotIds: string[] = Array.isArray(body.slot_ids)
    ? body.slot_ids
    : body.slot_id
      ? [body.slot_id]
      : [];
  const itsNumber = String(body.its_number || "");
  const seatId = body.seat_id ? String(body.seat_id) : null;
  const signupRole: "host" | "co_host" | "attendee" =
    body.signup_role === "host"
      ? "host"
      : body.signup_role === "co_host"
      ? "co_host"
      : "attendee";
  const customLocation = body.custom_location ? String(body.custom_location).trim() : null;

  if (!eventId || slotIds.length === 0 || !itsNumber) {
    return NextResponse.json(
      { error: "Missing event_id, slot_id(s), or its_number" },
      { status: 400 }
    );
  }

  // Verify member belongs to user's family (or user is Admin)
  const targetMember = ctx.familyMembers.find((m) => m.its_number === itsNumber);
  if (!targetMember && ctx.role === "member") {
    return NextResponse.json(
      { error: "You can only sign up members in your own family (HOFID)." },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  const { data: event } = await admin
    .from("events")
    .select("*")
    .eq("id", eventId)
    .single();

  if (targetMember) {
    if (event?.event_type === "sherullah") {
      if ((targetMember.age ?? 0) < 7) {
        return NextResponse.json(
          { error: "Sherullah event sign-up requires age >= 7." },
          { status: 400 }
        );
      }
    } else if (!targetMember.is_adult) {
      return NextResponse.json(
        { error: "Event sign-up is restricted to adult members (age >= 14)." },
        { status: 400 }
      );
    }
  }

  const isEffectivelyActive =
    event?.is_active ||
    (event?.registration_start_at &&
      new Date() >= new Date(event.registration_start_at));

  if (!event || !isEffectivelyActive) {
    return NextResponse.json(
      { error: "Event not found or registration is not open yet." },
      { status: 404 }
    );
  }

  if (slotIds.length > 1 && !event.allow_multi_day) {
    return NextResponse.json(
      { error: "This event does not allow multi-day sign-up." },
      { status: 400 }
    );
  }

  // Standard Event Type: HOF ID can sign up only ONCE as Host/Co-host for the entire event
  if (
    event.event_type === "standard" &&
    (signupRole === "host" || signupRole === "co_host")
  ) {
    if (slotIds.length > 1) {
      return NextResponse.json(
        {
          error:
            "Only one Host/Co-host sign-up per HOF ID is allowed for a Standard Event.",
        },
        { status: 400 }
      );
    }

    const hofId = targetMember?.hof_id;
    if (hofId) {
      const { data: hofMembers } = await admin
        .from("member_profiles")
        .select("its_number")
        .eq("hof_id", hofId);

      const hofItsList = (hofMembers || []).map((m) => m.its_number);
      if (hofItsList.length > 0) {
        const { data: existingHofHostSignup } = await admin
          .from("event_signups")
          .select("id")
          .eq("event_id", eventId)
          .in("signup_role", ["host", "co_host"])
          .eq("status", "confirmed")
          .in("its_number", hofItsList)
          .maybeSingle();

        if (existingHofHostSignup) {
          return NextResponse.json(
            {
              error: `HOF ID ${hofId} already has a confirmed Host/Co-host sign-up for this event. Only one Host/Co-host sign-up per HOF ID is allowed for standard events unless cancelled.`,
            },
            { status: 409 }
          );
        }
      }
    }
  }

  const createdSignups = [];
  const pendingEmails: Array<() => Promise<void>> = [];

  // Burst-safe atomic path for standard & Seat-Master sign-ups (when JotForm Raza is not required)
  if (!event.requires_raza && slotIds.length > 0) {
    const { data: targetSlots } = await admin
      .from("event_days_slots")
      .select("*")
      .in("id", slotIds);

    const disallowedSlot = (targetSlots || []).find(
      (s) => signupRole === "attendee" && s.attendee_signup_needed === false
    );
    if (disallowedSlot) {
      return NextResponse.json(
        {
          error:
            "Attendee sign-up is not enabled for this day/slot. Only Host sign-up is allowed.",
        },
        { status: 400 }
      );
    }

    const { data: rpcRows, error: rpcErr } = await admin.rpc(
      "create_event_signups_atomic",
      {
        p_event_id: eventId,
        p_slot_ids: slotIds,
        p_its_number: itsNumber,
        p_actor_id: ctx.user.id,
        p_seat_id: seatId,
        p_signup_role: signupRole,
        p_custom_location: event.allow_other_location ? customLocation : null,
        p_raza_status: "not_required",
        p_jotform_id: null,
        p_max_co_hosts: Math.max(0, Number(event.max_co_hosts) || 0),
      }
    );

    if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
      const r = rpcRows[0] as {
        ok: boolean;
        code: string;
        message: string;
        failed_slot_id: string | null;
        signup_ids: string[];
      };

      if (!r.ok) {
        return NextResponse.json(
          {
            code: r.code,
            slot_id: r.failed_slot_id || slotIds[0],
            error: r.message,
          },
          { status: r.code === "SLOT_NOT_FOUND" ? 404 : 409 }
        );
      }

      const { data: insertedRows } = await admin
        .from("event_signups")
        .select("*")
        .in("id", r.signup_ids || []);

      const { data: contacts } = await admin
        .from("member_contacts")
        .select("*")
        .eq("its_number", itsNumber);

      const defaultEmail =
        contacts?.find((c) => c.contact_type === "email" && c.is_default)
          ?.contact_value ||
        contacts?.find((c) => c.contact_type === "email")?.contact_value ||
        ctx.user.email ||
        "";
      const defaultPhone =
        contacts?.find((c) => c.contact_type === "phone" && c.is_default)
          ?.contact_value ||
        contacts?.find((c) => c.contact_type === "phone")?.contact_value ||
        "";
      const memberName = targetMember
        ? `${targetMember.first_name} ${targetMember.last_name}`
        : itsNumber;
      const roleLabel =
        signupRole === "host"
          ? "Host"
          : signupRole === "co_host"
          ? "Co-host"
          : "Attendee";

      const slotMap = new Map((targetSlots || []).map((s) => [s.id, s]));

      for (const row of insertedRows || []) {
        const slot = slotMap.get(row.slot_id);
        if (!slot) continue;
        const dualDate = formatDualDate(slot.event_date);
        const locationStr =
          row.custom_location ||
          event.default_location ||
          "Community Masjid / Center";
        const timeSlotDisplay = `${
          slot.sub_event_name ? `${slot.sub_event_name} — ` : ""
        }${slot.time_slot_label}`;
        const extraDetailsParts: string[] = [];
        if (seatId) extraDetailsParts.push("- Seat Reserved: Assigned in Seat Master");

        if (defaultEmail) {
          pendingEmails.push(async () => {
            const confirmTmpl = await resolveEmailTemplate(
              eventId,
              "signup_confirmation"
            );
            const confirmVars = {
              member_name: memberName,
              its_number: itsNumber,
              event_title: event.title,
              role: roleLabel,
              gregorian_date: dualDate.gregorian,
              hijri_date: dualDate.hijri,
              time_slot: timeSlotDisplay,
              location: locationStr,
              extra_details: extraDetailsParts.length
                ? extraDetailsParts.join("\n") + "\n"
                : "",
            };
            await sendTransactionalEmail({
              toEmail: defaultEmail,
              toName: memberName,
              subject: renderTemplateString(
                confirmTmpl.subject_template,
                confirmVars
              ),
              htmlContent: templateTextToHtml(
                renderTemplateString(confirmTmpl.body_template, confirmVars)
              ),
            });
          });
        }

        if (signupRole === "co_host") {
          const targetSlotId = row.slot_id;
          pendingEmails.push(async () => {
            const { data: hostRow } = await admin
              .from("event_signups")
              .select("its_number")
              .eq("slot_id", targetSlotId)
              .eq("signup_role", "host")
              .eq("status", "confirmed")
              .maybeSingle();

            if (hostRow?.its_number) {
              const [{ data: hostProfile }, { data: hostContacts }] =
                await Promise.all([
                  admin
                    .from("member_profiles")
                    .select("first_name, last_name")
                    .eq("its_number", hostRow.its_number)
                    .single(),
                  admin
                    .from("member_contacts")
                    .select("contact_type, contact_value, is_default")
                    .eq("its_number", hostRow.its_number),
                ]);

              const hostEmail =
                hostContacts?.find(
                  (c) => c.contact_type === "email" && c.is_default
                )?.contact_value ||
                hostContacts?.find((c) => c.contact_type === "email")
                  ?.contact_value;
              const hostName = hostProfile
                ? `${hostProfile.first_name} ${hostProfile.last_name}`
                : hostRow.its_number;

              if (hostEmail) {
                const cohostTmpl = await resolveEmailTemplate(
                  eventId,
                  "cohost_joined"
                );
                const cohostVars = {
                  host_name: hostName,
                  event_title: event.title,
                  gregorian_date: dualDate.gregorian,
                  hijri_date: dualDate.hijri,
                  time_slot: timeSlotDisplay,
                  location: locationStr,
                  cohost_name: memberName,
                  cohost_its: itsNumber,
                  cohost_email: defaultEmail || "—",
                  cohost_phone: defaultPhone || "—",
                };
                await sendTransactionalEmail({
                  toEmail: hostEmail,
                  toName: hostName,
                  cc: defaultEmail
                    ? [{ email: defaultEmail, name: memberName }]
                    : undefined,
                  subject: renderTemplateString(
                    cohostTmpl.subject_template,
                    cohostVars
                  ),
                  htmlContent: templateTextToHtml(
                    renderTemplateString(cohostTmpl.body_template, cohostVars)
                  ),
                });
              }
            }
          });
        }
      }

      if (pendingEmails.length > 0) {
        after(async () => {
          await Promise.allSettled(pendingEmails.map((fn) => fn()));
        });
      }

      return NextResponse.json({ signups: insertedRows || [] });
    }
  }

  for (const slotId of slotIds) {
    // 1. Check duplicate active sign-up for this member & slot
    const { data: existingMemberSignup } = await admin
      .from("event_signups")
      .select("id")
      .eq("slot_id", slotId)
      .eq("its_number", itsNumber)
      .eq("status", "confirmed")
      .maybeSingle();

    if (existingMemberSignup) {
      return NextResponse.json(
        {
          error:
            "Member is already signed up for this event slot. Please cancel the existing sign-up first.",
        },
        { status: 409 }
      );
    }

    // 2. Check Host & Co-host rules per slot
    const maxCoHosts = Math.max(0, Number(event.max_co_hosts) || 0);
    const { data: existingHost } = await admin
      .from("event_signups")
      .select("id, custom_location")
      .eq("slot_id", slotId)
      .eq("signup_role", "host")
      .eq("status", "confirmed")
      .maybeSingle();

    const { data: existingCoHosts } = await admin
      .from("event_signups")
      .select("id")
      .eq("slot_id", slotId)
      .eq("signup_role", "co_host")
      .eq("status", "confirmed");

    const coHostCount = existingCoHosts?.length || 0;

    if (signupRole === "host") {
      if (existingHost) {
        if (coHostCount < maxCoHosts) {
          return NextResponse.json(
            {
              code: "HOST_TAKEN_COHOST_AVAILABLE",
              slot_id: slotId,
              error:
                "You are the co-host. Date, time and location will be based on the Host preference, ok to continue?",
            },
            { status: 409 }
          );
        }
        return NextResponse.json(
          {
            error:
              "A Host is already registered for this day and time slot and no co-host spots remain.",
          },
          { status: 409 }
        );
      }
    }

    if (signupRole === "co_host") {
      if (!existingHost) {
        return NextResponse.json(
          {
            error:
              "A Host must sign up for this day and time slot before a Co-host can sign up.",
          },
          { status: 400 }
        );
      }
      if (coHostCount >= maxCoHosts) {
        return NextResponse.json(
          {
            error:
              "The permitted number of Co-hosts for this day and time slot has already been exceeded.",
          },
          { status: 400 }
        );
      }
    }

    // 3. Fetch slot details
    const { data: slot } = await admin
      .from("event_days_slots")
      .select("*")
      .eq("id", slotId)
      .single();

    if (!slot) {
      return NextResponse.json({ error: "Invalid event slot." }, { status: 400 });
    }

    if (signupRole === "attendee" && slot.attendee_signup_needed === false) {
      return NextResponse.json(
        {
          error:
            "Attendee sign-up is not enabled for this day/slot. Only Host sign-up is allowed.",
        },
        { status: 400 }
      );
    }

    // 4. Determine member default email & phone
    const { data: contacts } = await admin
      .from("member_contacts")
      .select("*")
      .eq("its_number", itsNumber);

    const defaultEmail =
      contacts?.find((c) => c.contact_type === "email" && c.is_default)?.contact_value ||
      contacts?.find((c) => c.contact_type === "email")?.contact_value ||
      ctx.user.email ||
      "";
    const defaultPhone =
      contacts?.find((c) => c.contact_type === "phone" && c.is_default)?.contact_value ||
      contacts?.find((c) => c.contact_type === "phone")?.contact_value ||
      "";

    const memberName = targetMember
      ? `${targetMember.first_name} ${targetMember.last_name}`
      : itsNumber;
    const dualDate = formatDualDate(slot.event_date);
    // Co-host inherits Host's location and cannot change it
    const effectiveCustomLocation =
      signupRole === "co_host"
        ? existingHost?.custom_location || null
        : event.allow_other_location
        ? customLocation
        : null;

    const locationStr =
      effectiveCustomLocation ||
      event.default_location ||
      "Community Masjid / Center";

    // 5. Submit Raza to JotForm if required
    let razaStatus: "not_required" | "submitted" | "failed" = "not_required";
    let jotformSubmissionId: string | null = null;

    if (event.requires_raza && event.jotform_id) {
      const jotRes = await submitRazaToJotForm({
        jotformId: event.jotform_id,
        itsNumber,
        memberName,
        email: defaultEmail,
        phone: defaultPhone,
        eventTitle: event.title,
        eventDate: `${dualDate.gregorian} (${dualDate.hijri})`,
        timeSlot: slot.time_slot_label,
        location: locationStr,
      });
      razaStatus = jotRes.success ? "submitted" : "failed";
      jotformSubmissionId = jotRes.submissionId || null;
    }

    // 6. Insert Signup
    const { data: signup, error: insertErr } = await admin
      .from("event_signups")
      .insert({
        event_id: eventId,
        slot_id: slotId,
        its_number: itsNumber,
        signed_up_by_auth_id: ctx.user.id,
        seat_id: seatId,
        signup_role: signupRole,
        custom_location: effectiveCustomLocation,
        raza_status: razaStatus,
        jotform_submission_id: jotformSubmissionId,
        status: "confirmed",
      })
      .select()
      .single();

    if (insertErr) {
      if (
        insertErr.code === "23505" &&
        signupRole === "host" &&
        coHostCount < maxCoHosts
      ) {
        return NextResponse.json(
          {
            code: "HOST_TAKEN_COHOST_AVAILABLE",
            slot_id: slotId,
            error:
              "You are the co-host. Date, time and location will be based on the Host preference, ok to continue?",
          },
          { status: 409 }
        );
      }
      if (insertErr.code === "23505" && seatId) {
        return NextResponse.json(
          {
            code: "SEAT_TAKEN",
            slot_id: slotId,
            error:
              "This seat was just taken by another member. Please select another seat.",
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: insertErr.message },
        { status: 409 }
      );
    }

    createdSignups.push(signup);

    // 7. Send Confirmation Email (Brevo primary -> Resend fallback)
    const roleLabel =
      signupRole === "host"
        ? "Host"
        : signupRole === "co_host"
        ? "Co-host"
        : "Attendee";
    const timeSlotDisplay = `${
      slot.sub_event_name ? `${slot.sub_event_name} — ` : ""
    }${slot.time_slot_label}`;
    const extraDetailsParts: string[] = [];
    if (seatId) extraDetailsParts.push("- Seat Reserved: Assigned in Seat Master");
    if (event.requires_raza)
      extraDetailsParts.push(`- Raza Status: ${razaStatus}`);

    if (defaultEmail) {
      pendingEmails.push(async () => {
        const confirmTmpl = await resolveEmailTemplate(
          eventId,
          "signup_confirmation"
        );
        const confirmVars = {
          member_name: memberName,
          its_number: itsNumber,
          event_title: event.title,
          role: roleLabel,
          gregorian_date: dualDate.gregorian,
          hijri_date: dualDate.hijri,
          time_slot: timeSlotDisplay,
          location: locationStr,
          extra_details: extraDetailsParts.length
            ? extraDetailsParts.join("\n") + "\n"
            : "",
        };
        await sendTransactionalEmail({
          toEmail: defaultEmail,
          toName: memberName,
          subject: renderTemplateString(confirmTmpl.subject_template, confirmVars),
          htmlContent: templateTextToHtml(
            renderTemplateString(confirmTmpl.body_template, confirmVars)
          ),
        });
      });
    }

    // 8. If Co-host joined, notify Host (To: Host, CC: Co-host)
    if (signupRole === "co_host" && existingHost) {
      const hostId = existingHost.id;
      pendingEmails.push(async () => {
        const { data: hostSignupRow } = await admin
          .from("event_signups")
          .select("its_number")
          .eq("id", hostId)
          .single();

        if (hostSignupRow?.its_number) {
          const [{ data: hostProfile }, { data: hostContacts }] =
            await Promise.all([
              admin
                .from("member_profiles")
                .select("first_name, last_name")
                .eq("its_number", hostSignupRow.its_number)
                .single(),
              admin
                .from("member_contacts")
                .select("contact_type, contact_value, is_default")
                .eq("its_number", hostSignupRow.its_number),
            ]);

          const hostEmail =
            hostContacts?.find(
              (c) => c.contact_type === "email" && c.is_default
            )?.contact_value ||
            hostContacts?.find((c) => c.contact_type === "email")?.contact_value;

          const hostName = hostProfile
            ? `${hostProfile.first_name} ${hostProfile.last_name}`
            : hostSignupRow.its_number;

          if (hostEmail) {
            const cohostTmpl = await resolveEmailTemplate(eventId, "cohost_joined");
            const cohostVars = {
              host_name: hostName,
              event_title: event.title,
              gregorian_date: dualDate.gregorian,
              hijri_date: dualDate.hijri,
              time_slot: timeSlotDisplay,
              location: locationStr,
              cohost_name: memberName,
              cohost_its: itsNumber,
              cohost_email: defaultEmail || "—",
              cohost_phone: defaultPhone || "—",
            };
            await sendTransactionalEmail({
              toEmail: hostEmail,
              toName: hostName,
              cc: defaultEmail
                ? [{ email: defaultEmail, name: memberName }]
                : undefined,
              subject: renderTemplateString(
                cohostTmpl.subject_template,
                cohostVars
              ),
              htmlContent: templateTextToHtml(
                renderTemplateString(cohostTmpl.body_template, cohostVars)
              ),
            });
          }
        }
      });
    }
  }

  if (pendingEmails.length > 0) {
    after(async () => {
      await Promise.allSettled(pendingEmails.map((fn) => fn()));
    });
  }

  return NextResponse.json({ signups: createdSignups });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const signupId = request.nextUrl.searchParams.get("id");
  if (!signupId) {
    return NextResponse.json({ error: "Missing signup id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: cancelledSignup } = await admin
    .from("event_signups")
    .select("id, event_id, slot_id, its_number, signup_role, seat_id")
    .eq("id", signupId)
    .single();

  if (!cancelledSignup) {
    return NextResponse.json({ error: "Sign-up not found" }, { status: 404 });
  }

  const canCancel =
    ctx.role === "admin" ||
    ctx.role === "super_admin" ||
    ctx.familyMembers.some((m) => m.its_number === cancelledSignup.its_number);

  if (!canCancel) {
    return NextResponse.json(
      { error: "Forbidden: you can only cancel sign-ups for your own family." },
      { status: 403 }
    );
  }

  if (ctx.role === "member" && cancelledSignup.seat_id) {
    const [{ data: slot }, shConfig] = await Promise.all([
      admin
        .from("event_days_slots")
        .select("event_date, start_time")
        .eq("id", cancelledSignup.slot_id)
        .maybeSingle(),
      getSherullahSettings(admin),
    ]);
    if (slot && isWithinEditLockout(slot, shConfig.editLockoutHours)) {
      return NextResponse.json(
        {
          error: `Seat changes are locked within ${shConfig.editLockoutHours} hours of the event.`,
        },
        { status: 403 }
      );
    }
  }

  const { error } = await admin
    .from("event_signups")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", signupId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // If a Co-host cancelled, notify the Host (To: Host, CC: Co-host)
  if (cancelledSignup?.signup_role === "co_host") {
    try {
      const [{ data: hostRow }, { data: ev }, { data: slot }, { data: cohostProfile }, { data: cohostContacts }] =
        await Promise.all([
          admin
            .from("event_signups")
            .select("its_number, custom_location")
            .eq("slot_id", cancelledSignup.slot_id)
            .eq("signup_role", "host")
            .eq("status", "confirmed")
            .maybeSingle(),
          admin
            .from("events")
            .select("title, default_location")
            .eq("id", cancelledSignup.event_id)
            .single(),
          admin
            .from("event_days_slots")
            .select("sub_event_name, event_date, time_slot_label")
            .eq("id", cancelledSignup.slot_id)
            .single(),
          admin
            .from("member_profiles")
            .select("first_name, last_name")
            .eq("its_number", cancelledSignup.its_number)
            .single(),
          admin
            .from("member_contacts")
            .select("contact_type, contact_value, is_default")
            .eq("its_number", cancelledSignup.its_number),
        ]);

      if (hostRow?.its_number && ev && slot) {
        const [{ data: hostProfile }, { data: hostContacts }] = await Promise.all([
          admin
            .from("member_profiles")
            .select("first_name, last_name")
            .eq("its_number", hostRow.its_number)
            .single(),
          admin
            .from("member_contacts")
            .select("contact_type, contact_value, is_default")
            .eq("its_number", hostRow.its_number),
        ]);

        const hostEmail =
          hostContacts?.find((c) => c.contact_type === "email" && c.is_default)
            ?.contact_value ||
          hostContacts?.find((c) => c.contact_type === "email")?.contact_value;

        const cohostEmail =
          cohostContacts?.find((c) => c.contact_type === "email" && c.is_default)
            ?.contact_value ||
          cohostContacts?.find((c) => c.contact_type === "email")?.contact_value;

        const cohostPhone =
          cohostContacts?.find((c) => c.contact_type === "phone" && c.is_default)
            ?.contact_value ||
          cohostContacts?.find((c) => c.contact_type === "phone")?.contact_value ||
          "—";

        if (hostEmail) {
          const hostName = hostProfile
            ? `${hostProfile.first_name} ${hostProfile.last_name}`
            : hostRow.its_number;
          const cohostName = cohostProfile
            ? `${cohostProfile.first_name} ${cohostProfile.last_name}`
            : cancelledSignup.its_number;
          const dualDate = formatDualDate(slot.event_date);
          const timeSlotDisplay = `${
            slot.sub_event_name ? `${slot.sub_event_name} — ` : ""
          }${slot.time_slot_label}`;
          const locationStr =
            hostRow.custom_location ||
            ev.default_location ||
            "Community Masjid / Center";

          const cancelTmpl = await resolveEmailTemplate(
            cancelledSignup.event_id,
            "cohost_cancelled"
          );
          const vars = {
            host_name: hostName,
            event_title: ev.title,
            gregorian_date: dualDate.gregorian,
            hijri_date: dualDate.hijri,
            time_slot: timeSlotDisplay,
            location: locationStr,
            cohost_name: cohostName,
            cohost_its: cancelledSignup.its_number,
            cohost_email: cohostEmail || "—",
            cohost_phone: cohostPhone,
          };
          await sendTransactionalEmail({
            toEmail: hostEmail,
            toName: hostName,
            cc: cohostEmail
              ? [{ email: cohostEmail, name: cohostName }]
              : undefined,
            subject: renderTemplateString(cancelTmpl.subject_template, vars),
            htmlContent: templateTextToHtml(
              renderTemplateString(cancelTmpl.body_template, vars)
            ),
          });
        }
      }
    } catch (cancelMailErr) {
      console.warn("Co-host cancellation email error:", cancelMailErr);
    }
  }

  return NextResponse.json({ success: true });
}
