-- Add max_co_hosts to events
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS max_co_hosts INTEGER NOT NULL DEFAULT 0;

-- Allow 'co_host' in event_signups.signup_role
ALTER TABLE event_signups
  DROP CONSTRAINT IF EXISTS event_signups_signup_role_check;

ALTER TABLE event_signups
  ADD CONSTRAINT event_signups_signup_role_check
  CHECK (signup_role IN ('host', 'co_host', 'attendee'));
