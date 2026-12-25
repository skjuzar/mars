-- 1. Add attendee_signup_needed to event_days_slots
ALTER TABLE event_days_slots
  ADD COLUMN IF NOT EXISTS attendee_signup_needed BOOLEAN NOT NULL DEFAULT TRUE;

-- 2. App Settings table for Super Admin feature toggles
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_settings (setting_key, setting_value)
VALUES
  ('show_news_feed_after_signin', TRUE),
  ('allow_secondary_contacts', TRUE)
ON CONFLICT (setting_key) DO NOTHING;

ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone read app_settings" ON app_settings;
CREATE POLICY "Anyone read app_settings" ON app_settings
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Super Admin manage app_settings" ON app_settings;
CREATE POLICY "Super Admin manage app_settings" ON app_settings
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin');
