-- Seat Master Versioning, Multi-Floor Left/Middle/Right Layouts, Per-Seat Types, and Day/Slot Assignment

CREATE TABLE IF NOT EXISTS seat_master_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_name TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE seat_master_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read seat_master_versions" ON seat_master_versions;
CREATE POLICY "Authenticated read seat_master_versions" ON seat_master_versions
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Super Admin manage seat_master_versions" ON seat_master_versions;
CREATE POLICY "Super Admin manage seat_master_versions" ON seat_master_versions
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

-- Allow seat_zones to belong to a seat_master_version (instead of requiring event_id)
ALTER TABLE seat_zones
  ALTER COLUMN event_id DROP NOT NULL;

ALTER TABLE seat_zones
  ADD COLUMN IF NOT EXISTS version_id UUID REFERENCES seat_master_versions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS floor_name TEXT NOT NULL DEFAULT 'Floor 1',
  ADD COLUMN IF NOT EXISTS row_band INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS position TEXT NOT NULL DEFAULT 'full'
    CHECK (position IN ('left', 'middle', 'right', 'full')),
  ADD COLUMN IF NOT EXISTS start_row INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS seat_prefix TEXT,
  ADD COLUMN IF NOT EXISTS walkway_gap BOOLEAN NOT NULL DEFAULT TRUE;

-- Expand seats.seat_type to support General, Jaali, Chair, +Child, Child, VIP, Aisle, Blocked
ALTER TABLE seats
  DROP CONSTRAINT IF EXISTS seats_seat_type_check;

ALTER TABLE seats
  ADD CONSTRAINT seats_seat_type_check CHECK (
    seat_type IN (
      'general',
      'jaali',
      'chair',
      'plus_child',
      'child',
      'vip',
      'aisle',
      'blocked',
      'standard'
    )
  );

-- Add Day/Slot-level Seat Master toggle & version assignment
ALTER TABLE event_days_slots
  ADD COLUMN IF NOT EXISTS seat_master_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS seat_master_version_id UUID REFERENCES seat_master_versions(id) ON DELETE SET NULL;
