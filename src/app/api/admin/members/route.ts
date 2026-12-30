import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { ALL_ADMIN_PERMISSION_KEYS, hasPermission } from "@/lib/permissions";
import {
  calculateAgeFromYob,
  emailSchema,
  normalizePhone,
  phoneSchema,
} from "@/lib/validation";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (
    !ctx ||
    !hasPermission(ctx.role, ctx.adminAccessMode, ctx.adminPermissions, "admin:members")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("member_profiles")
    .select("*, contacts:member_contacts(*)")
    .order("last_name", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const members = (data || []).map((m) => ({
    ...m,
    age: calculateAgeFromYob(m.yob),
  }));

  return NextResponse.json({ members });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can edit member records." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const itsNumber = String(body.its_number || "");
  if (!itsNumber) {
    return NextResponse.json({ error: "Missing its_number" }, { status: 400 });
  }

  // Only Super Admin can promote/demote super_admin role
  if (body.role === "super_admin" && ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can assign the Super Admin role." },
      { status: 403 }
    );
  }

  // Validate optional default_email & default_phone before writing
  let validEmail: string | null = null;
  if (body.default_email !== undefined && String(body.default_email).trim() !== "") {
    const parsedEmail = emailSchema.safeParse(String(body.default_email));
    if (!parsedEmail.success) {
      return NextResponse.json(
        { error: parsedEmail.error.errors[0].message },
        { status: 400 }
      );
    }
    validEmail = parsedEmail.data;
  }

  let validPhone: string | null = null;
  if (body.default_phone !== undefined && String(body.default_phone).trim() !== "") {
    const parsedPhone = phoneSchema.safeParse(String(body.default_phone));
    if (!parsedPhone.success) {
      return NextResponse.json(
        { error: parsedPhone.error.errors[0].message },
        { status: 400 }
      );
    }
    validPhone = normalizePhone(String(body.default_phone));
  }

  const sanitizedAccessMode =
    body.admin_access_mode === "custom" ? "custom" : "full";
  const sanitizedPermissions = Array.isArray(body.admin_permissions)
    ? Array.from(
        new Set(
          body.admin_permissions
            .map((p: unknown) => String(p))
            .filter((p: string) => ALL_ADMIN_PERMISSION_KEYS.has(p))
        )
      )
    : undefined;

  const admin = createAdminClient();
  const { error } = await admin
    .from("member_profiles")
    .update({
      hof_id:
        body.hof_id !== undefined
          ? String(body.hof_id || "").trim() || undefined
          : undefined,
      title:
        body.title !== undefined
          ? String(body.title || "").trim() || null
          : undefined,
      first_name: body.first_name,
      last_name: body.last_name,
      yob: body.yob ? Number(body.yob) : undefined,
      chair: body.chair,
      guest: body.guest,
      is_vip: body.is_vip,
      riba:
        body.riba !== undefined
          ? String(body.riba || "").trim().toUpperCase() === "Y"
            ? "Y"
            : null
          : undefined,
      org: body.org,
      city: body.city,
      role: body.role,
      ...(body.admin_access_mode !== undefined
        ? { admin_access_mode: sanitizedAccessMode }
        : {}),
      ...(sanitizedPermissions !== undefined
        ? { admin_permissions: sanitizedPermissions }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("its_number", itsNumber);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Update or insert default email/phone in member_contacts
  const { data: existingContacts } = await admin
    .from("member_contacts")
    .select("id, contact_type, contact_value")
    .eq("its_number", itsNumber);

  if (validEmail) {
    await admin
      .from("member_contacts")
      .update({ is_default: false })
      .eq("its_number", itsNumber)
      .eq("contact_type", "email");

    const match = (existingContacts || []).find(
      (c) =>
        c.contact_type === "email" &&
        c.contact_value.toLowerCase() === validEmail
    );
    if (match) {
      await admin
        .from("member_contacts")
        .update({ is_default: true })
        .eq("id", match.id);
    } else {
      await admin.from("member_contacts").insert({
        its_number: itsNumber,
        contact_type: "email",
        contact_value: validEmail,
        is_default: true,
      });
    }
  }

  if (validPhone) {
    await admin
      .from("member_contacts")
      .update({ is_default: false })
      .eq("its_number", itsNumber)
      .eq("contact_type", "phone");

    const match = (existingContacts || []).find(
      (c) => c.contact_type === "phone" && c.contact_value === validPhone
    );
    if (match) {
      await admin
        .from("member_contacts")
        .update({ is_default: true })
        .eq("id", match.id);
    } else {
      await admin.from("member_contacts").insert({
        its_number: itsNumber,
        contact_type: "phone",
        contact_value: validPhone,
        is_default: true,
      });
    }
  }

  await logAuditEvent(admin, {
    actorEmail: ctx.user.email || "unknown",
    action: "edit_member",
    targetType: "member_profiles",
    targetId: itsNumber,
    details: {
      hof_id: body.hof_id,
      title: body.title,
      role: body.role,
      admin_access_mode: body.admin_access_mode,
      admin_permissions: sanitizedPermissions,
      chair: body.chair,
      guest: body.guest,
      is_vip: body.is_vip,
      riba: body.riba,
    },
  });

  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can delete member records." },
      { status: 403 }
    );
  }

  const itsNumber = request.nextUrl.searchParams.get("itsNumber");
  if (!itsNumber) {
    return NextResponse.json({ error: "Missing itsNumber" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("member_profiles")
    .delete()
    .eq("its_number", itsNumber);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await logAuditEvent(admin, {
    actorEmail: ctx.user.email || "unknown",
    action: "delete_member",
    targetType: "member_profiles",
    targetId: itsNumber,
  });

  return NextResponse.json({ success: true });
}
