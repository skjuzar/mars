-- Rule Sets (Top Hierarchy) + Event Slot Rule Set Assignment + Seed Jaali Eligibility Rule Set

CREATE TABLE IF NOT EXISTS rule_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_set_name TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rule_set_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_set_id UUID NOT NULL REFERENCES rule_sets(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES seating_rules(id) ON DELETE CASCADE,
  sequence_no INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(rule_set_id, rule_id)
);

CREATE TABLE IF NOT EXISTS event_slot_rule_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id UUID NOT NULL REFERENCES event_days_slots(id) ON DELETE CASCADE,
  rule_set_id UUID NOT NULL REFERENCES rule_sets(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(slot_id, rule_set_id)
);

ALTER TABLE rule_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule_set_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_slot_rule_sets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read rule_sets" ON rule_sets;
CREATE POLICY "Authenticated read rule_sets" ON rule_sets
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Super Admin manage rule_sets" ON rule_sets;
CREATE POLICY "Super Admin manage rule_sets" ON rule_sets
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Authenticated read rule_set_items" ON rule_set_items;
CREATE POLICY "Authenticated read rule_set_items" ON rule_set_items
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Super Admin manage rule_set_items" ON rule_set_items;
CREATE POLICY "Super Admin manage rule_set_items" ON rule_set_items
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Authenticated read event_slot_rule_sets" ON event_slot_rule_sets;
CREATE POLICY "Authenticated read event_slot_rule_sets" ON event_slot_rule_sets
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Super Admin manage event_slot_rule_sets" ON event_slot_rule_sets;
CREATE POLICY "Super Admin manage event_slot_rule_sets" ON event_slot_rule_sets
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

-- Seed Jaali Eligibility Rule Set (idempotent)
CREATE UNIQUE INDEX IF NOT EXISTS idx_rule_sets_name_unique
  ON rule_sets(rule_set_name);

INSERT INTO rule_sets (rule_set_name, description, is_active)
VALUES (
  'Jaali Eligibility Rule Set',
  'Executes all Jaali eligibility checks in sequence: Profile Parameters (10) -> Age (20) -> Attendance (30).',
  TRUE
)
ON CONFLICT (rule_set_name) DO NOTHING;

INSERT INTO rule_set_items (rule_set_id, rule_id, sequence_no)
SELECT rs.id, r.id,
  CASE r.rule_kind
    WHEN 'jaali_eligibility_by_profile' THEN 10
    WHEN 'jaali_eligibility_by_age' THEN 20
    WHEN 'jaali_eligibility_by_attendance' THEN 30
    ELSE 100
  END
FROM rule_sets rs
JOIN seating_rules r ON r.rule_kind IN (
  'jaali_eligibility_by_profile',
  'jaali_eligibility_by_age',
  'jaali_eligibility_by_attendance'
)
WHERE rs.rule_set_name = 'Jaali Eligibility Rule Set'
ON CONFLICT (rule_set_id, rule_id) DO NOTHING;
