import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tableKey = (request.nextUrl.searchParams.get("tableKey") || "").trim();
  if (!tableKey) {
    return NextResponse.json({ error: "tableKey is required" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("user_table_preferences")
    .select("column_order, hidden_columns")
    .eq("user_id", ctx.user.id)
    .eq("table_key", tableKey)
    .maybeSingle();

  if (error) {
    return NextResponse.json({
      columnOrder: [],
      hiddenColumns: [],
      migrationPending: true,
    });
  }

  return NextResponse.json({
    columnOrder: Array.isArray(data?.column_order) ? data.column_order : [],
    hiddenColumns: Array.isArray(data?.hidden_columns) ? data.hidden_columns : [],
  });
}

export async function PUT(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const tableKey = String(body.tableKey || "").trim();
  const columnOrder = Array.isArray(body.columnOrder)
    ? body.columnOrder.map((v: unknown) => String(v)).filter(Boolean)
    : [];
  const hiddenColumns = Array.isArray(body.hiddenColumns)
    ? body.hiddenColumns.map((v: unknown) => String(v)).filter(Boolean)
    : [];

  if (!tableKey) {
    return NextResponse.json({ error: "tableKey is required" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from("user_table_preferences").upsert(
    {
      user_id: ctx.user.id,
      table_key: tableKey,
      column_order: columnOrder,
      hidden_columns: hiddenColumns,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,table_key" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
