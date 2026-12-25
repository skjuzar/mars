-- Add signup_role ('host' | 'attendee') to event_signups
ALTER TABLE event_signups
  ADD COLUMN IF NOT EXISTS signup_role TEXT NOT NULL DEFAULT 'attendee'
  CHECK (signup_role IN ('host', 'attendee'));

-- Ensure at most one confirmed Host per slot
CREATE UNIQUE INDEX IF NOT EXISTS idx_signups_unique_host_per_slot
  ON event_signups(slot_id)
  WHERE status = 'confirmed' AND signup_role = 'host';
