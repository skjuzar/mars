-- 036: Granular Admin & KPI Permissions

ALTER TABLE member_profiles
  ADD COLUMN IF NOT EXISTS admin_access_mode TEXT NOT NULL DEFAULT 'full'
    CHECK (admin_access_mode IN ('full', 'custom')),
  ADD COLUMN IF NOT EXISTS admin_permissions JSONB NOT NULL DEFAULT '[]'::jsonb;
