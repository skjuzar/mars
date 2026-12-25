-- Sherullah 3-Phase Registration, Fair Jaali Quota, and Reminder/Phase2 Email Templates

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS sherullah_phase TEXT NOT NULL DEFAULT 'phase_1'
    CHECK (sherullah_phase IN ('phase_1', 'phase_2', 'phase_3')),
  ADD COLUMN IF NOT EXISTS registration_end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phase2_start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phase3_start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;

ALTER TABLE event_days_slots
  ADD COLUMN IF NOT EXISTS is_lailat_ul_qadr BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS sherullah_member_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  its_number TEXT NOT NULL REFERENCES member_profiles(its_number) ON DELETE CASCADE,
  chair_needed BOOLEAN NOT NULL DEFAULT FALSE,
  daily BOOLEAN NOT NULL DEFAULT FALSE,
  weekend_only BOOLEAN NOT NULL DEFAULT FALSE,
  layali_fadhela BOOLEAN NOT NULL DEFAULT FALSE,
  lailat_ul_qadr BOOLEAN NOT NULL DEFAULT FALSE,
  jaali_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  jaali_ineligible_reasons TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  jaali_requested BOOLEAN NOT NULL DEFAULT FALSE,
  jaali_quota_days INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(event_id, its_number)
);

ALTER TABLE sherullah_member_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read own family or admin sherullah_regs" ON sherullah_member_registrations;
CREATE POLICY "Read own family or admin sherullah_regs" ON sherullah_member_registrations
  FOR SELECT TO authenticated
  USING (
    its_number IN (
      SELECT its_number FROM member_profiles
      WHERE auth_user_id = auth.uid()
      OR hof_id IN (SELECT get_my_hof_ids())
    )
    OR get_my_role() IN ('admin', 'super_admin')
  );

DROP POLICY IF EXISTS "Manage own family or super_admin sherullah_regs" ON sherullah_member_registrations;
CREATE POLICY "Manage own family or super_admin sherullah_regs" ON sherullah_member_registrations
  FOR ALL TO authenticated
  USING (
    its_number IN (
      SELECT its_number FROM member_profiles
      WHERE auth_user_id = auth.uid()
      OR hof_id IN (SELECT get_my_hof_ids())
    )
    OR get_my_role() = 'super_admin'
  )
  WITH CHECK (
    its_number IN (
      SELECT its_number FROM member_profiles
      WHERE auth_user_id = auth.uid()
      OR hof_id IN (SELECT get_my_hof_ids())
    )
    OR get_my_role() = 'super_admin'
  );

-- Expand email_templates & event_email_templates trigger_type constraints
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
      'sherullah_phase2_open'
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
      'sherullah_phase2_open'
    )
  );

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Sherullah Phase 1 Reminder',
  'sherullah_phase1_reminder',
  'Reminder: {{event_title}} Registration Closes {{registration_end_pst}}',
  E'Baad Salaam il jameel,\n\nThis is a reminder that Phase 1 registration for {{event_title}} closes on {{registration_end_pst}}.\n\nIf you have not yet submitted your registration, please log in to the Miqaat Management Portal before the deadline.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Sherullah Phase 1 Confirmation',
  'sherullah_phase1_confirmation',
  'Sherullah Phase 1 Registration Confirmed: {{event_title}}',
  E'Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),\n\nYour Phase 1 registration for {{event_title}} has been recorded:\n\n- Chair Needed: {{chair_needed}}\n- Attendance: {{attendance_summary}}\n- Jaali Sitting Requested: {{jaali_requested}}\n\nYou will receive further details in the Miqaat Management Portal.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Sherullah Phase 2 Jaali Open',
  'sherullah_phase2_open',
  '{{event_title}}: Jaali Self-Allocation Opens {{phase2_start_pst}}',
  E'Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),\n\nYou have been allocated a Jaali Sitting quota of {{jaali_quota_days}} day(s) for {{event_title}}.\n\nJaali Self-Allocation opens on: {{phase2_start_pst}}\n\nPlease log in to the Miqaat Management Portal to select your preferred Jaali dates.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;
