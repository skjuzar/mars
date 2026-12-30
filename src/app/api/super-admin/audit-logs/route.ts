import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";

interface AuditLogRow {
  id: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string | null;
  event_id?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

async function getRetentionDays(
  admin: ReturnType<typeof createAdminClient>
): Promise<number> {
  const { data } = await admin
    .from("app_settings")
    .select("setting_value")
    .eq("setting_key", "audit_log_retention_days")
    .maybeSingle();
  const val = Number(data?.setting_value);
  return Number.isFinite(val) && val >= 0 ? Math.floor(val) : 30;
}

async function findExpiredDeletedEvents(
  admin: ReturnType<typeof createAdminClient>,
  retentionDays: number
): Promise<{
  expiredEventIds: string[];
  expiredDeleteLogIds: string[];
  expiredLogCount: number;
}> {
  const cutoffIso = new Date(
    Date.now() - retentionDays * 86_400_000
  ).toISOString();

  const { data: deleteLogs } = await admin
    .from("audit_logs")
    .select("id, target_id, event_id, created_at")
    .eq("action", "delete_event")
    .lte("created_at", cutoffIso);

  const expiredDeleteLogIds = (deleteLogs || []).map((d) => d.id);
  const expiredEventIds = Array.from(
    new Set(
      (deleteLogs || [])
        .map((d) => (d as { event_id?: string | null }).event_id || d.target_id)
        .filter((v): v is string => Boolean(v))
    )
  );

  if (expiredEventIds.length === 0 && expiredDeleteLogIds.length === 0) {
    return { expiredEventIds: [], expiredDeleteLogIds: [], expiredLogCount: 0 };
  }

  let expiredLogCount = expiredDeleteLogIds.length;
  if (expiredEventIds.length > 0) {
    const { count, error } = await admin
      .from("audit_logs")
      .select("id", { count: "exact", head: true })
      .in("event_id", expiredEventIds);
    if (!error && typeof count === "number") {
      expiredLogCount = Math.max(count, expiredDeleteLogIds.length);
    }
  }

  return { expiredEventIds, expiredDeleteLogIds, expiredLogCount };
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const admin = createAdminClient();
  const actionFilter = request.nextUrl.searchParams.get("action")?.trim() || "";
  const actorFilter = request.nextUrl.searchParams.get("actor")?.trim() || "";
  const targetTypeFilter =
    request.nextUrl.searchParams.get("targetType")?.trim() || "";

  let query = admin
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  if (actionFilter) query = query.eq("action", actionFilter);
  if (actorFilter) query = query.ilike("actor_email", `%${actorFilter}%`);
  if (targetTypeFilter) query = query.eq("target_type", targetTypeFilter);

  const [retentionDays, { data: logs, error }] = await Promise.all([
    getRetentionDays(admin),
    query,
  ]);

  if (error) {
    return NextResponse.json(
      { logs: [], retentionDays, expiredDeletedEventCount: 0, expiredLogCount: 0, error: error.message },
      { status: 200 }
    );
  }

  const expired = await findExpiredDeletedEvents(admin, retentionDays);

  return NextResponse.json({
    logs: (logs || []) as AuditLogRow[],
    retentionDays,
    expiredDeletedEventCount: expired.expiredEventIds.length,
    expiredLogCount: expired.expiredLogCount,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const body = await request.json();
  const action = String(body.action || "");
  const admin = createAdminClient();

  if (action === "purge_expired") {
    const retentionDays = await getRetentionDays(admin);
    const { expiredEventIds, expiredDeleteLogIds, expiredLogCount } =
      await findExpiredDeletedEvents(admin, retentionDays);

    if (expiredEventIds.length === 0 && expiredDeleteLogIds.length === 0) {
      return NextResponse.json({
        success: true,
        purgedEventCount: 0,
        purgedRowCount: 0,
      });
    }

    if (expiredEventIds.length > 0) {
      await admin
        .from("audit_logs")
        .delete()
        .in("event_id", expiredEventIds);
    }
    if (expiredDeleteLogIds.length > 0) {
      await admin
        .from("audit_logs")
        .delete()
        .in("id", expiredDeleteLogIds);
    }

    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "purge_deleted_event_logs",
      targetType: "audit_logs",
      details: {
        retentionDays,
        purgedEventCount: expiredEventIds.length,
        purgedRowCount: expiredLogCount,
      },
    });

    return NextResponse.json({
      success: true,
      purgedEventCount: expiredEventIds.length,
      purgedRowCount: expiredLogCount,
    });
  }

  if (action === "initial_purge") {
    if (String(body.confirmation || "").trim() !== "PURGE") {
      return NextResponse.json(
        { error: 'Please type "PURGE" to confirm Initial Audit Log Purge.' },
        { status: 400 }
      );
    }

    const { error: delErr } = await admin
      .from("audit_logs")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 400 });
    }

    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "initial_audit_log_purge",
      targetType: "audit_logs",
      details: { note: "Pre-go-live initial audit log reset" },
    });

    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
