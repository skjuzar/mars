-- Restrict direct Supabase RLS write access on Events & Seat Master to Super Admin only
-- (while preserving read access for Members/Admins).

DROP POLICY IF EXISTS "Admins manage events" ON events;
CREATE POLICY "Super Admin manage events" ON events
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Admins manage event_days_slots" ON event_days_slots;
CREATE POLICY "Super Admin manage event_days_slots" ON event_days_slots
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Admins manage seat_zones" ON seat_zones;
CREATE POLICY "Super Admin manage seat_zones" ON seat_zones
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Admins manage seats" ON seats;
CREATE POLICY "Super Admin manage seats" ON seats
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');
