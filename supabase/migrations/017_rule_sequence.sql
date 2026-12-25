-- Add Execution Sequence # and Stop on Match to seating_rules

ALTER TABLE seating_rules
  ADD COLUMN IF NOT EXISTS sequence_no INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS stop_on_match BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE seating_rules
SET sequence_no = 10
WHERE rule_kind = 'jaali_eligibility_by_profile';

UPDATE seating_rules
SET sequence_no = 20
WHERE rule_kind = 'jaali_eligibility_by_age';
