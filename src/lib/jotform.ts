import { getProviderConfig } from "@/lib/api-keys";

export interface RazaSubmissionPayload {
  jotformId: string;
  itsNumber: string;
  memberName: string;
  email: string;
  phone?: string;
  eventTitle: string;
  eventDate: string;
  timeSlot: string;
  location: string;
}

export async function submitRazaToJotForm(payload: RazaSubmissionPayload): Promise<{
  success: boolean;
  submissionId?: string;
  error?: string;
}> {
  const jotform = await getProviderConfig("jotform");
  if (!jotform?.apiKey) {
    return { success: false, error: "JotForm API key not configured by Super Admin" };
  }

  try {
    // JotForm accepts form-encoded submission[fieldId] keys.
    // Field mappings can be customized in Super Admin API Keys metadata JSON.
    const map = jotform.metadata || {};
    const body = new URLSearchParams();
    body.set(`submission[${map.itsFieldId || "3"}]`, payload.itsNumber);
    body.set(`submission[${map.nameFieldId || "4"}]`, payload.memberName);
    body.set(`submission[${map.emailFieldId || "5"}]`, payload.email);
    body.set(`submission[${map.eventFieldId || "6"}]`, payload.eventTitle);
    body.set(`submission[${map.dateFieldId || "7"}]`, `${payload.eventDate} (${payload.timeSlot})`);
    body.set(`submission[${map.locationFieldId || "8"}]`, payload.location);
    if (payload.phone) {
      body.set(`submission[${map.phoneFieldId || "9"}]`, payload.phone);
    }

    const res = await fetch(
      `https://api.jotform.com/form/${encodeURIComponent(payload.jotformId)}/submissions?apiKey=${encodeURIComponent(jotform.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }
    );

    const json = await res.json();
    if (!res.ok || json.responseCode !== 200) {
      return {
        success: false,
        error: json?.message || `JotForm returned status ${res.status}`,
      };
    }

    return {
      success: true,
      submissionId: String(json?.content?.submissionID || ""),
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "JotForm submission failed",
    };
  }
}
