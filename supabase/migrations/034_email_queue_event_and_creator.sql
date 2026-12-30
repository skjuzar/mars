-- 034: Tag email_queue with event_id, event_type, and created_by for Admin-scoped Sherullah queue

ALTER TABLE email_queue
  ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS event_type TEXT,
  ADD COLUMN IF NOT EXISTS created_by TEXT;

CREATE INDEX IF NOT EXISTS idx_email_queue_creator_event_created
  ON email_queue (created_by, event_type, created_at DESC);
