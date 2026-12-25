import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTransactionalEmail } from "@/lib/email";
import {
  renderTemplateString,
  resolveEmailTemplate,
  templateTextToHtml,
} from "@/lib/email-templates";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("pending_signups")
    .select(
      "*, member:member_profiles(its_number, first_name, last_name, hof_id, role)"
    )
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ pending: data || [] });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const body = await request.json();
  const id = String(body.id || "");
  const action = body.action === "approve" ? "approve" : body.action === "reject" ? "reject" : null;

  if (!id || !action) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: pending } = await admin
    .from("pending_signups")
    .select("*")
    .eq("id", id)
    .eq("status", "pending")
    .single();

  if (!pending) {
    return NextResponse.json({ error: "Pending sign-up not found" }, { status: 404 });
  }

  if (action === "approve") {
    // 1. Unban auth user
    const { error: unbanErr } = await admin.auth.admin.updateUserById(
      pending.auth_user_id,
      { ban_duration: "none" }
    );
    if (unbanErr) {
      return NextResponse.json({ error: unbanErr.message }, { status: 400 });
    }

    // 2. Link member profile (only if still unclaimed)
    await admin
      .from("member_profiles")
      .update({ auth_user_id: pending.auth_user_id })
      .eq("its_number", pending.its_number)
      .is("auth_user_id", null);

    // 3. Add email to member_contacts if not already present
    const { data: existingContact } = await admin
      .from("member_contacts")
      .select("id")
      .eq("its_number", pending.its_number)
      .eq("contact_type", "email")
      .ilike("contact_value", pending.email)
      .maybeSingle();

    if (!existingContact) {
      await admin.from("member_contacts").insert({
        its_number: pending.its_number,
        contact_type: "email",
        contact_value: pending.email,
        is_default: false,
      });
    }

    await admin
      .from("pending_signups")
      .update({
        status: "approved",
        reviewed_by: ctx.user.email,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id);

    const { data: memberRow } = await admin
      .from("member_profiles")
      .select("first_name, last_name")
      .eq("its_number", pending.its_number)
      .maybeSingle();

    const memberName = memberRow
      ? `${memberRow.first_name} ${memberRow.last_name}`
      : `ITS ${pending.its_number}`;
    const loginUrl = `${request.nextUrl.origin}/login`;

    const approvedTmpl = await resolveEmailTemplate(null, "signup_approved");
    const approvedVars = {
      member_name: memberName,
      its_number: pending.its_number,
      login_url: loginUrl,
    };

    await sendTransactionalEmail({
      toEmail: pending.email,
      toName: memberName,
      subject: renderTemplateString(approvedTmpl.subject_template, approvedVars),
      htmlContent: templateTextToHtml(
        renderTemplateString(approvedTmpl.body_template, approvedVars)
      ),
    });

    return NextResponse.json({ success: true });
  }

  // Reject: delete disabled auth user and mark rejected
  await admin.auth.admin.deleteUser(pending.auth_user_id);
  await admin
    .from("pending_signups")
    .update({
      status: "rejected",
      reviewed_by: ctx.user.email,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id);

  const rejectedTmpl = await resolveEmailTemplate(null, "signup_rejected");
  const rejectedVars = {
    its_number: pending.its_number,
  };
  await sendTransactionalEmail({
    toEmail: pending.email,
    subject: renderTemplateString(rejectedTmpl.subject_template, rejectedVars),
    htmlContent: templateTextToHtml(
      renderTemplateString(rejectedTmpl.body_template, rejectedVars)
    ),
  });

  return NextResponse.json({ success: true });
}
