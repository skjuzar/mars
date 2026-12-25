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
    .from("seat_master_versions")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ versions: data || [] });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can manage Seat Master versions." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const admin = createAdminClient();
  const versionName = String(body.version_name || "").trim();
  if (!versionName) {
    return NextResponse.json(
      { error: "Version name is required." },
      { status: 400 }
    );
  }

  const { data: version, error } = await admin
    .from("seat_master_versions")
    .insert({
      version_name: versionName,
      description: body.description ? String(body.description).trim() : null,
      is_active: body.is_active !== false,
      created_by: ctx.user.email,
    })
    .select()
    .single();

  if (error || !version) {
    return NextResponse.json(
      { error: error?.message || "Failed to create version" },
      { status: 400 }
    );
  }

  // Clone zones and seats if source_version_id is provided
  if (body.action === "clone" && body.source_version_id) {
    const { data: sourceZones } = await admin
      .from("seat_zones")
      .select("*, seats(*)")
      .eq("version_id", body.source_version_id)
      .order("created_at", { ascending: true });

    for (const sz of sourceZones || []) {
      const { data: newZone } = await admin
        .from("seat_zones")
        .insert({
          version_id: version.id,
          zone_name: sz.zone_name,
          zone_type: sz.zone_type,
          floor_name: sz.floor_name || "Floor 1",
          row_band: sz.row_band || 1,
          position: sz.position || "full",
          start_row: sz.start_row || 1,
          seat_prefix: sz.seat_prefix || null,
          walkway_gap: sz.walkway_gap !== false,
          layout_rows: sz.layout_rows,
          layout_cols: sz.layout_cols,
        })
        .select()
        .single();

      if (newZone && Array.isArray(sz.seats) && sz.seats.length > 0) {
        const copiedSeats = sz.seats.map((s: Record<string, unknown>) => ({
          zone_id: newZone.id,
          row_label: s.row_label,
          seat_number: s.seat_number,
          grid_x: s.grid_x,
          grid_y: s.grid_y,
          seat_type: s.seat_type,
          vip_its_number: s.vip_its_number || null,
        }));
        await admin.from("seats").insert(copiedSeats);
      }
    }
  }

  return NextResponse.json({ version });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can update Seat Master versions." },
      { status: 403 }
    );
  }

  const body = await request.json();
  if (!body.id) {
    return NextResponse.json({ error: "Missing version id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const updateFields: Record<string, unknown> = {};
  if (body.version_name !== undefined) {
    updateFields.version_name = String(body.version_name).trim();
  }
  if (body.description !== undefined) {
    updateFields.description = body.description ? String(body.description).trim() : null;
  }
  if (body.is_active !== undefined) {
    updateFields.is_active = Boolean(body.is_active);
  }

  const { data, error } = await admin
    .from("seat_master_versions")
    .update(updateFields)
    .eq("id", body.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ version: data });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can delete Seat Master versions." },
      { status: 403 }
    );
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("seat_master_versions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
