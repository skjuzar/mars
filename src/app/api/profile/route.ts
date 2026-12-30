import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailSchema, normalizePhone, phoneSchema } from "@/lib/validation";

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const itsNumber = String(body.its_number || "").trim();

  const canEdit =
    ctx.role === "super_admin" ||
    ctx.familyMembers.some((m) => m.its_number === itsNumber);

  if (!canEdit) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const allowedFields = [
    "street_name",
    "apt_unit_no",
    "city",
    "state",
    "zip_code",
    "latitude",
    "longitude",
    "chair",
    "guest",
  ];

  const updatePayload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const field of allowedFields) {
    if (field === "guest" && ctx.role !== "admin" && ctx.role !== "super_admin") {
      continue;
    }
    if (body[field] !== undefined) {
      updatePayload[field] = body[field];
    }
  }

  const { error } = await admin
    .from("member_profiles")
    .update(updatePayload)
    .eq("its_number", itsNumber);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

export async function POST(request: NextRequest) {
  // Add or set default contact (email/phone) with strict validation
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const itsNumber = String(body.its_number || "").trim();
  const action = String(body.action || "add"); // 'add' | 'set_default' | 'delete'

  const canEdit =
    ctx.role === "super_admin" ||
    ctx.familyMembers.some((m) => m.its_number === itsNumber);

  if (!canEdit) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();

  const { data: secSetting } = await admin
    .from("app_settings")
    .select("setting_value")
    .eq("setting_key", "allow_secondary_contacts")
    .maybeSingle();

  const allowSecondary =
    secSetting === null || secSetting === undefined
      ? true
      : Boolean(secSetting.setting_value);

  if (!allowSecondary && ctx.role !== "super_admin" && action !== "edit") {
    return NextResponse.json(
      {
        error:
          "Secondary email and phone maintenance is currently disabled by Super Admin.",
      },
      { status: 403 }
    );
  }

  if (action === "edit") {
    const contactId = String(body.contact_id || "").trim();
    const contactType = body.contact_type as "email" | "phone";
    let contactValue = String(body.contact_value || "").trim();

    if (contactType === "email") {
      const parsed = emailSchema.safeParse(contactValue);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.errors[0].message },
          { status: 400 }
        );
      }
      contactValue = parsed.data;
    } else if (contactType === "phone") {
      const parsed = phoneSchema.safeParse(contactValue);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.errors[0].message },
          { status: 400 }
        );
      }
      contactValue = normalizePhone(contactValue);
    } else {
      return NextResponse.json({ error: "Invalid contact type" }, { status: 400 });
    }

    if (contactId) {
      const { error } = await admin
        .from("member_contacts")
        .update({ contact_value: contactValue })
        .eq("id", contactId)
        .eq("its_number", itsNumber)
        .eq("contact_type", contactType);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ success: true });
    }

    // No contact_id provided (e.g. member had no default contact yet): insert as default
    await admin
      .from("member_contacts")
      .update({ is_default: false })
      .eq("its_number", itsNumber)
      .eq("contact_type", contactType);

    const { data, error } = await admin
      .from("member_contacts")
      .insert({
        its_number: itsNumber,
        contact_type: contactType,
        contact_value: contactValue,
        is_default: true,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true, contact: data });
  }

  if (action === "set_default") {
    const contactId = String(body.contact_id || "");
    const contactType = String(body.contact_type || "");
    await admin
      .from("member_contacts")
      .update({ is_default: false })
      .eq("its_number", itsNumber)
      .eq("contact_type", contactType);

    const { error } = await admin
      .from("member_contacts")
      .update({ is_default: true })
      .eq("id", contactId)
      .eq("its_number", itsNumber);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  if (action === "delete") {
    const contactId = String(body.contact_id || "");
    const { error } = await admin
      .from("member_contacts")
      .delete()
      .eq("id", contactId)
      .eq("its_number", itsNumber);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  // Add new contact
  const contactType = body.contact_type as "email" | "phone";
  let contactValue = String(body.contact_value || "").trim();

  if (contactType === "email") {
    const parsed = emailSchema.safeParse(contactValue);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.errors[0].message }, { status: 400 });
    }
    contactValue = parsed.data;
  } else if (contactType === "phone") {
    const parsed = phoneSchema.safeParse(contactValue);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.errors[0].message }, { status: 400 });
    }
    contactValue = normalizePhone(contactValue);
  } else {
    return NextResponse.json({ error: "Invalid contact type" }, { status: 400 });
  }

  const isDefault = Boolean(body.is_default);
  if (isDefault) {
    await admin
      .from("member_contacts")
      .update({ is_default: false })
      .eq("its_number", itsNumber)
      .eq("contact_type", contactType);
  }

  const { data, error } = await admin
    .from("member_contacts")
    .insert({
      its_number: itsNumber,
      contact_type: contactType,
      contact_value: contactValue,
      is_default: isDefault,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ contact: data });
}
