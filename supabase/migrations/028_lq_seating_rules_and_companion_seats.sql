-- Lailat-ul Qadr (Phase 3) Multi-Zone Cascade Rules & Companion Child Seats

CREATE TABLE IF NOT EXISTS lq_companion_seats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  slot_id UUID NOT NULL REFERENCES event_days_slots(id) ON DELETE CASCADE,
  guardian_its_number TEXT NOT NULL REFERENCES member_profiles(its_number) ON DELETE CASCADE,
  seat_id UUID NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Child Seat',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (slot_id, seat_id)
);

CREATE INDEX IF NOT EXISTS idx_lq_companion_slot ON lq_companion_seats(slot_id);
CREATE INDEX IF NOT EXISTS idx_lq_companion_guardian ON lq_companion_seats(slot_id, guardian_its_number);

ALTER TABLE lq_companion_seats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage lq_companion_seats" ON lq_companion_seats;
CREATE POLICY "Admins manage lq_companion_seats" ON lq_companion_seats
  FOR ALL TO authenticated
  USING (get_my_role() IN ('admin', 'super_admin'))
  WITH CHECK (get_my_role() IN ('admin', 'super_admin'));

-- Extend phase3_seating_rules for multi-zone cascades, fill directions, and new condition types
ALTER TABLE phase3_seating_rules
  DROP CONSTRAINT IF EXISTS phase3_seating_rules_condition_type_check;
ALTER TABLE phase3_seating_rules
  ADD CONSTRAINT phase3_seating_rules_condition_type_check
  CHECK (condition_type IN (
    'vip', 'chair', 'chair_age_gte', 'plus_child', 'age_range',
    'title', 'hof_riba', 'general_age_gte', 'general', 'custom'
  ));

ALTER TABLE phase3_seating_rules
  ADD COLUMN IF NOT EXISTS zone_steps JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE phase3_seating_rules
  ADD COLUMN IF NOT EXISTS sort_order TEXT NOT NULL DEFAULT 'age_desc';

-- Seed additional LQ rules idempotently
INSERT INTO phase3_seating_rules (
  rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, zone_steps, sort_order, is_active
)
SELECT
  'Chair (Age >= 75)',
  20,
  'chair_age_gte',
  '{"min_age": 75}'::jsonb,
  'chair',
  'Masjid Sehen',
  '[{"zone_name": "Masjid Sehen", "fill_direction": "row_ltr", "seat_type": "chair"}]'::jsonb,
  'age_desc',
  TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'chair_age_gte');

-- Move standard Chair rule to priority 25 with Burhani -> Mohammedi -> Saifee cascade
UPDATE phase3_seating_rules
SET
  priority_no = 25,
  zone_steps = '[
    {"zone_name": "Burhani", "fill_direction": "row_ltr", "seat_type": "chair"},
    {"zone_name": "Mohammedi", "fill_direction": "row_ltr", "seat_type": "chair"},
    {"zone_name": "Saifee", "fill_direction": "row_ltr", "seat_type": "chair"}
  ]'::jsonb,
  sort_order = 'age_desc'
WHERE condition_type = 'chair' AND (zone_steps IS NULL OR zone_steps = '[]'::jsonb);

INSERT INTO phase3_seating_rules (
  rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, zone_steps, sort_order, is_active
)
SELECT
  'Title: Shaikh (S)',
  30,
  'title',
  '{"title": "S"}'::jsonb,
  'general',
  'Burhani',
  '[
    {"zone_name": "Burhani", "fill_direction": "col_down_ltr"},
    {"zone_name": "Mohammedi", "fill_direction": "row_ltr"}
  ]'::jsonb,
  'age_desc',
  TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM phase3_seating_rules
  WHERE condition_type = 'title' AND UPPER(COALESCE(condition_config->>'title', '')) = 'S'
);

INSERT INTO phase3_seating_rules (
  rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, zone_steps, sort_order, is_active
)
SELECT
  'Title: Mulla (M)',
  40,
  'title',
  '{"title": "M"}'::jsonb,
  'general',
  'Burhani',
  '[
    {"zone_name": "Burhani", "fill_direction": "col_down_ltr"},
    {"zone_name": "Mohammedi", "fill_direction": "col_down_ltr"},
    {"zone_name": "Saifee", "fill_direction": "col_down_rtl"}
  ]'::jsonb,
  'age_desc',
  TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM phase3_seating_rules
  WHERE condition_type = 'title' AND UPPER(COALESCE(condition_config->>'title', '')) = 'M'
);

INSERT INTO phase3_seating_rules (
  rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, zone_steps, sort_order, is_active
)
SELECT
  'Riba = Y (HOF)',
  50,
  'hof_riba',
  '{}'::jsonb,
  'general',
  'Mawaid Mardo',
  '[{"zone_name": "Mawaid Mardo", "fill_direction": "row_ltr"}]'::jsonb,
  'age_desc',
  TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'hof_riba');

UPDATE phase3_seating_rules
SET
  priority_no = 60,
  target_zone_name = 'Mawaid Behno',
  zone_steps = '[{"zone_name": "Mawaid Behno", "fill_direction": "row_ltr", "seat_type": "plus_child"}]'::jsonb,
  sort_order = 'hof_id_asc'
WHERE condition_type = 'plus_child' AND (zone_steps IS NULL OR zone_steps = '[]'::jsonb);

UPDATE phase3_seating_rules
SET
  priority_no = 70,
  target_zone_name = 'Masjid Sehen',
  zone_steps = '[{"zone_name": "Masjid Sehen", "fill_direction": "row_ltr", "seat_type": "child"}]'::jsonb,
  sort_order = 'age_asc'
WHERE condition_type = 'age_range' AND (zone_steps IS NULL OR zone_steps = '[]'::jsonb);

INSERT INTO phase3_seating_rules (
  rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, zone_steps, sort_order, is_active
)
SELECT
  'General (Age >= 65)',
  80,
  'general_age_gte',
  '{"min_age": 65}'::jsonb,
  'general',
  'Mawaid Mardo',
  '[
    {"zone_name": "Mawaid Mardo", "fill_direction": "row_ltr"},
    {"zone_name": "Mawaid Behno", "fill_direction": "row_ltr"}
  ]'::jsonb,
  'age_desc',
  TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'general_age_gte');

INSERT INTO phase3_seating_rules (
  rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, zone_steps, sort_order, is_active
)
SELECT
  'General (< 65)',
  90,
  'general',
  '{}'::jsonb,
  'general',
  'Mawaid Behno',
  '[
    {"zone_name": "Mawaid Behno", "fill_direction": "row_ltr"},
    {"zone_name": "Mawaid Mardo", "fill_direction": "row_ltr"}
  ]'::jsonb,
  'age_desc',
  TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'general');
