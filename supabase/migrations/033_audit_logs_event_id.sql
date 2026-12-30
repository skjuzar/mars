-- 033: Add event_id to audit_logs & seed audit_log_retention_days (default 30)

ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS event_id UUID;

CREATE INDEX IF NOT EXISTS idx_audit_logs_event_id
  ON audit_logs (event_id);

INSERT INTO app_settings (setting_key, setting_value)
VALUES ('audit_log_retention_days', '30'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
