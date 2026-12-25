import { getProviderConfig } from "@/lib/api-keys";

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
}

export interface SendEmailResult {
  success: boolean;
  provider: "brevo" | "resend" | "none";
  error?: string;
}

/**
 * Sends transactional email using Brevo as primary provider,
 * automatically falling back to Resend if Brevo quota/rate limit is exceeded.
 */
export async function sendTransactionalEmail(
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
