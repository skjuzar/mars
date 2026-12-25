# Functional Plan: Closed-Loop Community Event & Seating Management Web Application

## 1. Executive Summary
A responsive, closed-loop community web application designed to manage community events, member profiles, family-grouped registrations, and interactive movie-theater-style seating allocations (including the multi-sub-event **Sherullah** workflow). Access is restricted to verified community members via Role-Based Access Control (RBAC), with integrated Hijri/Gregorian calendars, location-aware Namaz timings, live community news, address autocomplete, Raza (JotForm) automation, and redundant email notifications.

---

## 2. User Roles & RBAC Visibility Matrix

| Role | Menu & View Visibility | Core Capabilities |
| :--- | :--- | :--- |
| **Member** | Member Menu only | View profile & family (`HOFIDs`), manage own default email/phone, browse active events, sign up adult family members (`age >= 14`), select seats (zone-filtered), view all members' sign-ups for an event, cancel own sign-ups. |
| **Admin** | Admin Menu + Member Menu | All Member capabilities + Create/Edit/Delete Events & Sub-events, configure Event Master rules (location, multi-day, Raza, exclusivity), configure Seat Master layouts & zones, assign VIP permanent seats, manage member profiles & roles (excluding Super Admin), view/export attendance & sign-up reports. |
| **Super Admin** | Super Admin Menu + Admin Menu + Member Menu | All Admin capabilities + Exclusive access to the **API Keys Management** menu (Brevo, Resend, Radar.com, JotForm, etc.), system-wide audit logs, and Super Admin role assignment. |

---

## 3. Public Landing Page & Persistent Header/Footer Features

### 3.1 Landing Page (Pre-Sign-In)
- **Sign-In / Sign-Up / Forgot Password** portal.
- **Live News Feed**: Automatically extracts and displays recent articles/updates from `https://www.thedawoodibohras.com/category/news-of-his-holiness/` (cached server-side and refreshed periodically).
- **Header Widget (Top Right)**: Displays current **Hijri Date** (using the Dawoodi Bohra Hijri Date Converter logic) alongside **Namaz Timings** based on the visitor's IP address & resolved location (City/Address):
  - **Sihori End** = Start of Astronomical Twilight
  - **Fajr** = Sunrise
  - **Zawal** = Solar Noon
  - **Maghrib** = Sunset

### 3.2 Post-Sign-In Layout
- **Top Bar**: App navigation (role-scoped menus), active user/family indicator, and the **Top-Right Hijri Date + Location + Namaz Timings** widget.
- **Bottom Section**: Persistent **Live News Feed** from `thedawoodibohras.com` visible below the main workspace.

---

## 4. Authentication & Member Selection Flow
1. **Closed-Loop Sign-Up & Forgot Password**:
   - Users register or log in using their **Email Address**.
   - New sign-ups are validated against existing pre-ingested `ITS Number` / `Email Address` records in the Member Profile directory (or placed in pending verification for Admin approval if unmatched).
   - Standard **Forgot Password** flow via email reset link.
2. **Multi-Member Email & Family (`HOFIDs`) Resolution**:
   - Because a single email address may be shared across multiple family members (or multiple records share a `HOFIDs`), upon login the system queries all members matching the login email AND all family members grouped under the same `HOFIDs`.
   - The user is presented with a **Member Switcher / Selector** showing all eligible family members.
   - **Adult Rule**: Only members with `Age >= 14` (dynamically calculated from `YOB` and current date) are eligible for event sign-up. Minors (`Age < 14`) are displayed in the family roster for visibility (e.g., to determine Children's Zone eligibility) but cannot be independently signed up.

---

## 5. Member Profile Management & Data Ingestion

### 5.1 Logical UI Sections (Mapped from `FremontMumenaat List-1448.xlsx` — `onlinemain` sheet)
All columns prefixed with `XXXX-` are **ignored** during ingestion and UI rendering. Remaining fields are organized into logical sections:

1. **Identity & Family**
   - `ITS Number` (Unique Primary Key), `HOFIDs` (Family Group ID), `Title`, `First Name`, `Middle`, `LastName`, `YOB`, `Age` (dynamically computed: `Current Year - YOB`, refined by current date), `Guest`.
2. **Contact & Address**
   - `Email Address`, `Email2` (supports multiple emails; **one** marked as Default for communication).
   - `Mobile No` (supports multiple phones; **one** marked as Default for communication).
   - `Street Name`, `Apt/Unit No`, `City`, `State`, `Zip Code` (integrated with **Radar.com** address autocomplete).
   - Strict validation on all Phone Number and Email Address inputs.
3. **Community & Organization**
   - `Org` (e.g., `SWA`, `BWA`, `BEZ`, `TUM`, `HUN`), `Mdr#`, `MdrNm`, `Haafiz`, `Prime`.
4. **Khidmat, Committees & Seating Eligibility**
   - `Chair` (elderly/chair seating indicator), `Momkid`, `Moms` (mother with small child indicator).
   - `Ckng#`, `Jaman Group`, `Lead`, `Masjid Safai`, `Moallima`, `Roti Comm`, `Riba`, `Zakeraat`, `Zakeraat Party`, `Zakeraat ID`, `Muntasebaat`.

---

## 6. Event Management & Sign-Up Workflow

### 6.1 Event Master Configuration (Admin)
- **Active Events**: Multiple events can be active simultaneously.
- **Calendar Dual-Display**: Every event date is managed and displayed in **Gregorian** and its corresponding **Hijri** date.
- **Day & Time Slots**: Admins define events by day, supporting multiple time slots per day (e.g., *Morning*, *Evening*).
- **Event Master Flags**:
  - **Location Mode**: `Fixed Location` (predefined venue) OR `Member Choice` (member can choose the fixed location or specify another location using Radar.com address autocomplete).
  - **Multi-Day Sign-Up**: Boolean flag defining whether a member can sign up for multiple days in a single flow or must sign up day-by-day.
  - **Slot Exclusivity**: When a member signs up for an exclusive day/time slot (e.g., hosting an event), that day and time slot is locked and cannot be signed up for by other members.
  - **Raza (Permission) Required**: Boolean flag. If enabled, upon event sign-up, the system automatically populates and submits the existing **JotForm** with the member's and event's details.

### 6.2 Member Sign-Up & Transparency Rules
- **Duplicate Prevention**: If a member is already signed up for an event/day/slot, they are blocked from signing up again unless they **cancel** their existing sign-up first.
- **Confirmation Email**: Immediately upon sign-up, an email (via Brevo primary / Resend fallback) is sent to the member's default email with event details, date (Gregorian + Hijri), time slot, location, seat number (if applicable), and Raza status.
- **Community Sign-Up Visibility**: All logged-in members can view the list of sign-ups made by other members for any given event.

---

## 7. Seating Allocation & "Sherullah" Seat Master

### 7.1 Seating Zones & Profile-Based Visibility
- **VIP Zone**: Pre-allocated permanent seats assigned by Admin to VIP members. *Only VIP members have pre-allocated seats*; all other members must sign up per day/sub-event.
- **Chair Zone**: Automatically visible/assigned to elderly members or members with `Chair = y` in their profile.
- **Children's Zone**: Dedicated seating block visible to members with small children (`Momkid` / `Moms` / minor children in `HOFIDs` family).
- **General Zone**: Standard seating for all other adult members.

### 7.2 Sherullah Event & Movie-Theater Seat Selection
- **Sherullah** is a flagship event containing **multiple sub-events** (e.g., *Fajr*, *Zohar/Asr*, *Maghrib/Isha*, *Waz/Majlis*).
- **Seat Master (Admin)**:
  - Defines named **Zones** (VIP, Chair, Children's, General) and configures interactive 2D seat grids (rows, seat numbers, aisles, blocked/unavailable seats).
  - Links zone access rules to member profile attributes.
- **Movie-Theater Seat Picker (Member)**:
  - Members only see the zone(s) they are eligible for based on their profile.
  - Interactive visual seat map displays seat states: *Available*, *Selected*, *Occupied (with hover/status)*, *VIP Pre-Allocated*, *Wheelchair/Chair*.
  - Member clicks an available seat to select it, confirms sign-up, and receives their assigned seat number in the confirmation email.

---

## 8. UI / UX & Table Interaction Standards
- **Responsive Design**: Full support for desktop, tablet, and mobile viewports (including pan/zoom/scroll for the Seat Master grid on mobile).
- **Icons vs. Buttons**:
  - **Icons** with tooltips for row/inline actions (Edit, Delete, Cancel Sign-Up, View Details, Select Seat, Set Default).
  - **Buttons** for primary/form actions (Sign In, Sign Up, Submit, Save Event, Confirm Seat).
- **Data Tables**: Every list view (Members, Events, Sign-Ups, Seat Master, API Keys) supports:
  - **Multi-column filtering** (text search, dropdowns, date ranges).
  - **Multi-column sorting**.
  - **In-row Change / Update / Delete** actions where appropriate for the user's role.
