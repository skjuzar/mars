-- Seed Jaali Eligibility by Attendance rule

ALTER TABLE seating_rules
  DROP CONSTRAINT IF EXISTS seating_rules_rule_kind_check;

ALTER TABLE seating_rules
  ADD CONSTRAINT seating_rules_rule_kind_check CHECK (
    rule_kind IN (
      'custom',
      'jaali_eligibility_by_age',
      'jaali_eligibility_by_profile',
      'jaali_eligibility_by_attendance'
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_seating_rules_jaali_attendance_unique
  ON seating_rules(rule_kind)
  WHERE rule_kind = 'jaali_eligibility_by_attendance';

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
  sequence_no,
  stop_on_match,
  is_active
)
VALUES (
  'Jaali Eligibility by Attendance',
  'Blocks Jaali if Daily = N AND Weekend Only = N (i.e. attending only Layali Fadhela and/or Lailat-ul Qadr).',
  'jaali_eligibility_by_attendance',
  'member',
  'attending',
  'eq',
  'N',
  'block',
  ARRAY['jaali']::TEXT[],
  30,
  FALSE,
  TRUE
)
ON CONFLICT DO NOTHING;
