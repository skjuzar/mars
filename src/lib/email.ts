import { getProviderConfig } from "@/lib/api-keys";
import { createAdminClient } from "@/lib/supabase/admin";

export interface EmailRecipient {
  email: string;
  name?: string;
}

export interface SendEmailInput {
  toEmail?: string;
  toName?: string;
  cc?: EmailRecipient[];
  bcc?: EmailRecipient[];
  subject: string;
  htmlContent: string;
  eventId?: string;
  eventType?: string;
  createdBy?: string;
}

export interface SendEmailResult {
  success: boolean;
  provider: "brevo" | "resend" | "queue" | "none";
  error?: string;
}

export type EmailDeliveryMode = "send" | "queue";

export async function getEmailDeliveryConfig(): Promise<{
  mode: EmailDeliveryMode;
  redirectTo: string;
}> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("app_settings")
      .select("setting_key, setting_value")
      .in("setting_key", ["email_delivery_mode", "email_queue_redirect_to"]);

    let mode: EmailDeliveryMode = "send";
    let redirectTo = "";
    for (const row of data || []) {
      if (row.setting_key === "email_delivery_mode") {
        const val = String(row.setting_value || "").toLowerCase();
        if (val === "queue") mode = "queue";
      } else if (row.setting_key === "email_queue_redirect_to") {
        redirectTo = String(row.setting_value || "").trim();
      }
    }
    return { mode, redirectTo };
  } catch {
    return { mode: "send", redirectTo: "" };
  }
}

export function adminRedirectSettingKey(adminEmail: string): string {
  return `email_queue_redirect_to:${adminEmail.trim().toLowerCase()}`;
}

export async function getAdminEmailRedirectTo(
  adminEmail: string
): Promise<string> {
  if (!adminEmail.trim()) return "";
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("app_settings")
      .select("setting_value")
      .eq("setting_key", adminRedirectSettingKey(adminEmail))
      .maybeSingle();
    return String(data?.setting_value || "").trim();
  } catch {
    return "";
  }
}

/**
 * Sends transactional email using Brevo as primary provider,
 * automatically falling back to Resend if Brevo quota/rate limit is exceeded.
 * Respects `email_delivery_mode`: when set to "queue", stores emails in `email_queue`
 * for admin preview instead of sending immediately.
 */
export async function sendTransactionalEmail(
  input: SendEmailInput
): Promise<SendEmailResult> {
  const { mode } = await getEmailDeliveryConfig();
  if (mode === "queue") {
    try {
      const admin = createAdminClient();
      const { error } = await admin.from("email_queue").insert({
        to_email: input.toEmail || null,
        to_name: input.toName || null,
        cc: (input.cc || []).filter((r) => r.email),
        bcc: (input.bcc || []).filter((r) => r.email),
        subject: input.subject,
        html_content: input.htmlContent,
        status: "queued",
        event_id: input.eventId || null,
        event_type: input.eventType || null,
        created_by: input.createdBy ? input.createdBy.trim().toLowerCase() : null,
      });
      if (!error) {
        return { success: true, provider: "queue" };
      }
      return { success: false, provider: "queue", error: error.message };
    } catch (err) {
      return {
        success: false,
        provider: "queue",
        error: err instanceof Error ? err.message : "Failed to queue email",
      };
    }
  }

  return sendEmailDirect(input);
}

/**
 * Sends an email directly via Brevo / Resend (bypassing the queue check).
 */
export async function sendEmailDirect(
  input: SendEmailInput
): Promise<SendEmailResult> {
  const brevo = await getProviderConfig("brevo");
  const senderEmail = brevo?.metadata?.senderEmail || "noreply@community-events.org";
  const senderName = brevo?.metadata?.senderName || "Miqaat Management Portal";

  const primaryToEmail = input.toEmail || senderEmail;
  const primaryToName = input.toName || (input.toEmail ? input.toEmail : senderName);

  const ccList = (input.cc || []).filter((r) => r.email);
  const bccList = (input.bcc || []).filter((r) => r.email);

  // 1. Try Brevo Primary
  if (brevo?.apiKey) {
    try {
      const payload: Record<string, unknown> = {
        sender: { name: senderName, email: senderEmail },
        to: [{ email: primaryToEmail, name: primaryToName }],
        subject: input.subject,
        htmlContent: input.htmlContent,
      };
      if (ccList.length > 0) {
        payload.cc = ccList.map((r) => ({ email: r.email, name: r.name || r.email }));
      }
      if (bccList.length > 0) {
        payload.bcc = bccList.map((r) => ({ email: r.email, name: r.name || r.email }));
      }

      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevo.apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        return { success: true, provider: "brevo" };
      }

      const errText = await res.text();
      const isQuotaExceeded =
        res.status === 429 ||
        res.status === 402 ||
        errText.toLowerCase().includes("limit") ||
        errText.toLowerCase().includes("quota") ||
        errText.toLowerCase().includes("credit");

      if (!isQuotaExceeded) {
        console.warn("Brevo failed (non-quota), attempting Resend fallback:", errText);
      } else {
        console.warn("Brevo quota exceeded, failing over to Resend.");
      }
    } catch (err) {
      console.warn("Brevo network error, failing over to Resend:", err);
    }
  }

  // 2. Fallback to Resend
  const resend = await getProviderConfig("resend");
  if (resend?.apiKey) {
    const resendFrom =
      resend.metadata?.senderEmail || "Miqaat Management Portal <onboarding@resend.dev>";
    try {
      const payload: Record<string, unknown> = {
        from: resendFrom,
        to: [primaryToEmail],
        subject: input.subject,
        html: input.htmlContent,
      };
      if (ccList.length > 0) {
        payload.cc = ccList.map((r) => r.email);
      }
      if (bccList.length > 0) {
        payload.bcc = bccList.map((r) => r.email);
      }

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        return { success: true, provider: "resend" };
      }
      const errText = await res.text();
      return { success: false, provider: "resend", error: errText };
    } catch (err) {
      return {
        success: false,
        provider: "resend",
        error: err instanceof Error ? err.message : "Resend request failed",
      };
    }
  }

  return {
    success: false,
    provider: "none",
    error: "No email provider (Brevo or Resend) configured.",
  };
}
