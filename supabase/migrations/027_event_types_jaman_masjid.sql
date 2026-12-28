-- Add Jaman Serving and Masjid Cleaning event types

ALTER TABLE events DROP CONSTRAINT IF EXISTS events_event_type_check;
ALTER TABLE events
  ADD CONSTRAINT events_event_type_check
  CHECK (event_type IN ('standard', 'sherullah', 'jaman_serving', 'masjid_cleaning'));
