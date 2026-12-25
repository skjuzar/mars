-- Email Templates & Event-level Overrides + Event Announcement Age Setting

CREATE TABLE IF NOT EXISTS email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_name TEXT NOT NULL,
  trigger_type TEXT NOT NULL CHECK (
    trigger_type IN (
      'signup_confirmation',
      'cohost_joined',
      'cohost_cancelled',
      'event_created_announcement'
    )
  ),
  subject_template TEXT NOT NULL,
  body_template TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  trigger_type TEXT NOT NULL CHECK (
    trigger_type IN (
      'signup_confirmation',
      'cohost_joined',
      'cohost_cancelled',
      'event_created_announcement'
    )
  ),
  template_id UUID NOT NULL REFERENCES email_templates(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(event_id, trigger_type)
);

ALTER TABLE email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_email_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "email_templates_read_auth" ON email_templates;
CREATE POLICY "email_templates_read_auth" ON email_templates
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "email_templates_super_admin_write" ON email_templates;
CREATE POLICY "email_templates_super_admin_write" ON email_templates
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM member_profiles mp
      WHERE mp.auth_user_id = auth.uid() AND mp.role = 'super_admin'
    )
  );

DROP POLICY IF EXISTS "event_email_templates_read_auth" ON event_email_templates;
CREATE POLICY "event_email_templates_read_auth" ON event_email_templates
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "event_email_templates_super_admin_write" ON event_email_templates;
CREATE POLICY "event_email_templates_super_admin_write" ON event_email_templates
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM member_profiles mp
      WHERE mp.auth_user_id = auth.uid() AND mp.role = 'super_admin'
    )
  );

-- Allow numeric/boolean settings in app_settings by converting setting_value to JSONB
ALTER TABLE app_settings
  ALTER COLUMN setting_value DROP DEFAULT;

ALTER TABLE app_settings
  ALTER COLUMN setting_value TYPE JSONB USING to_jsonb(setting_value);

ALTER TABLE app_settings
  ALTER COLUMN setting_value SET DEFAULT 'true'::jsonb;

-- Seed configurable minimum age for Event Created announcement email
INSERT INTO app_settings (setting_key, setting_value)
VALUES ('event_announcement_min_age', '18'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;

-- Enforce at most one default template per trigger_type
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_templates_default_trigger
  ON email_templates(trigger_type)
  WHERE is_default = TRUE;

-- Seed default email templates (idempotent)
INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Sign-Up Confirmation',
  'signup_confirmation',
  'Event Sign-Up Confirmation: {{event_title}}',
  E'Baad Salaam il jameel {{member_name}} (ITS: {{its_number}}),\n\nYour registration for {{event_title}} is confirmed.\n\n- Role: {{role}}\n- Date: {{gregorian_date}} ({{hijri_date}})\n- Time Slot: {{time_slot}}\n- Location: {{location}}\n{{extra_details}}\nYou can view your sign-ups anytime in the Miqaat Management Portal.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Co-host Joined Notification',
  'cohost_joined',
  'Co-host Joined: {{event_title}} – {{gregorian_date}} ({{hijri_date}}) at {{time_slot}}',
  E'Baad Salaam il jameel {{host_name}},\n\nA Co-host has signed up to join you for the following event:\n\nEvent Details:\n- Event: {{event_title}}\n- Date: {{gregorian_date}} ({{hijri_date}})\n- Time Slot: {{time_slot}}\n- Location: {{location}}\n\nCo-host Contact Information:\n- Name: {{cohost_name}} (ITS: {{cohost_its}})\n- Email: {{cohost_email}}\n- Phone: {{cohost_phone}}\n\nAs the Host, the date, time, and location remain based on your preference. Please feel free to reach out to your Co-host directly to coordinate any details.\n\nYou can view all sign-ups anytime in the Miqaat Management Portal.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Co-host Cancelled Notification',
  'cohost_cancelled',
  'Co-host Cancelled: {{event_title}} – {{gregorian_date}} ({{hijri_date}}) at {{time_slot}}',
  E'Baad Salaam il jameel {{host_name}},\n\nPlease note that the following Co-host has cancelled their sign-up for your event:\n\nEvent Details:\n- Event: {{event_title}}\n- Date: {{gregorian_date}} ({{hijri_date}})\n- Time Slot: {{time_slot}}\n- Location: {{location}}\n\nCancelled Co-host Details:\n- Name: {{cohost_name}} (ITS: {{cohost_its}})\n- Email: {{cohost_email}}\n- Phone: {{cohost_phone}}\n\nThis Co-host spot is now open again for another eligible member to sign up (within the permitted Co-host limit).\n\nYou can view the updated sign-ups anytime in the Miqaat Management Portal.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Event Created Announcement',
  'event_created_announcement',
  'Upcoming Miqaat: {{event_title}} – Registration Opens {{registration_start_pst}}',
  E'Baad Salaam il jameel,\n\nA new event has been scheduled in the Miqaat Management Portal:\n\nEvent Details:\n- Event: {{event_title}}\n- Location: {{location}}\n- Registration Opens: {{registration_start_pst}}\n\nScheduled Days / Slots:\n{{slots_summary}}\n\nPlease log in to the Miqaat Management Portal on or after the registration start time to sign up.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;
