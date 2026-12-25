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
    .from("rule_sets")
    .select("*, items:rule_set_items(*, rule:seating_rules(*))")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const ruleSets = (data || []).map((rs) => ({
    ...rs,
    items: (rs.items || []).sort(
      (a: { sequence_no: number }, b: { sequence_no: number }) =>
        a.sequence_no - b.sequence_no
    ),
  }));

  return NextResponse.json({ ruleSets });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can create Rule Sets." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const name = String(body.rule_set_name || "").trim();
  if (!name) {
    return NextResponse.json(
      { error: "Rule Set name is required." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: ruleSet, error } = await admin
    .from("rule_sets")
    .insert({
      rule_set_name: name,
      description: body.description ? String(body.description).trim() : null,
      is_active: body.is_active !== false,
      created_by: ctx.user.email,
    })
    .select()
    .single();

  if (error || !ruleSet) {
    return NextResponse.json(
      { error: error?.message || "Failed to create Rule Set" },
      { status: 400 }
    );
  }

  if (Array.isArray(body.items) && body.items.length > 0) {
    const itemsPayload = body.items
      .filter((it: { rule_id?: string }) => Boolean(it.rule_id))
      .map((it: { rule_id: string; sequence_no?: number }) => ({
        rule_set_id: ruleSet.id,
        rule_id: it.rule_id,
        sequence_no: Math.max(1, Number(it.sequence_no) || 100),
      }));
    if (itemsPayload.length > 0) {
      await admin.from("rule_set_items").insert(itemsPayload);
    }
  }

  return NextResponse.json({ ruleSet });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can update Rule Sets." },
      { status: 403 }
    );
  }

  const body = await request.json();
  if (!body.id) {
    return NextResponse.json({ error: "Missing rule set id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const updateFields: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (body.rule_set_name !== undefined) {
    updateFields.rule_set_name = String(body.rule_set_name).trim();
  }
  if (body.description !== undefined) {
    updateFields.description = body.description ? String(body.description).trim() : null;
  }
  if (body.is_active !== undefined) {
    updateFields.is_active = Boolean(body.is_active);
  }

  const { error } = await admin
    .from("rule_sets")
    .update(updateFields)
    .eq("id", body.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (Array.isArray(body.items)) {
    await admin.from("rule_set_items").delete().eq("rule_set_id", body.id);
    const itemsPayload = body.items
      .filter((it: { rule_id?: string }) => Boolean(it.rule_id))
      .map((it: { rule_id: string; sequence_no?: number }) => ({
        rule_set_id: body.id,
        rule_id: it.rule_id,
        sequence_no: Math.max(1, Number(it.sequence_no) || 100),
      }));
    if (itemsPayload.length > 0) {
      await admin.from("rule_set_items").insert(itemsPayload);
    }
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can delete Rule Sets." },
      { status: 403 }
    );
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("rule_sets").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
