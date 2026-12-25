-- Security Hardening: Tighten RLS on member_profiles and member_contacts,
-- and prevent privilege escalation via direct Supabase REST updates.

-- Helper function (SECURITY DEFINER) to avoid RLS recursion when checking HOF IDs
CREATE OR REPLACE FUNCTION get_my_hof_ids()
RETURNS SETOF TEXT AS $$
  SELECT DISTINCT hof_id
  FROM member_profiles
  WHERE auth_user_id = auth.uid() AND hof_id IS NOT NULL;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- 1. Restrict member_profiles SELECT to own/family or Admin/Super Admin
DROP POLICY IF EXISTS "Authenticated read member_profiles" ON member_profiles;
CREATE POLICY "Read own family or admin member_profiles" ON member_profiles
  FOR SELECT TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR hof_id IN (SELECT get_my_hof_ids())
    OR get_my_role() IN ('admin', 'super_admin')
  );

-- Restrict member_profiles UPDATE to own/family or Super Admin
DROP POLICY IF EXISTS "Members update own or family profile" ON member_profiles;
CREATE POLICY "Members update own or family profile" ON member_profiles
  FOR UPDATE TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR hof_id IN (SELECT get_my_hof_ids())
    OR get_my_role() = 'super_admin'
  )
  WITH CHECK (
    auth_user_id = auth.uid()
    OR hof_id IN (SELECT get_my_hof_ids())
    OR get_my_role() = 'super_admin'
  );

-- Only Super Admin can insert/delete member_profiles directly
DROP POLICY IF EXISTS "Admins insert/delete member_profiles" ON member_profiles;
CREATE POLICY "Super Admin manage member_profiles" ON member_profiles
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');

-- 2. Prevent non-Super-Admins from escalating role, is_vip, hof_id, its_number, or auth_user_id
CREATE OR REPLACE FUNCTION prevent_member_privilege_escalation()
RETURNS TRIGGER AS $$
BEGIN
  -- Allow service_role / SQL editor (auth.uid() IS NULL) or super_admin
  IF auth.uid() IS NULL OR get_my_role() = 'super_admin' THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.is_vip IS DISTINCT FROM OLD.is_vip
     OR NEW.hof_id IS DISTINCT FROM OLD.hof_id
     OR NEW.its_number IS DISTINCT FROM OLD.its_number
     OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id THEN
    RAISE EXCEPTION 'Forbidden: cannot modify protected profile fields';
  END IF;

  IF NEW.guest IS DISTINCT FROM OLD.guest AND get_my_role() <> 'admin' THEN
    RAISE EXCEPTION 'Forbidden: cannot modify guest flag';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_prevent_member_privilege_escalation ON member_profiles;
CREATE TRIGGER trg_prevent_member_privilege_escalation
  BEFORE UPDATE ON member_profiles
  FOR EACH ROW
  EXECUTE FUNCTION prevent_member_privilege_escalation();

-- 3. Restrict member_contacts SELECT & write to own/family or Admin/Super Admin (read) / Super Admin (write)
DROP POLICY IF EXISTS "Authenticated read member_contacts" ON member_contacts;
CREATE POLICY "Read own family or admin member_contacts" ON member_contacts
  FOR SELECT TO authenticated
  USING (
    its_number IN (
      SELECT its_number FROM member_profiles
      WHERE auth_user_id = auth.uid()
      OR hof_id IN (SELECT get_my_hof_ids())
    )
    OR get_my_role() IN ('admin', 'super_admin')
  );

DROP POLICY IF EXISTS "Members/Admins manage member_contacts" ON member_contacts;
CREATE POLICY "Members manage family or Super Admin member_contacts" ON member_contacts
  FOR ALL TO authenticated
  USING (
    its_number IN (
      SELECT its_number FROM member_profiles
      WHERE auth_user_id = auth.uid()
      OR hof_id IN (SELECT get_my_hof_ids())
    )
    OR get_my_role() = 'super_admin'
  )
  WITH CHECK (
    its_number IN (
      SELECT its_number FROM member_profiles
      WHERE auth_user_id = auth.uid()
      OR hof_id IN (SELECT get_my_hof_ids())
    )
    OR get_my_role() = 'super_admin'
  );
