import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import type { EmailTriggerType } from "@/types/database";

const VALID_TRIGGERS: EmailTriggerType[] = [
  "signup_confirmation",
  "cohost_joined",
  "cohost_cancelled",
  "event_created_announcement",
  "signup_email_verification",
  "signup_approved",
  "signup_rejected",
  "sherullah_phase1_reminder",
  "sherullah_phase1_confirmation",
  "sherullah_phase2_open",
  "sherullah_waitlist_seat_assigned",
  "sherullah_noshow_hadiya_thanks",
  "sherullah_phase3_seat_published",
];

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("email_templates")
    .select("*")
    .order("trigger_type", { ascending: true })
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ templates: data || [] });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const body = await request.json();
  const triggerType = body.trigger_type as EmailTriggerType;
  if (!VALID_TRIGGERS.includes(triggerType)) {
    return NextResponse.json({ error: "Invalid trigger_type" }, { status: 400 });
  }
  if (!body.template_name || !body.subject_template || !body.body_template) {
    return NextResponse.json(
      { error: "template_name, subject_template, and body_template are required" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const isDefault = Boolean(body.is_default);

  if (isDefault) {
    await admin
      .from("email_templates")
      .update({ is_default: false })
      .eq("trigger_type", triggerType);
  }

  const { data, error } = await admin
    .from("email_templates")
    .insert({
      template_name: String(body.template_name).trim(),
      trigger_type: triggerType,
      subject_template: String(body.subject_template),
      body_template: String(body.body_template),
      is_default: isDefault,
      is_active: body.is_active !== false,
      updated_by: ctx.user.email,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ template: data });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const body = await request.json();
  if (!body.id) {
    return NextResponse.json({ error: "Missing template id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("email_templates")
    .select("trigger_type")
    .eq("id", body.id)
    .single();

  const triggerType = (body.trigger_type || existing?.trigger_type) as EmailTriggerType;
  if (body.is_default === true && triggerType) {
    await admin
      .from("email_templates")
      .update({ is_default: false })
      .eq("trigger_type", triggerType);
  }

  const updateFields: Record<string, unknown> = {
    updated_by: ctx.user.email,
    updated_at: new Date().toISOString(),
  };
  if (body.template_name !== undefined)
    updateFields.template_name = String(body.template_name).trim();
  if (body.trigger_type !== undefined) updateFields.trigger_type = body.trigger_type;
  if (body.subject_template !== undefined)
    updateFields.subject_template = String(body.subject_template);
  if (body.body_template !== undefined)
    updateFields.body_template = String(body.body_template);
  if (body.is_default !== undefined) updateFields.is_default = Boolean(body.is_default);
  if (body.is_active !== undefined) updateFields.is_active = Boolean(body.is_active);

  const { data, error } = await admin
    .from("email_templates")
    .update(updateFields)
    .eq("id", body.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ template: data });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("email_templates").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
