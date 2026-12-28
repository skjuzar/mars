import { createAdminClient } from "@/lib/supabase/admin";

export async function logAuditEvent(
  admin: ReturnType<typeof createAdminClient>,
  params: {
    actorEmail: string;
    action: string;
    targetType: string;
    targetId?: string | null;
    details?: Record<string, unknown>;
  }
) {
  try {
    await admin.from("audit_logs").insert({
      actor_email: params.actorEmail,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId || null,
      details: params.details || {},
    });
  } catch {
    // Graceful no-op if audit_logs migration has not been applied yet
  }
}
