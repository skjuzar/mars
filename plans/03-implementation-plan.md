# Implementation Plan: Community Event & Seating Management Web Application

## Phase 1: Project Foundation, Database & Excel Ingestion
1. **Repository & Environment Setup**
   - Initialize Next.js (App Router, TypeScript, Tailwind CSS, shadcn/ui, TanStack Table, Lucide Icons).
   - Provision **Supabase** project (PostgreSQL + Auth) and **Vercel** project.
   - Configure `APP_ENCRYPTION_SECRET` and Supabase URL/Anon/Service-Role environment variables.
2. **Database Schema & RLS Policies**
   - Apply SQL migrations for `member_profiles`, `member_contacts`, `events`, `event_days_slots`, `seat_zones`, `seats`, `event_signups`, and `api_keys_config`.
   - Implement Row-Level Security (RLS) enforcing Member, Admin, and Super Admin boundaries.
3. **Excel Data Ingestion (`FremontMumenaat List-1448.xlsx`)**
   - Build an idempotent TypeScript/Python ingestion script targeting the `onlinemain` sheet:
     - **Filter out** all columns starting with `XXXX-`.
     - Parse and normalize `ITS Number` (unique key) and `HOFIDs` (family key).
     - Normalize `Mobile No` (E.164/US formatting) and `Email Address` / `Email2` into `member_contacts`, setting primary email/mobile as `is_default = true`.
     - Map seating/profile flags (`Chair`, `Momkid`, `Moms`, `Org`, committees, address fields).
     - Upsert records into `member_profiles` and `member_contacts` with validation reporting for malformed/missing rows.

---

## Phase 2: Authentication, RBAC, Landing Page & Header/Footer Widgets
1. **Authentication & Closed-Loop Onboarding**
   - Implement Sign-In, Sign-Up (verified against `member_profiles` email/`ITS Number`), and Forgot Password flows via Supabase Auth.
   - Implement **Multi-Member & Family (`HOFIDs`) Resolution** on login so users can switch between/select any adult family member (`age >= 14`) associated with their login email or `HOFIDs`.
2. **Role-Based Navigation & Super Admin API Keys Menu**
   - Build responsive navigation shell with role-gated menus:
     - Member Menu (Events, My Family & Profile, My Sign-Ups)
     - Admin Menu (Event Master, Seat Master, Member Directory, Reports)
     - Super Admin Menu (API Keys Maintenance, Role Management)
   - Implement **API Keys Maintenance** page (AES-256-GCM encrypted storage for Brevo, Resend, Radar.com, JotForm).
3. **Persistent Global Widgets**
   - **Top-Right Header**: Dawoodi Bohra Hijri Date Converter + Radar.com IP Geolocation (City/Address) + Solar Namaz Timings (`Sihori End`, `Fajr`, `Zawal`, `Maghrib`).
   - **Landing Page & Bottom Section**: Cached live news feed from `thedawoodibohras.com/category/news-of-his-holiness/`.

---

## Phase 3: Member Profile UI & Data Tables
1. **Logical Member Profile View**
   - Group ingested fields into 4 clean, responsive cards: *Identity & Family*, *Contact & Address*, *Community & Organization*, *Khidmat & Seating Eligibility*.
   - Dynamic `Age` calculation from `YOB` and current date.
   - Multi-email & multi-phone management with **1 Default** toggle and strict validation.
   - **Radar.com** address autocomplete for `Street Name`, `City`, `State`, `Zip Code`.
2. **Reusable Data Table Component**
   - TanStack Table wrapper with multi-column filter, multi-column sort, responsive column visibility, and icon-based in-row Change/Update/Delete actions.

---

## Phase 4: Event Master, Sign-Up Workflow, JotForm & Email Failover
1. **Admin Event Master**
   - Create/Edit/Delete events with Gregorian + Hijri date picker, multi-day & multi-slot builder, `allow_multi_day`, `allow_other_location`, `is_slot_exclusive`, `requires_raza` + `jotform_id`.
2. **Member Event Sign-Up & Transparency**
   - Browse active events; select adult family member (`age >= 14`).
   - Enforce duplicate sign-up prevention (must cancel existing sign-up first) and exclusive slot locking.
   - Conditional custom location input with Radar.com autocomplete.
   - **JotForm Integration**: Auto-submit Raza permission on sign-up when `requires_raza = true`.
   - **Email Confirmation**: Send confirmation via **Brevo** with automatic **Resend** fallback.
   - **All Sign-Ups View**: Filterable/sortable table allowing all members to view who has signed up for each event.

---

## Phase 5: Sherullah & Interactive Movie-Theater Seat Master
1. **Admin Seat Master Builder**
   - Define zones (`VIP`, `Chair`, `Children`, `General`) and interactive 2D grid layouts (rows, seat numbers, aisles).
   - Assign permanent seats to VIP members (`vip_its_number`).
2. **Member Seat Selection Experience**
   - Profile-based zone filtering (e.g., `Chair` -> Chair Zone, `Momkid`/`Moms` or young children in `HOFIDs` -> Children's Zone, VIP -> VIP Zone).
   - Responsive movie-theater seat map UI with live availability, seat selection, and atomic PostgreSQL reservation (`UNIQUE` constraint preventing race-condition double bookings).

---

## Phase 6: QA, Security Audit & Production Deployment
1. **Verification & Testing**
   - Test RBAC boundaries (Member vs Admin vs Super Admin) at both UI and Supabase RLS levels.
   - Test Brevo → Resend failover using simulated quota exhaustion.
   - Test concurrent seat booking to verify atomic lock behavior.
   - Verify mobile responsiveness across all tables and the Seat Master grid.
2. **Deployment**
   - Deploy to **Vercel** production, run Excel ingestion against production **Supabase**, and verify Super Admin API key configuration.
