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
    .from("seat_master_collections")
    .select(
      "*, items:seat_master_collection_items(id, collection_id, version_id, sort_order, version:seat_master_versions(*))"
    )
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const collections = (data || []).map((c) => ({
    ...c,
    items: (c.items || []).sort(
      (a: { sort_order: number }, b: { sort_order: number }) =>
        a.sort_order - b.sort_order
    ),
  }));

  return NextResponse.json({ collections });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can manage Seat Master collections." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const collectionName = String(body.collection_name || "").trim();
  const versionIds: string[] = Array.isArray(body.version_ids)
    ? body.version_ids.map(String).filter(Boolean)
    : [];

  if (!collectionName) {
    return NextResponse.json(
      { error: "Collection name is required." },
      { status: 400 }
    );
  }
  if (versionIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one Seat Master layout/version." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: collection, error } = await admin
    .from("seat_master_collections")
    .insert({
      collection_name: collectionName,
      description: body.description ? String(body.description).trim() : null,
      is_active: body.is_active !== false,
      created_by: ctx.user.id,
    })
    .select()
    .single();

  if (error || !collection) {
    return NextResponse.json(
      { error: error?.message || "Failed to create collection" },
      { status: 400 }
    );
  }

  const items = versionIds.map((vid, idx) => ({
    collection_id: collection.id,
    version_id: vid,
    sort_order: idx,
  }));
  const { error: itemErr } = await admin
    .from("seat_master_collection_items")
    .insert(items);

  if (itemErr) {
    return NextResponse.json({ error: itemErr.message }, { status: 400 });
  }

  return NextResponse.json({ collection }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can update Seat Master collections." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const id = String(body.id || "");
  if (!id) {
    return NextResponse.json({ error: "Missing collection id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const updates: Record<string, unknown> = {};
  if (body.collection_name !== undefined) {
    updates.collection_name = String(body.collection_name).trim();
  }
  if (body.description !== undefined) {
    updates.description = body.description ? String(body.description).trim() : null;
  }
  if (body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }

  if (Object.keys(updates).length > 0) {
    const { error } = await admin
      .from("seat_master_collections")
      .update(updates)
      .eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
  }

  if (Array.isArray(body.version_ids)) {
    const versionIds: string[] = body.version_ids.map(String).filter(Boolean);
    await admin
      .from("seat_master_collection_items")
      .delete()
      .eq("collection_id", id);
    if (versionIds.length > 0) {
      const items = versionIds.map((vid, idx) => ({
        collection_id: id,
        version_id: vid,
        sort_order: idx,
      }));
      const { error: itemErr } = await admin
        .from("seat_master_collection_items")
        .insert(items);
      if (itemErr) {
        return NextResponse.json({ error: itemErr.message }, { status: 400 });
      }
    }
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can delete Seat Master collections." },
      { status: 403 }
    );
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("seat_master_collections")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
