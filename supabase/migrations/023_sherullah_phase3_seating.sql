-- 023: Sherullah Phase 3 (Lailat-ul Qadr) Draft Seating, Rules, Config & Publish Email

ALTER TABLE event_signups
  ADD COLUMN IF NOT EXISTS seat_published BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS seat_pinned BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS phase3_seating_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_name TEXT NOT NULL,
  priority_no INTEGER NOT NULL DEFAULT 10,
  condition_type TEXT NOT NULL CHECK (
    condition_type IN ('vip', 'chair', 'plus_child', 'age_range', 'title', 'custom')
  ),
  condition_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  target_seat_type TEXT CHECK (
    target_seat_type IN ('vip', 'chair', 'plus_child', 'child', 'general')
  ),
  target_zone_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE phase3_seating_rules ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'phase3_seating_rules' AND policyname = 'Authenticated read phase3_seating_rules'
  ) THEN
    CREATE POLICY "Authenticated read phase3_seating_rules"
      ON phase3_seating_rules FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

INSERT INTO phase3_seating_rules (rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, is_active)
SELECT 'VIP Members', 10, 'vip', '{}'::jsonb, 'vip', NULL, TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'vip');

INSERT INTO phase3_seating_rules (rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, is_active)
SELECT 'Chair Required', 20, 'chair', '{}'::jsonb, 'chair', NULL, TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'chair');

INSERT INTO phase3_seating_rules (rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, is_active)
SELECT 'Child Guardian (+Child)', 30, 'plus_child', '{}'::jsonb, 'plus_child', NULL, TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'plus_child');

INSERT INTO phase3_seating_rules (rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, is_active)
SELECT 'Child Age 7-12', 40, 'age_range', '{}'::jsonb, 'child', NULL, TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'age_range');

INSERT INTO phase3_seating_rules (rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, is_active)
SELECT 'Title S (Shaikh)', 50, 'title', '{"title":"S"}'::jsonb, 'general', 'Shaikh', TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'title' AND condition_config->>'title' = 'S');

INSERT INTO phase3_seating_rules (rule_name, priority_no, condition_type, condition_config, target_seat_type, target_zone_name, is_active)
SELECT 'Title M (Mulla)', 60, 'title', '{"title":"M"}'::jsonb, 'general', 'Mulla', TRUE
WHERE NOT EXISTS (SELECT 1 FROM phase3_seating_rules WHERE condition_type = 'title' AND condition_config->>'title' = 'M');

INSERT INTO app_settings (setting_key, setting_value)
VALUES
  ('lq_child_zone_min_age', '7'::jsonb),
  ('lq_child_zone_max_age', '12'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;

ALTER TABLE email_templates
  DROP CONSTRAINT IF EXISTS email_templates_trigger_type_check;

ALTER TABLE email_templates
  ADD CONSTRAINT email_templates_trigger_type_check CHECK (
    trigger_type IN (
      'signup_confirmation',
      'cohost_joined',
      'cohost_cancelled',
      'event_created_announcement',
      'signup_email_verification',
      'signup_approved',
      'signup_rejected',
      'sherullah_phase1_reminder',
      'sherullah_phase1_confirmation',
      'sherullah_phase2_open',
      'sherullah_waitlist_seat_assigned',
      'sherullah_noshow_hadiya_thanks',
      'sherullah_phase3_seat_published'
    )
  );

ALTER TABLE event_email_templates
  DROP CONSTRAINT IF EXISTS event_email_templates_trigger_type_check;

ALTER TABLE event_email_templates
  ADD CONSTRAINT event_email_templates_trigger_type_check CHECK (
    trigger_type IN (
      'signup_confirmation',
      'cohost_joined',
      'cohost_cancelled',
      'event_created_announcement',
      'signup_email_verification',
      'signup_approved',
      'signup_rejected',
      'sherullah_phase1_reminder',
      'sherullah_phase1_confirmation',
      'sherullah_phase2_open',
      'sherullah_waitlist_seat_assigned',
      'sherullah_noshow_hadiya_thanks',
      'sherullah_phase3_seat_published'
    )
  );

INSERT INTO email_templates (trigger_type, template_name, subject_template, body_template, is_default, is_active)
SELECT
  'sherullah_phase3_seat_published',
  'Default: Sherullah Phase 3 (Lailat-ul Qadr) Seat Published',
  'Lailat-ul Qadr Seat Assignment: {{event_title}}',
  E'Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),\n\nYour seat assignment for {{event_title}} ({{sub_event_name}}) has been finalized:\n\n- Date: {{event_date}}\n- Time: {{event_time}}\n- Location / Area: {{floor_name}} — {{zone_name}}\n- Seat Number: {{seat_number}}\n\nPlease log in to the Miqaat Management Portal to view your seating.\n\nMiqaat Management Portal',
  TRUE,
  TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM email_templates WHERE trigger_type = 'sherullah_phase3_seat_published' AND is_default = TRUE
);
