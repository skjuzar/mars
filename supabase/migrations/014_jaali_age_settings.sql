-- Seed configurable age thresholds for Jaali Eligibility by Age
INSERT INTO app_settings (setting_key, setting_value)
VALUES
  ('jaali_child_max_age', '6'::jsonb),
  ('jaali_adult_min_age', '18'::jsonb),
  ('jaali_adult_max_age', '60'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
