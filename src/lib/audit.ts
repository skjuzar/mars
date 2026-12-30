import { createAdminClient } from "@/lib/supabase/admin";

export async function logAuditEvent(
  admin: ReturnType<typeof createAdminClient>,
  params: {
    actorEmail: string;
    action: string;
    targetType: string;
    targetId?: string | null;
    eventId?: string | null;
    details?: Record<string, unknown>;
  }
) {
  try {
    const payload = {
      actor_email: params.actorEmail,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId || null,
      event_id: params.eventId || null,
      details: params.details || {},
    };
    const { error } = await admin.from("audit_logs").insert(payload);
    if (error && error.message?.includes("event_id")) {
      const { event_id: _ignored, ...legacyPayload } = payload;
      await admin.from("audit_logs").insert(legacyPayload);
    }
  } catch {
    // Graceful no-op if audit_logs migration has not been applied yet
  }
}
