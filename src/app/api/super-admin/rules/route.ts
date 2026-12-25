import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("seating_rules")
    .select("*")
    .order("sequence_no", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ rules: data || [] });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can create rules." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const ruleName = String(body.rule_name || "").trim();
  if (!ruleName) {
    return NextResponse.json({ error: "Rule name is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("seating_rules")
    .insert({
      rule_name: ruleName,
      description: body.description ? String(body.description).trim() : null,
      rule_kind:
        body.rule_kind === "jaali_eligibility_by_age" ||
        body.rule_kind === "jaali_eligibility_by_profile" ||
        body.rule_kind === "jaali_eligibility_by_attendance"
          ? body.rule_kind
          : "custom",
      scope: body.scope === "hof_family" ? "hof_family" : "member",
      profile_field: String(body.profile_field || "riba"),
      operator: ["eq", "neq", "lte", "gte", "lt", "gt"].includes(body.operator)
        ? body.operator
        : "eq",
      compare_value: String(body.compare_value ?? "Y"),
      action: body.action === "allow_only" ? "allow_only" : "block",
      target_seat_types: Array.isArray(body.target_seat_types)
        ? body.target_seat_types
        : ["jaali"],
      sequence_no: Math.max(1, Number(body.sequence_no) || 100),
      stop_on_match: Boolean(body.stop_on_match),
      is_active: body.is_active !== false,
      created_by: ctx.user.email,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ rule: data });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can update rules." },
      { status: 403 }
    );
  }

  const body = await request.json();
  if (!body.id) {
    return NextResponse.json({ error: "Missing rule id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const updateFields: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  const keys = [
    "rule_name",
    "description",
    "scope",
    "profile_field",
    "operator",
    "compare_value",
    "action",
    "target_seat_types",
    "sequence_no",
    "stop_on_match",
    "is_active",
  ];
  for (const k of keys) {
    if (body[k] !== undefined) {
      updateFields[k] = body[k];
    }
  }

  const { data, error } = await admin
    .from("seating_rules")
    .update(updateFields)
    .eq("id", body.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ rule: data });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can delete rules." },
      { status: 403 }
    );
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("seating_rules").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
