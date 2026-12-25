# Technical Plan: Closed-Loop Community Event & Seating Management Web Application

## 1. Free-Tier Hosting, Database & Compute Stack

To meet the **zero-cost hosting (UI + Compute + Database)** requirement with production-grade reliability, RBAC security, and serverless scalability, the recommended stack is:

| Layer | Technology | Free Tier Limits & Rationale |
| :--- | :--- | :--- |
| **Frontend & Compute** | **Next.js (App Router, TypeScript)** hosted on **Vercel (Hobby Free Tier)** | Unlimited deployments, global CDN, Serverless/Edge API routes, React Server Components, ISR/SSR caching for the live news feed. |
| **Database & Auth** | **Supabase (Free Tier — PostgreSQL + Auth + RLS)** | 500 MB PostgreSQL database (more than sufficient for ~200–2,000 community members & event records), built-in email/password auth + Forgot Password, Row-Level Security (RLS) for strict RBAC. |
| **UI & Data Grid** | **Tailwind CSS + shadcn/ui + TanStack Table v8 + Lucide Icons** | Fully responsive components, accessible modals/drawers, multi-column filtering & sorting via TanStack Table, crisp action icons (`lucide-react`). |
| **Primary Email** | **Brevo (Transactional Email API / SMTP)** | 300 free emails/day. Primary provider for sign-up confirmations and notifications. |
| **Backup Email** | **Resend (REST API)** | 3,000 free emails/month (100/day). Automatic failover when Brevo returns a quota/rate-limit error (`429` / limit exceeded). |
| **Geo-Location & Address** | **Radar.com API** | Free tier (100k requests/month). Used for address autocomplete on profiles & custom event locations, plus IP geolocation for Namaz timings. |
| **Hijri Date Engine** | **Dawoodi Bohra Hijri Date Converter** | Ported TypeScript module based on `https://github.com/hjawadwala/Dawoodi-Bohra-Hijri-Date-converter` for exact Gregorian ↔ Hijri conversion. |
| **Namaz Timings** | **`suncalc` (Astronomical Solar Calculation)** | Pure JS/TS calculation using Radar.com resolved `lat/lng` for Sihori End (astronomical twilight start), Fajr (sunrise), Zawal (solar noon), and Maghrib (sunset). |
| **Raza Submission** | **JotForm REST API** | Server-side POST to JotForm submission endpoint (`POST /form/{formId}/submissions`) when an event has `requires_raza = true`. |
| **Live News Feed** | **Server-Side Fetch + Cheerio/RSS Parser** | Next.js cached API route (`revalidate = 1800`s) extracting posts from `https://www.thedawoodibohras.com/category/news-of-his-holiness/`. |

---

## 2. System Architecture

```mermaid
flowchart TD
    User["Member / Admin / Super Admin (Browser)"] -->|"HTTPS"| NextJS["Next.js App Router (Vercel)"]
    NextJS -->|"Auth & RLS Queries"| Supabase["Supabase PostgreSQL + Auth"]
    NextJS -->|"Primary Email"| Brevo["Brevo API"]
    Brevo -.->|"Quota Exceeded Fallback"| Resend["Resend API"]
    NextJS -->|"Address Autocomplete & IP Geo"| Radar["Radar.com API"]
    NextJS -->|"Raza Permission"| JotForm["JotForm API"]
    NextJS -->|"Cached Scrape / RSS"| News["thedawoodibohras.com"]
```

---

## 3. PostgreSQL Database Schema (Supabase)

### 3.1 Core Tables
1. **`member_profiles`**
   - `its_number` (`TEXT PRIMARY KEY` — unique key from Excel)
   - `hof_id` (`TEXT NOT NULL INDEX` — family grouping key)
   - `title` (`TEXT`), `first_name` (`TEXT NOT NULL`), `middle_name` (`TEXT`), `last_name` (`TEXT NOT NULL`)
   - `yob` (`INTEGER NOT NULL`), `guest` (`BOOLEAN DEFAULT FALSE`)
   - `street_name` (`TEXT`), `apt_unit_no` (`TEXT`), `city` (`TEXT`), `state` (`TEXT`), `zip_code` (`TEXT`)
   - `latitude` (`DOUBLE PRECISION`), `longitude` (`DOUBLE PRECISION`)
   - `org` (`TEXT`), `mdr_no` (`TEXT`), `mdr_nm` (`TEXT`), `haafiz` (`BOOLEAN`), `prime` (`TEXT`)
   - `chair` (`BOOLEAN DEFAULT FALSE`), `momkid` (`TEXT`), `moms` (`TEXT`)
   - `ckng_no` (`TEXT`), `jaman_group` (`TEXT`), `lead` (`TEXT`), `masjid_safai` (`TEXT`), `moallima` (`TEXT`), `roti_comm` (`TEXT`), `riba` (`TEXT`), `zakeraat` (`TEXT`), `zakeraat_party` (`TEXT`), `zakeraat_id` (`TEXT`), `muntasebaat` (`TEXT`)
   - `is_vip` (`BOOLEAN DEFAULT FALSE`)
   - `role` (`TEXT CHECK (role IN ('member', 'admin', 'super_admin')) DEFAULT 'member'`)
   - `auth_user_id` (`UUID REFERENCES auth.users(id)`)
   - `created_at`, `updated_at` (`TIMESTAMPTZ`)
   - *Note*: `age` is computed dynamically via SQL view/generated expression or app helper (`EXTRACT(YEAR FROM CURRENT_DATE) - yob`).

2. **`member_contacts`** (Supports multiple emails & phone numbers with 1 default each)
   - `id` (`UUID PRIMARY KEY`)
   - `its_number` (`TEXT REFERENCES member_profiles(its_number) ON DELETE CASCADE`)
   - `contact_type` (`TEXT CHECK (contact_type IN ('email', 'phone'))`)
   - `contact_value` (`TEXT NOT NULL`)
   - `is_default` (`BOOLEAN DEFAULT FALSE`)
   - *Constraint*: Partial unique index `(its_number, contact_type) WHERE is_default = true` ensuring at most one default email and one default phone per member.

3. **`events`**
   - `id` (`UUID PRIMARY KEY`)
   - `title` (`TEXT NOT NULL`), `description` (`TEXT`)
   - `event_type` (`TEXT CHECK (event_type IN ('standard', 'sherullah')) DEFAULT 'standard'`)
   - `allow_multi_day` (`BOOLEAN DEFAULT FALSE`)
   - `allow_other_location` (`BOOLEAN DEFAULT FALSE`)
   - `default_location` (`TEXT`)
   - `requires_raza` (`BOOLEAN DEFAULT FALSE`)
   - `jotform_id` (`TEXT`)
   - `is_slot_exclusive` (`BOOLEAN DEFAULT FALSE` — locks day+time slot once signed up)
   - `is_active` (`BOOLEAN DEFAULT TRUE`)
   - `created_by` (`TEXT REFERENCES member_profiles(its_number)`)

4. **`event_days_slots`** (Supports multiple days and multiple time slots per day, plus Sherullah sub-events)
   - `id` (`UUID PRIMARY KEY`)
   - `event_id` (`UUID REFERENCES events(id) ON DELETE CASCADE`)
   - `sub_event_name` (`TEXT` — e.g., "Fajr", "Maghrib/Isha", or NULL for standard)
   - `event_date` (`DATE NOT NULL` — Gregorian; Hijri derived deterministically)
   - `time_slot_label` (`TEXT NOT NULL` — e.g., "Morning", "Evening")
   - `start_time` (`TIME`), `end_time` (`TIME`)
   - `capacity` (`INTEGER`)

5. **`seat_zones`** & **`seats`** (Seat Master for Sherullah & seated events)
   - `seat_zones`: `id`, `event_id`, `zone_name` (`VIP`, `Chair`, `Children`, `General`), `eligibility_rule` (`JSONB` — e.g., `{"chair": true}` or `{"has_small_child": true}` or `{"is_vip": true}`), `layout_rows` (`INTEGER`), `layout_cols` (`INTEGER`).
   - `seats`: `id`, `zone_id` (`UUID REFERENCES seat_zones(id)`), `row_label` (`TEXT`), `seat_number` (`TEXT`), `grid_x` (`INTEGER`), `grid_y` (`INTEGER`), `seat_type` (`standard`, `chair`, `vip`, `aisle`), `vip_its_number` (`TEXT REFERENCES member_profiles(its_number)` — permanent VIP pre-allocation).

6. **`event_signups`**
   - `id` (`UUID PRIMARY KEY`)
   - `event_id` (`UUID REFERENCES events(id)`)
   - `slot_id` (`UUID REFERENCES event_days_slots(id)`)
   - `its_number` (`TEXT REFERENCES member_profiles(its_number)`)
   - `signed_up_by_auth_id` (`UUID REFERENCES auth.users(id)`)
   - `seat_id` (`UUID REFERENCES seats(id)` — nullable for non-seated events)
   - `custom_location` (`TEXT` — populated if member chose another location)
   - `raza_status` (`TEXT CHECK (raza_status IN ('not_required', 'submitted', 'failed'))`)
   - `jotform_submission_id` (`TEXT`)
   - `status` (`TEXT CHECK (status IN ('confirmed', 'cancelled')) DEFAULT 'confirmed'`)
   - `created_at` (`TIMESTAMPTZ`)
   - *Constraints*:
     - Unique partial index `(slot_id, its_number) WHERE status = 'confirmed'` (prevents duplicate sign-ups unless cancelled).
     - Unique partial index `(slot_id, seat_id) WHERE status = 'confirmed' AND seat_id IS NOT NULL` (prevents double-booking a seat).

7. **`api_keys_config`** (Super Admin only)
   - `id` (`UUID PRIMARY KEY`)
   - `provider_name` (`TEXT UNIQUE` — `brevo`, `resend`, `radar`, `jotform`)
   - `encrypted_key` (`TEXT NOT NULL` — AES-256-GCM encrypted using server-side `APP_ENCRYPTION_SECRET`)
   - `metadata` (`JSONB` — e.g., Brevo sender email, JotForm field mappings)
   - `updated_by` (`TEXT`), `updated_at` (`TIMESTAMPTZ`)

---

## 4. Key Technical Integrations

### 4.1 Email Failover Service (Brevo → Resend)
- Server-side `sendTransactionalEmail()` reads decrypted keys from `api_keys_config` (falling back to `.env` if not yet configured in UI).
- Attempts **Brevo** `POST https://api.brevo.com/v3/smtp/email`.
- If Brevo responds with `429`, `402`, or quota-exceeded error, automatically retries with **Resend** `POST https://api.resend.com/emails` and logs the failover event.

### 4.2 Hijri Date & Location-Based Namaz Timings
- **IP & Location**: Client/Server calls Radar.com IP Geolocation (`GET https://api.radar.io/v1/geocode/ip`) to obtain `{ city, state, latitude, longitude }`.
- **Hijri Date**: Runs the Dawoodi Bohra Hijri Date Converter algorithm in TypeScript (`src/lib/hijri.ts`) for any Gregorian `Date` object.
- **Namaz Timings**: Uses `suncalc.getTimes(date, lat, lng)` where:
  - `Sihori End` = `nightEnd` (astronomical twilight start, sun 18° below horizon)
  - `Fajr` = `sunrise`
  - `Zawal` = `solarNoon`
  - `Maghrib` = `sunset`

### 4.3 Live News Feed (`thedawoodibohras.com`)
- Next.js Route Handler `/api/news` fetches `https://www.thedawoodibohras.com/category/news-of-his-holiness/` (or its `/feed/` RSS endpoint if available, with HTML fallback via `cheerio`).
- Returns top 6–8 articles `{ title, url, date, excerpt, imageUrl }` cached for 30 minutes (`next: { revalidate: 1800 }`).

### 4.4 JotForm Raza Submission
- When `events.requires_raza` is `true`, `/api/signups` formats `submission[fieldId]` payloads (Member Name, ITS Number, Email, Event Name, Date, Location) and submits to `https://api.jotform.com/form/{jotform_id}/submissions?apiKey={key}`.
