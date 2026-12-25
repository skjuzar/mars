-- ============================================================================
-- Closed-Loop Community Event & Seating Management Schema (Supabase PostgreSQL)
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Member Profiles (Unique key: its_number; Family key: hof_id)
CREATE TABLE IF NOT EXISTS member_profiles (
  its_number TEXT PRIMARY KEY,
  hof_id TEXT NOT NULL,
  title TEXT,
  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT NOT NULL,
  yob INTEGER NOT NULL CHECK (yob >= 1900 AND yob <= 2100),
  guest BOOLEAN NOT NULL DEFAULT FALSE,

  -- Address (Radar.com autocomplete)
  street_name TEXT,
  apt_unit_no TEXT,
  city TEXT,
  state TEXT,
  zip_code TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,

  -- Community & Organization
  org TEXT,
  mdr_no TEXT,
  mdr_nm TEXT,
  haafiz TEXT,
  prime TEXT,

  -- Khidmat, Committees & Seating Eligibility
  chair BOOLEAN NOT NULL DEFAULT FALSE,
  momkid TEXT,
  moms TEXT,
  ckng_no TEXT,
  jaman_group TEXT,
  lead TEXT,
  masjid_safai TEXT,
  moallima TEXT,
  roti_comm TEXT,
  riba TEXT,
  zakeraat TEXT,
  zakeraat_party TEXT,
  zakeraat_id TEXT,
  muntasebaat TEXT,

  -- Seating & RBAC
  is_vip BOOLEAN NOT NULL DEFAULT FALSE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin', 'super_admin')),
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_member_profiles_hof_id ON member_profiles(hof_id);
CREATE INDEX IF NOT EXISTS idx_member_profiles_auth_user_id ON member_profiles(auth_user_id);

-- Dynamic Age View (Age calculated from YOB & Current Date)
CREATE OR REPLACE VIEW member_profiles_with_age AS
SELECT
  *,
  (EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER - yob) AS age,
  ((EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER - yob) >= 14) AS is_adult
FROM member_profiles;

-- 2. Member Contacts (Multiple emails & phones, max 1 default per type per member)
CREATE TABLE IF NOT EXISTS member_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  its_number TEXT NOT NULL REFERENCES member_profiles(its_number) ON DELETE CASCADE,
  contact_type TEXT NOT NULL CHECK (contact_type IN ('email', 'phone')),
  contact_value TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_member_contacts_its ON member_contacts(its_number);
CREATE INDEX IF NOT EXISTS idx_member_contacts_value ON member_contacts(LOWER(contact_value));

CREATE UNIQUE INDEX IF NOT EXISTS idx_member_contacts_one_default
  ON member_contacts(its_number, contact_type)
  WHERE is_default = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_member_contacts_unique_val
  ON member_contacts(its_number, contact_type, LOWER(contact_value));

-- 3. Events
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  event_type TEXT NOT NULL DEFAULT 'standard' CHECK (event_type IN ('standard', 'sherullah')),
  allow_multi_day BOOLEAN NOT NULL DEFAULT FALSE,
  allow_other_location BOOLEAN NOT NULL DEFAULT FALSE,
  default_location TEXT,
  requires_raza BOOLEAN NOT NULL DEFAULT FALSE,
  jotform_id TEXT,
  is_slot_exclusive BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT REFERENCES member_profiles(its_number) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Event Days & Time Slots (Also supports Sherullah sub-events)
CREATE TABLE IF NOT EXISTS event_days_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  sub_event_name TEXT, -- e.g. 'Fajr', 'Zohar/Asr', 'Maghrib/Isha', or NULL
  event_date DATE NOT NULL,
  time_slot_label TEXT NOT NULL, -- e.g. 'Morning', 'Evening'
  start_time TIME,
  end_time TIME,
  capacity INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_event_days_slots_event ON event_days_slots(event_id);

-- 5. Seat Zones (Defined by Admin in Seat Master)
CREATE TABLE IF NOT EXISTS seat_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  zone_name TEXT NOT NULL, -- e.g. 'VIP', 'Chair', 'Children', 'General'
  zone_type TEXT NOT NULL DEFAULT 'general' CHECK (zone_type IN ('vip', 'chair', 'children', 'general')),
  layout_rows INTEGER NOT NULL DEFAULT 5,
  layout_cols INTEGER NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seat_zones_event ON seat_zones(event_id);

-- 6. Seats (Movie-theater grid cells)
CREATE TABLE IF NOT EXISTS seats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES seat_zones(id) ON DELETE CASCADE,
  row_label TEXT NOT NULL,
  seat_number TEXT NOT NULL,
  grid_x INTEGER NOT NULL,
  grid_y INTEGER NOT NULL,
  seat_type TEXT NOT NULL DEFAULT 'standard' CHECK (seat_type IN ('standard', 'chair', 'vip', 'aisle', 'blocked')),
  vip_its_number TEXT REFERENCES member_profiles(its_number) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (zone_id, grid_x, grid_y)
);

CREATE INDEX IF NOT EXISTS idx_seats_zone ON seats(zone_id);
CREATE INDEX IF NOT EXISTS idx_seats_vip ON seats(vip_its_number);

-- 7. Event Sign-Ups
CREATE TABLE IF NOT EXISTS event_signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  slot_id UUID NOT NULL REFERENCES event_days_slots(id) ON DELETE CASCADE,
  its_number TEXT NOT NULL REFERENCES member_profiles(its_number) ON DELETE CASCADE,
  signed_up_by_auth_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  seat_id UUID REFERENCES seats(id) ON DELETE SET NULL,
  custom_location TEXT,
  raza_status TEXT NOT NULL DEFAULT 'not_required' CHECK (raza_status IN ('not_required', 'submitted', 'failed')),
  jotform_submission_id TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_signups_event ON event_signups(event_id);
CREATE INDEX IF NOT EXISTS idx_signups_slot ON event_signups(slot_id);
CREATE INDEX IF NOT EXISTS idx_signups_its ON event_signups(its_number);

-- Prevent duplicate active sign-up for same member on same slot
CREATE UNIQUE INDEX IF NOT EXISTS idx_signups_unique_member_slot
  ON event_signups(slot_id, its_number)
  WHERE status = 'confirmed';

-- Prevent double-booking a seat on the same slot
CREATE UNIQUE INDEX IF NOT EXISTS idx_signups_unique_seat_slot
  ON event_signups(slot_id, seat_id)
  WHERE status = 'confirmed' AND seat_id IS NOT NULL;

-- 8. API Keys Vault (Super Admin only)
CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_name TEXT UNIQUE NOT NULL CHECK (provider_name IN ('brevo', 'resend', 'radar', 'jotform')),
  encrypted_key TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Helper Function for Role Checks in RLS
-- ============================================================================
CREATE OR REPLACE FUNCTION get_my_role()
RETURNS TEXT AS $$
  SELECT COALESCE(
    (SELECT role FROM member_profiles WHERE auth_user_id = auth.uid() ORDER BY
      CASE role WHEN 'super_admin' THEN 1 WHEN 'admin' THEN 2 ELSE 3 END
      LIMIT 1),
    'member'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
ALTER TABLE member_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_days_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE seat_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_signups ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;

-- Member Profiles: Authenticated users can read profiles (for family & community signups visibility); Admins/SuperAdmins can manage
CREATE POLICY "Authenticated read member_profiles" ON member_profiles
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Members update own or family profile" ON member_profiles
  FOR UPDATE TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR hof_id IN (SELECT hof_id FROM member_profiles WHERE auth_user_id = auth.uid())
    OR get_my_role() IN ('admin', 'super_admin')
  );

CREATE POLICY "Admins insert/delete member_profiles" ON member_profiles
  FOR ALL TO authenticated
  USING (get_my_role() IN ('admin', 'super_admin'));

-- Member Contacts
CREATE POLICY "Authenticated read member_contacts" ON member_contacts
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Members/Admins manage member_contacts" ON member_contacts
  FOR ALL TO authenticated
  USING (
    its_number IN (
      SELECT its_number FROM member_profiles
      WHERE auth_user_id = auth.uid()
      OR hof_id IN (SELECT hof_id FROM member_profiles WHERE auth_user_id = auth.uid())
    )
    OR get_my_role() IN ('admin', 'super_admin')
  );

-- Events, Slots, Zones, Seats: Public/Authenticated read; Admin write
CREATE POLICY "Anyone read active events" ON events
  FOR SELECT USING (is_active = TRUE OR get_my_role() IN ('admin', 'super_admin'));

CREATE POLICY "Admins manage events" ON events
  FOR ALL TO authenticated USING (get_my_role() IN ('admin', 'super_admin'));

CREATE POLICY "Anyone read event_days_slots" ON event_days_slots
  FOR SELECT USING (TRUE);

CREATE POLICY "Admins manage event_days_slots" ON event_days_slots
  FOR ALL TO authenticated USING (get_my_role() IN ('admin', 'super_admin'));

CREATE POLICY "Authenticated read seat_zones" ON seat_zones
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Admins manage seat_zones" ON seat_zones
  FOR ALL TO authenticated USING (get_my_role() IN ('admin', 'super_admin'));

CREATE POLICY "Authenticated read seats" ON seats
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Admins manage seats" ON seats
  FOR ALL TO authenticated USING (get_my_role() IN ('admin', 'super_admin'));

-- Event Signups: All authenticated members can view all signups; insert/cancel for self/family or Admin
CREATE POLICY "Authenticated read all event_signups" ON event_signups
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Members manage family signups" ON event_signups
  FOR ALL TO authenticated
  USING (
    signed_up_by_auth_id = auth.uid()
    OR its_number IN (
      SELECT its_number FROM member_profiles
      WHERE auth_user_id = auth.uid()
      OR hof_id IN (SELECT hof_id FROM member_profiles WHERE auth_user_id = auth.uid())
    )
    OR get_my_role() IN ('admin', 'super_admin')
  );

-- API Keys: Super Admin ONLY
CREATE POLICY "Super Admin only api_keys" ON api_keys
  FOR ALL TO authenticated
  USING (get_my_role() = 'super_admin');
