# Development Prompt: Closed-Loop Community Event & Seating Management Web App

> Use this prompt when starting code development.

---

## Prompt

Build a responsive, full-stack web application for a closed-loop community to manage events, member profiles, family-grouped sign-ups, and interactive movie-theater-style seating allocations (including a flagship **Sherullah** event with multiple sub-events).

### 1. Tech Stack & Free-Tier Architecture
- **Framework**: Next.js (App Router, TypeScript) deployed on **Vercel (Free Hobby Tier)**.
- **Database & Auth**: **Supabase (Free Tier)** PostgreSQL + Auth + Row-Level Security (RLS).
- **UI**: Tailwind CSS, `shadcn/ui`, `lucide-react` icons, and `@tanstack/react-table` v8.
- **Integrations**:
  - **Email**: **Brevo** as primary transactional email API/SMTP provider, with **Resend** as automatic fallback if Brevo quota/rate limit is exceeded.
  - **Geo-location & Address**: **Radar.com** API for address autocomplete and IP geolocation.
  - **Hijri Calendar**: Port `https://github.com/hjawadwala/Dawoodi-Bohra-Hijri-Date-converter` into `src/lib/hijri.ts`.
  - **Namaz Timings**: Use `suncalc` with Radar.com IP/location coordinates to compute `Sihori End` (start of astronomical twilight), `Fajr` (sunrise), `Zawal` (solar noon), and `Maghrib` (sunset).
  - **Raza (Permission)**: **JotForm** REST API for automatic form submission when an event requires Raza.
  - **Live News Feed**: Server-side cached fetch from `https://www.thedawoodibohras.com/category/news-of-his-holiness/`.

### 2. Database Schema & Excel Ingestion
1. Create Supabase SQL migrations for:
   - `member_profiles` (`its_number` PK, `hof_id` indexed, identity, `yob`, address, community/org, khidmat/seating flags like `chair`, `momkid`, `moms`, `is_vip`, `role`). Dynamically compute `age` from `yob` and current date.
   - `member_contacts` (multiple emails & phones per `its_number`, with partial unique index allowing only **1 default** email and **1 default** phone).
   - `events`, `event_days_slots` (Gregorian + Hijri dates, multiple time slots per day, Sherullah sub-events).
   - `seat_zones`, `seats` (row/col coordinates, zone type, `vip_its_number` for permanent VIP seats).
   - `event_signups` (unique active sign-up per `slot_id + its_number`; unique active `slot_id + seat_id`; `custom_location`, `raza_status`, `jotform_submission_id`, `status`).
   - `api_keys_config` (AES-256-GCM encrypted keys for Brevo, Resend, Radar.com, JotForm; accessible only by `super_admin`).
2. Write an idempotent ingestion script for `myDocs/FremontMumenaat List-1448.xlsx` (`onlinemain` sheet):
   - **Ignore all columns prefixed with `XXXX-`**.
   - Normalize and validate emails and phone numbers, populate `member_profiles` and `member_contacts`.

### 3. Authentication, RBAC & Multi-Member Family UX
- **Auth**: Email-based Sign-In, Closed-Loop Sign-Up (verified against `member_profiles`), and Forgot Password.
- **Role Menus**:
  - `super_admin` sees Super Admin (including the single centralized **API Keys** menu), Admin, and Member menus.
  - `admin` sees Admin and Member menus.
  - `member` sees Member menu only.
- **Multi-Member & HOFIDs**: Upon login, display all family members grouped by the user's `hof_id` and/or login email. Allow switching/selecting which member to sign up. Enforce `age >= 14` for event sign-up.

### 4. Core Functional Requirements
- **Landing & Persistent Chrome**:
  - Top-right header displays **Hijri Date**, **IP-based City/Address**, and **Namaz Timings** (`Sihori End`, `Fajr`, `Zawal`, `Maghrib`).
  - Pre-sign-in landing page and post-sign-in bottom section display the live news feed from `thedawoodibohras.com`.
- **Member Profile UI**:
  - Organize non-`XXXX-` Excel fields into logical sections (*Identity & Family*, *Contact & Address*, *Community & Organization*, *Khidmat & Seating Eligibility*).
  - Support multiple emails/phones with 1 default, strict email/phone validation, and Radar.com address autocomplete.
- **Event Master & Sign-Up**:
  - Support multiple concurrent active events, multiple days, multiple time slots per day, Gregorian + Hijri dates.
  - Event Master flags: `allow_multi_day`, `allow_other_location` (with Radar.com autocomplete), `is_slot_exclusive` (locks slot once signed up), `requires_raza` (auto-submits JotForm).
  - Prevent duplicate sign-ups unless existing sign-up is cancelled.
  - Send confirmation email via Brevo (with Resend fallback).
  - Allow all members to view sign-ups made by other members for any event.
- **Sherullah & Seat Master**:
  - Multi-sub-event structure with zone-based Seat Master (`VIP`, `Chair`, `Children`, `General`).
  - Only VIP members have pre-allocated permanent seats; all others sign up per day/sub-event.
  - Filter visible zones by member profile (`chair` -> Chair zone, `momkid`/`moms`/young children in family -> Children's zone, VIP -> VIP zone).
  - Build a responsive, interactive **movie-theater-style seat picker** with atomic booking.
- **UI/UX Standards**:
  - Responsive across mobile, tablet, and desktop.
  - Use **icons** for inline/row actions and **buttons** for primary actions.
  - All list/table views must use TanStack Table with **multi-column filtering**, **multi-column sorting**, and **in-row Change/Update/Delete** actions where appropriate.

### 5. Execution Order
Implement in phases: (1) DB schema + RLS + Excel ingestion script, (2) Auth + RBAC + Super Admin API Keys + Header/News widgets, (3) Member Profile + Reusable Data Table, (4) Event Master + Sign-up + JotForm + Brevo/Resend failover, (5) Sherullah Seat Master + Movie-Theater Seat Picker, (6) End-to-end verification and Vercel/Supabase deployment guide.
