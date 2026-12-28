import { createAdminClient } from "@/lib/supabase/admin";
import type { EmailTriggerType } from "@/types/database";

interface ResolvedTemplate {
  subject_template: string;
  body_template: string;
}

const BUILTIN_DEFAULTS: Record<EmailTriggerType, ResolvedTemplate> = {
  signup_confirmation: {
    subject_template: "Event Sign-Up Confirmation: {{event_title}}",
    body_template: `Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),

Your registration for {{event_title}} is confirmed.

- Role: {{role}}
- Date: {{gregorian_date}} ({{hijri_date}})
- Time Slot: {{time_slot}}
- Location: {{location}}
{{extra_details}}
You can view your sign-ups anytime in the Miqaat Management Portal.`,
  },
  cohost_joined: {
    subject_template:
      "Co-host Joined: {{event_title}} – {{gregorian_date}} ({{hijri_date}}) at {{time_slot}}",
    body_template: `Baad Salaam il jameel {{host_name}},

A Co-host has signed up to join you for the following event:

Event Details:
- Event: {{event_title}}
- Date: {{gregorian_date}} ({{hijri_date}})
- Time Slot: {{time_slot}}
- Location: {{location}}

Co-host Contact Information:
- Name: {{cohost_name}} (ITS: {{cohost_its}})
- Email: {{cohost_email}}
- Phone: {{cohost_phone}}

As the Host, the date, time, and location remain based on your preference. Please feel free to reach out to your Co-host directly to coordinate any details.

You can view all sign-ups anytime in the Miqaat Management Portal.`,
  },
  cohost_cancelled: {
    subject_template:
      "Co-host Cancelled: {{event_title}} – {{gregorian_date}} ({{hijri_date}}) at {{time_slot}}",
    body_template: `Baad Salaam il jameel {{host_name}},

Please note that the following Co-host has cancelled their sign-up for your event:

Event Details:
- Event: {{event_title}}
- Date: {{gregorian_date}} ({{hijri_date}})
- Time Slot: {{time_slot}}
- Location: {{location}}

Cancelled Co-host Details:
- Name: {{cohost_name}} (ITS: {{cohost_its}})
- Email: {{cohost_email}}
- Phone: {{cohost_phone}}

This Co-host spot is now open again for another eligible member to sign up (within the permitted Co-host limit).

You can view the updated sign-ups anytime in the Miqaat Management Portal.`,
  },
  event_created_announcement: {
    subject_template:
      "Upcoming Miqaat: {{event_title}} – Registration Opens {{registration_start_pst}}",
    body_template: `Baad Salaam il jameel,

A new event has been scheduled in the Miqaat Management Portal:

Event Details:
- Event: {{event_title}}
- Location: {{location}}
- Registration Opens: {{registration_start_pst}}

Scheduled Days / Slots:
{{slots_summary}}

Please log in to the Miqaat Management Portal on or after the registration start time to sign up.`,
  },
  signup_email_verification: {
    subject_template: "Verify Your Email — Miqaat Management Portal",
    body_template: `Baad Salaam il jameel,

Thank you for registering for the Miqaat Management Portal. Please verify your email address by clicking the link below before signing in:

{{verification_link}}

If you did not request this account, you can safely ignore this email.`,
  },
  signup_approved: {
    subject_template:
      "Account Approved — Miqaat Management Portal (ITS: {{its_number}})",
    body_template: `Baad Salaam il jameel {{member_name}},

Your sign-up request for the Miqaat Management Portal (ITS: {{its_number}}) has been approved by the Super Admin.

You can now sign in with your email and password at:
{{login_url}}`,
  },
  signup_rejected: {
    subject_template: "Sign-Up Request Update — Miqaat Management Portal",
    body_template: `Baad Salaam il jameel,

We were unable to approve your sign-up request for the Miqaat Management Portal (ITS: {{its_number}}).

If you believe this is an error, please contact an Admin for assistance.`,
  },
  sherullah_phase1_reminder: {
    subject_template:
      "Reminder: {{event_title}} Registration Closes {{registration_end_pst}}",
    body_template: `Baad Salaam il jameel,

This is a reminder that Phase 1 registration for {{event_title}} closes on {{registration_end_pst}}.

If you have not yet submitted your registration, please log in to the Miqaat Management Portal before the deadline.`,
  },
  sherullah_phase1_confirmation: {
    subject_template:
      "Sherullah Phase 1 Registration Confirmed: {{event_title}}",
    body_template: `Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),

Your Phase 1 registration for {{event_title}} has been recorded:

- Chair Needed: {{chair_needed}}
- Attendance: {{attendance_summary}}
- Jaali Sitting Requested: {{jaali_requested}}

You will receive further details in the Miqaat Management Portal.`,
  },
  sherullah_phase2_open: {
    subject_template:
      "{{event_title}}: Jaali Self-Allocation Opens {{phase2_start_pst}}",
    body_template: `Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),

You have been allocated a Jaali Sitting quota of {{jaali_quota_days}} day(s) for {{event_title}}.

Jaali Self-Allocation opens on: {{phase2_start_pst}}

Please log in to the Miqaat Management Portal to select your preferred Jaali dates.`,
  },
  sherullah_waitlist_seat_assigned: {
    subject_template: "Jaali Seat Assigned: {{event_title}} — {{event_date}}",
    body_template: `Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),

We are pleased to inform you that a Jaali seat has been assigned to you from the waitlist for {{event_title}}.

- Day / Sub-Event: {{sub_event_name}}
- Date: {{event_date}}
- Time: {{event_time}}
- Assigned Seat: {{seat_number}}

Please arrive on time to occupy your assigned seat.

Miqaat Management Portal`,
  },
  sherullah_noshow_hadiya_thanks: {
    subject_template:
      "Thank You for Giving Seat Hadiya: {{event_title}} — {{event_date}}",
    body_template: `Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),

Since you were unable to arrive on time for {{event_title}} ({{sub_event_name}} on {{event_date}} at {{event_time}}), your assigned Jaali seat ({{seat_number}}) was given as a Hadiya to another Mumin on the waitlist.

We sincerely thank you for giving Hadiya and pray for your barakah.

Miqaat Management Portal`,
  },
  sherullah_phase3_seat_published: {
    subject_template: "Lailat-ul Qadr Seat Assignment: {{event_title}}",
    body_template: `Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),

Your seat assignment for {{event_title}} ({{sub_event_name}}) has been finalized:

- Date: {{event_date}}
- Time: {{event_time}}
- Location / Area: {{floor_name}} — {{zone_name}}
- Seat Number: {{seat_number}}

Please log in to the Miqaat Management Portal to view your seating.

Miqaat Management Portal`,
  },
};

export async function resolveEmailTemplate(
  eventId: string | null,
  triggerType: EmailTriggerType
): Promise<ResolvedTemplate> {
  try {
    const admin = createAdminClient();

    if (eventId) {
      const { data: override } = await admin
        .from("event_email_templates")
        .select("template:email_templates(subject_template, body_template, is_active)")
        .eq("event_id", eventId)
        .eq("trigger_type", triggerType)
        .maybeSingle();

      const tmpl = (
        override as unknown as {
          template?: { subject_template: string; body_template: string; is_active: boolean };
        } | null
      )?.template;

      if (tmpl && tmpl.is_active) {
        return {
          subject_template: tmpl.subject_template,
          body_template: tmpl.body_template,
        };
      }
    }

    const { data: def } = await admin
      .from("email_templates")
      .select("subject_template, body_template")
      .eq("trigger_type", triggerType)
      .eq("is_default", true)
      .eq("is_active", true)
      .maybeSingle();

    if (def) {
      return def;
    }
  } catch {
    // Fall back to built-in defaults if tables are not yet migrated
  }

  return BUILTIN_DEFAULTS[triggerType];
}

function escapeHtmlValue(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderTemplateString(
  template: string,
  vars: Record<string, string>
): string {
  const isHtmlTemplate = /<(p|br|ul|ol|li|div|h[1-6])\b/i.test(template);
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const raw = vars[key] ?? "";
    if (isHtmlTemplate && key !== "verification_link") {
      return escapeHtmlValue(raw);
    }
    return raw;
  });
}

export function templateTextToHtml(text: string): string {
  if (/<(p|br|ul|ol|li|div|h[1-6])\b/i.test(text)) {
    return text;
  }
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
  return escaped
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, "<br />")}</p>`)
    .join("");
}
