-- Seed configurable header logo style (true = Display MARS Image, false = 'M' Square)
INSERT INTO app_settings (setting_key, setting_value)
VALUES ('use_mars_logo_image', 'true'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
