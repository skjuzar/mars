-- 031: Cloudmersive Antivirus Integration for Member Excel Ingestion

ALTER TABLE api_keys
  DROP CONSTRAINT IF EXISTS api_keys_provider_name_check;

ALTER TABLE api_keys
  ADD CONSTRAINT api_keys_provider_name_check
  CHECK (provider_name IN ('brevo', 'resend', 'radar', 'jotform', 'cloudmersive'));

INSERT INTO app_settings (setting_key, setting_value)
VALUES
  ('import_av_scan_enabled', 'false'::jsonb),
  ('import_av_fail_closed', 'true'::jsonb),
  ('import_av_block_macros', 'true'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
