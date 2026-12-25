import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export interface SlotSeatMasterRef {
  seat_master_version_id?: string | null;
  seat_master_collection_id?: string | null;
}

/**
 * Resolves the ordered list of seat_master_versions IDs for a single slot,
 * supporting both Seat Master Collections and legacy single versions.
 */
export async function resolveSlotVersionIds(
  admin: AdminClient,
  slot: SlotSeatMasterRef | null | undefined
): Promise<string[]> {
  if (!slot) return [];
  if (slot.seat_master_collection_id) {
    const { data } = await admin
      .from("seat_master_collection_items")
      .select("version_id")
      .eq("collection_id", slot.seat_master_collection_id)
      .order("sort_order", { ascending: true });
    return (data || []).map((r) => r.version_id).filter(Boolean);
  }
  if (slot.seat_master_version_id) {
    return [slot.seat_master_version_id];
  }
  return [];
}

/**
 * Batch-resolves version IDs for multiple slots at once.
 */
export async function resolveVersionIdsForSlots(
  admin: AdminClient,
  slots: Array<SlotSeatMasterRef & { id: string }>
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  const collectionIds = Array.from(
    new Set(
      slots
        .map((s) => s.seat_master_collection_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  const itemsByCollection = new Map<string, string[]>();
  if (collectionIds.length > 0) {
    const { data } = await admin
      .from("seat_master_collection_items")
      .select("collection_id, version_id, sort_order")
      .in("collection_id", collectionIds)
      .order("sort_order", { ascending: true });

    for (const row of data || []) {
      if (!itemsByCollection.has(row.collection_id)) {
        itemsByCollection.set(row.collection_id, []);
      }
      itemsByCollection.get(row.collection_id)!.push(row.version_id);
    }
  }

  for (const s of slots) {
    if (s.seat_master_collection_id) {
      result.set(s.id, itemsByCollection.get(s.seat_master_collection_id) || []);
    } else if (s.seat_master_version_id) {
      result.set(s.id, [s.seat_master_version_id]);
    } else {
      result.set(s.id, []);
    }
  }

  return result;
}
