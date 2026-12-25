-- Seed Jaali Eligibility by Profile Parameters rule and configurable Age <= 13 threshold

INSERT INTO app_settings (setting_key, setting_value)
VALUES ('jaali_profile_max_excluded_age', '13'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;

ALTER TABLE seating_rules
  DROP CONSTRAINT IF EXISTS seating_rules_rule_kind_check;

ALTER TABLE seating_rules
  ADD CONSTRAINT seating_rules_rule_kind_check CHECK (
    rule_kind IN (
      'custom',
      'jaali_eligibility_by_age',
      'jaali_eligibility_by_profile'
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_seating_rules_jaali_profile_unique
  ON seating_rules(rule_kind)
  WHERE rule_kind = 'jaali_eligibility_by_profile';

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
  'Jaali Eligibility by Profile Parameters',
  'Blocks Jaali if any member in HOF ID has Riba = Y, OR Member Guest = Y, OR Member Chair = Y, OR Member Age <= configured threshold (default 13).',
  'jaali_eligibility_by_profile',
  'hof_family',
  'riba',
  'eq',
  'Y',
  'block',
  ARRAY['jaali']::TEXT[],
  TRUE
)
ON CONFLICT DO NOTHING;
