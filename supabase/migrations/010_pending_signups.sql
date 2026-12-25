-- Pending Sign-Ups for unrecognized email + ITS Number (Super Admin approval required)
CREATE TABLE IF NOT EXISTS pending_signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  its_number TEXT NOT NULL REFERENCES member_profiles(its_number) ON DELETE CASCADE,
  auth_user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE pending_signups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super Admin only pending_signups" ON pending_signups;
CREATE POLICY "Super Admin only pending_signups" ON pending_signups
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin')
  WITH CHECK (get_my_role() = 'super_admin');
