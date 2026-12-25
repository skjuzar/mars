-- 021: Seat Master Collections (group multiple Seat Master versions into reusable Seat Masters)

CREATE TABLE IF NOT EXISTS seat_master_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seat_master_collection_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id UUID NOT NULL REFERENCES seat_master_collections(id) ON DELETE CASCADE,
  version_id UUID NOT NULL REFERENCES seat_master_versions(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (collection_id, version_id)
);

ALTER TABLE event_days_slots
  ADD COLUMN IF NOT EXISTS seat_master_collection_id UUID REFERENCES seat_master_collections(id) ON DELETE SET NULL;

ALTER TABLE seat_master_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE seat_master_collection_items ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'seat_master_collections' AND policyname = 'Authenticated read seat_master_collections'
  ) THEN
    CREATE POLICY "Authenticated read seat_master_collections"
      ON seat_master_collections FOR SELECT TO authenticated USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'seat_master_collection_items' AND policyname = 'Authenticated read seat_master_collection_items'
  ) THEN
    CREATE POLICY "Authenticated read seat_master_collection_items"
      ON seat_master_collection_items FOR SELECT TO authenticated USING (true);
  END IF;
END $$;
