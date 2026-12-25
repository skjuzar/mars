-- Rule Engine: seating_rules + event_slot_seating_rules + seed Jaali Eligibility by Age

CREATE TABLE IF NOT EXISTS seating_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_name TEXT NOT NULL,
  description TEXT,
  rule_kind TEXT NOT NULL DEFAULT 'custom'
    CHECK (rule_kind IN ('custom', 'jaali_eligibility_by_age')),
  scope TEXT NOT NULL DEFAULT 'member'
    CHECK (scope IN ('member', 'hof_family')),
  profile_field TEXT NOT NULL DEFAULT 'riba',
  operator TEXT NOT NULL DEFAULT 'eq'
    CHECK (operator IN ('eq', 'neq', 'lte', 'gte', 'lt', 'gt')),
  compare_value TEXT NOT NULL DEFAULT 'Y',
  action TEXT NOT NULL DEFAULT 'block'
    CHECK (action IN ('allow_only', 'block')),
  target_seat_types TEXT[] NOT NULL DEFAULT ARRAY['jaali']::TEXT[],
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_slot_seating_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id UUID NOT NULL REFERENCES event_days_slots(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES seating_rules(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(slot_id, rule_id)
);

ALTER TABLE seating_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_slot_seating_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read seating_rules" ON seating_rules;
CREATE POLICY "Authenticated read seating_rules" ON seating_rules
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Super Admin manage seating_rules" ON seating_rules;
CREATE POLICY "Super Admin manage seating_rules" ON seating_rules
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Authenticated read event_slot_seating_rules" ON event_slot_seating_rules;
CREATE POLICY "Authenticated read event_slot_seating_rules" ON event_slot_seating_rules
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Super Admin manage event_slot_seating_rules" ON event_slot_seating_rules;
CREATE POLICY "Super Admin manage event_slot_seating_rules" ON event_slot_seating_rules
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

-- Seed Jaali Eligibility by Age rule (idempotent)
CREATE UNIQUE INDEX IF NOT EXISTS idx_seating_rules_jaali_age_unique
  ON seating_rules(rule_kind)
  WHERE rule_kind = 'jaali_eligibility_by_age';

INSERT INTO seating_rules (
  rule_name,
  description,
  rule_kind,
  scope,
  profile_field,
  operator,
  compare_value,
  action,
  target_seat_types,
  is_active
)
VALUES (
  'Jaali Eligibility by Age',
  'If HOF ID has a child <= configured Child Max Age (default 6), marks children <= 13 and the oldest adult within the configured Adult Min–Max Age range (default 18–60, excluding >= 61) as Not Eligible for Jaali.',
  'jaali_eligibility_by_age',
  'hof_family',
  'age',
  'lte',
  '6',
  'block',
  ARRAY['jaali']::TEXT[],
  TRUE
)
ON CONFLICT DO NOTHING;
