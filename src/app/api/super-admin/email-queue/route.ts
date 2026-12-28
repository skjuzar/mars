import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getEmailDeliveryConfig,
  sendEmailDirect,
  type EmailRecipient,
} from "@/lib/email";
import { emailSchema } from "@/lib/validation";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatRecipientList(list: EmailRecipient[] | null | undefined): string {
  if (!list || list.length === 0) return "—";
  return list
    .map((r) => (r.name && r.name !== r.email ? `${r.name} <${r.email}>` : r.email))
    .join(", ");
}

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const admin = createAdminClient();
  const [config, { data, error }] = await Promise.all([
    getEmailDeliveryConfig(),
    admin
      .from("email_queue")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  if (error) {
    return NextResponse.json(
      {
        config,
        items: [],
        migrationPending: true,
        error: error.message,
      },
      { status: 200 }
    );
  }

  return NextResponse.json({ config, items: data || [] });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const body = await request.json();
  const action = String(body.action || "");
  const admin = createAdminClient();

  if (action === "save_settings") {
    const mode = body.mode === "queue" ? "queue" : "send";
    const redirectTo = String(body.redirect_to || "").trim();

    if (redirectTo) {
      const parsed = emailSchema.safeParse(redirectTo);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.errors[0].message },
          { status: 400 }
        );
      }
    }

    const now = new Date().toISOString();
    const { error } = await admin.from("app_settings").upsert(
      [
        {
          setting_key: "email_delivery_mode",
          setting_value: mode,
          updated_by: ctx.user.email,
          updated_at: now,
        },
        {
          setting_key: "email_queue_redirect_to",
          setting_value: redirectTo,
          updated_by: ctx.user.email,
          updated_at: now,
        },
      ],
      { onConflict: "setting_key" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true, mode, redirectTo });
  }

  if (action === "send_selected" || action === "send_all") {
    const ids: string[] = Array.isArray(body.ids)
      ? body.ids.map((v: unknown) => String(v)).filter(Boolean)
      : [];

    if (action === "send_selected" && ids.length === 0) {
      return NextResponse.json(
        { error: "Select at least one queued email to send." },
        { status: 400 }
      );
    }

    const config = await getEmailDeliveryConfig();
    if (config.mode === "queue") {
      const parsed = emailSchema.safeParse(config.redirectTo);
      if (!config.redirectTo || !parsed.success) {
        return NextResponse.json(
          {
            error:
              "Please set a valid Default Redirect Email before sending from the queue while in Queue mode.",
          },
          { status: 400 }
        );
      }
    }

    let query = admin
      .from("email_queue")
      .select("*")
      .in("status", ["queued", "failed"]);
    if (action === "send_selected") {
      query = query.in("id", ids);
    }
    const { data: rows, error: fetchErr } = await query;
    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 400 });
    }

    const targetRows = rows || [];
    if (targetRows.length === 0) {
      return NextResponse.json({
        success: true,
        sentCount: 0,
        failedCount: 0,
      });
    }

    let sentCount = 0;
    let failedCount = 0;

    for (const row of targetRows) {
      const origTo = row.to_email
        ? row.to_name && row.to_name !== row.to_email
          ? `${row.to_name} <${row.to_email}>`
          : row.to_email
        : "—";
      const ccList = (row.cc || []) as EmailRecipient[];
      const bccList = (row.bcc || []) as EmailRecipient[];

      let sendResult;
      if (config.mode === "queue") {
        const banner = `<div style="background:#fffbeb;border:1px solid #f59e0b;border-radius:8px;padding:10px 14px;margin-bottom:14px;font-family:sans-serif;font-size:12px;color:#78350f;">
          <strong>[QUEUE PREVIEW REDIRECT]</strong> Delivery mode is <code>queue</code>; redirected to <strong>${escapeHtml(config.redirectTo)}</strong>.<br/>
          <strong>Original To:</strong> ${escapeHtml(origTo)}<br/>
          <strong>Original CC:</strong> ${escapeHtml(formatRecipientList(ccList))}<br/>
          <strong>Original BCC:</strong> ${escapeHtml(formatRecipientList(bccList))}
        </div>`;

        sendResult = await sendEmailDirect({
          toEmail: config.redirectTo,
          toName: "Queue Preview Recipient",
          cc: [],
          bcc: [],
          subject: `[QUEUE] ${row.subject}`,
          htmlContent: `${banner}${row.html_content}`,
        });
      } else {
        sendResult = await sendEmailDirect({
          toEmail: row.to_email || undefined,
          toName: row.to_name || undefined,
          cc: ccList,
          bcc: bccList,
          subject: row.subject,
          htmlContent: row.html_content,
        });
      }

      const now = new Date().toISOString();
      if (sendResult.success) {
        sentCount += 1;
        await admin
          .from("email_queue")
          .update({
            status: "sent",
            sent_to_override: config.mode === "queue" ? config.redirectTo : null,
            sent_at: now,
            error_message: null,
          })
          .eq("id", row.id);
      } else {
        failedCount += 1;
        await admin
          .from("email_queue")
          .update({
            status: "failed",
            error_message: sendResult.error || "Send failed",
          })
          .eq("id", row.id);
      }
    }

    return NextResponse.json({ success: true, sentCount, failedCount });
  }

  if (action === "delete_selected") {
    const ids: string[] = Array.isArray(body.ids)
      ? body.ids.map((v: unknown) => String(v)).filter(Boolean)
      : [];
    if (ids.length === 0) {
      return NextResponse.json(
        { error: "Select at least one queued email to delete." },
        { status: 400 }
      );
    }
    const { error } = await admin.from("email_queue").delete().in("id", ids);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true, deletedCount: ids.length });
  }

  if (action === "delete_all") {
    const { error } = await admin
      .from("email_queue")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
