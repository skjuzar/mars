-- 022: Sherullah Phase 2 Waitlist, Reserved Jaali Seat, Lockout Window & No-Show Hadiya

CREATE TABLE IF NOT EXISTS sherullah_jaali_waitlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  slot_id UUID NOT NULL REFERENCES event_days_slots(id) ON DELETE CASCADE,
  its_number TEXT NOT NULL REFERENCES member_profiles(its_number) ON DELETE CASCADE,
  priority_tier INTEGER NOT NULL DEFAULT 3, -- 1 = Newly Eligible (0 quota), 2 = Unused Quota, 3 = Used Quota (Bonus)
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'assigned', 'cancelled')),
  assigned_seat_id UUID REFERENCES seats(id) ON DELETE SET NULL,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notified_at TIMESTAMPTZ,
  UNIQUE (slot_id, its_number)
);

ALTER TABLE event_signups
  ADD COLUMN IF NOT EXISTS no_show_hadiya BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS quotas_calculated_at TIMESTAMPTZ;

ALTER TABLE sherullah_jaali_waitlist ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'sherullah_jaali_waitlist' AND policyname = 'Authenticated read sherullah_jaali_waitlist'
  ) THEN
    CREATE POLICY "Authenticated read sherullah_jaali_waitlist"
      ON sherullah_jaali_waitlist FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

INSERT INTO app_settings (setting_key, setting_value)
VALUES
  ('sherullah_reserved_jaali_per_day', '1'::jsonb),
  ('sherullah_waitlist_bonus_cap_pct', '25'::jsonb),
  ('sherullah_edit_lockout_hours', '4'::jsonb)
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
      'sherullah_noshow_hadiya_thanks'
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
      'sherullah_noshow_hadiya_thanks'
    )
  );

INSERT INTO email_templates (trigger_type, template_name, subject_template, body_template, is_default, is_active)
SELECT
  'sherullah_waitlist_seat_assigned',
  'Default: Sherullah Waitlist / Hadiya Seat Assigned',
  'Jaali Seat Assigned: {{event_title}} — {{event_date}}',
  E'Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),\n\nWe are pleased to inform you that a Jaali seat has been assigned to you from the waitlist for {{event_title}}.\n\n- Day / Sub-Event: {{sub_event_name}}\n- Date: {{event_date}}\n- Time: {{event_time}}\n- Assigned Seat: {{seat_number}}\n\nPlease arrive on time to occupy your assigned seat.\n\nMiqaat Management Portal',
  TRUE,
  TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM email_templates WHERE trigger_type = 'sherullah_waitlist_seat_assigned' AND is_default = TRUE
);

INSERT INTO email_templates (trigger_type, template_name, subject_template, body_template, is_default, is_active)
SELECT
  'sherullah_noshow_hadiya_thanks',
  'Default: Sherullah No-Show Hadiya Thank You',
  'Thank You for Giving Seat Hadiya: {{event_title}} — {{event_date}}',
  E'Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),\n\nSince you were unable to arrive on time for {{event_title}} ({{sub_event_name}} on {{event_date}} at {{event_time}}), your assigned Jaali seat ({{seat_number}}) was given as a Hadiya to another Mumin on the waitlist.\n\nWe sincerely thank you for giving Hadiya and pray for your barakah.\n\nMiqaat Management Portal',
  TRUE,
  TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM email_templates WHERE trigger_type = 'sherullah_noshow_hadiya_thanks' AND is_default = TRUE
);
