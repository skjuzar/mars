-- Add Registration Start Date and Time (stored in UTC, entered/displayed in PST)
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS registration_start_at TIMESTAMPTZ;

-- Update RLS policy on events so effectively active events (registration_start_at <= NOW()) are visible
DROP POLICY IF EXISTS "Anyone read active events" ON events;
CREATE POLICY "Anyone read active events" ON events
  FOR SELECT USING (
    is_active = TRUE
    OR (registration_start_at IS NOT NULL AND registration_start_at <= NOW())
    OR get_my_role() IN ('admin', 'super_admin')
  );
