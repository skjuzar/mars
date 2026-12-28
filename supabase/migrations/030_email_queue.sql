-- 030: Email Delivery Mode (send | queue), Default Redirect Address & Email Queue Table

CREATE TABLE IF NOT EXISTS email_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email TEXT,
  to_name TEXT,
  cc JSONB NOT NULL DEFAULT '[]'::jsonb,
  bcc JSONB NOT NULL DEFAULT '[]'::jsonb,
  subject TEXT NOT NULL,
  html_content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  sent_to_override TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_email_queue_status_created
  ON email_queue (status, created_at DESC);

ALTER TABLE email_queue ENABLE ROW LEVEL SECURITY;

INSERT INTO app_settings (setting_key, setting_value)
VALUES
  ('email_delivery_mode', '"send"'::jsonb),
  ('email_queue_redirect_to', '""'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
