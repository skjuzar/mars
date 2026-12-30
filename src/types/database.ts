export type UserRole = "member" | "admin" | "super_admin";

export interface MemberProfile {
  its_number: string;
  hof_id: string;
  title: string | null;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  yob: number;
  age?: number;
  is_adult?: boolean;
  is_sherullah_eligible?: boolean;
  guest: boolean;

  street_name: string | null;
  apt_unit_no: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  latitude: number | null;
  longitude: number | null;

  org: string | null;
  mdr_no: string | null;
  mdr_nm: string | null;
  haafiz: string | null;
  prime: string | null;

  chair: boolean;
  momkid: string | null;
  moms: string | null;
  ckng_no: string | null;
  jaman_group: string | null;
  lead: string | null;
  masjid_safai: string | null;
  moallima: string | null;
  roti_comm: string | null;
  riba: string | null;
  zakeraat: string | null;
  zakeraat_party: string | null;
  zakeraat_id: string | null;
  muntasebaat: string | null;

  is_vip: boolean;
  role: UserRole;
  admin_access_mode?: "full" | "custom";
  admin_permissions?: string[];
  auth_user_id: string | null;
  contacts?: MemberContact[];
}

export interface MemberContact {
  id: string;
  its_number: string;
  contact_type: "email" | "phone";
  contact_value: string;
  is_default: boolean;
}

export type EmailTriggerType =
  | "signup_confirmation"
  | "cohost_joined"
  | "cohost_cancelled"
  | "event_created_announcement"
  | "signup_email_verification"
  | "signup_approved"
  | "signup_rejected"
  | "sherullah_phase1_reminder"
  | "sherullah_phase1_confirmation"
  | "sherullah_phase2_open"
  | "sherullah_waitlist_seat_assigned"
  | "sherullah_noshow_hadiya_thanks"
  | "sherullah_phase3_seat_published";

export interface EmailTemplate {
  id: string;
  template_name: string;
  trigger_type: EmailTriggerType;
  subject_template: string;
  body_template: string;
  is_default: boolean;
  is_active: boolean;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type SherullahPhase = "phase_1" | "phase_2" | "phase_3";

export type EventType =
  | "standard"
  | "sherullah"
  | "jaman_serving"
  | "masjid_cleaning";

export interface EventRecord {
  id: string;
  title: string;
  description: string | null;
  event_type: EventType;
  allow_multi_day: boolean;
  allow_other_location: boolean;
  default_location: string | null;
  requires_raza: boolean;
  jotform_id: string | null;
  is_slot_exclusive: boolean;
  is_active: boolean;
  registration_start_at: string | null;
  registration_end_at?: string | null;
  phase2_start_at?: string | null;
  phase3_start_at?: string | null;
  reminder_sent_at?: string | null;
  quotas_calculated_at?: string | null;
  sherullah_phase?: SherullahPhase;
  max_co_hosts?: number;
  slots?: EventSlot[];
  template_overrides?: Partial<Record<EmailTriggerType, string>>;
}

export interface SherullahRegistration {
  id: string;
  event_id: string;
  its_number: string;
  chair_needed: boolean;
  daily: boolean;
  weekend_only: boolean;
  layali_fadhela: boolean;
  lailat_ul_qadr: boolean;
  jaali_eligible: boolean;
  jaali_ineligible_reasons?: string[];
  jaali_requested: boolean;
  jaali_quota_days: number;
  created_at?: string;
}

export interface EventSlot {
  id: string;
  event_id: string;
  sub_event_name: string | null;
  event_date: string;
  time_slot_label: string;
  start_time: string | null;
  end_time: string | null;
  capacity: number | null;
  attendee_signup_needed?: boolean;
  seat_master_enabled?: boolean;
  seat_master_version_id?: string | null;
  seat_master_collection_id?: string | null;
  is_lailat_ul_qadr?: boolean;
  assigned_rule_ids?: string[];
  assigned_rule_set_ids?: string[];
}

export interface RuleSetItem {
  id: string;
  rule_set_id: string;
  rule_id: string;
  sequence_no: number;
  rule?: SeatingRule;
}

export interface RuleSet {
  id: string;
  rule_set_name: string;
  description: string | null;
  is_active: boolean;
  items?: RuleSetItem[];
  created_by?: string | null;
  created_at?: string;
}

export interface SeatingRule {
  id: string;
  rule_name: string;
  description: string | null;
  rule_kind:
    | "custom"
    | "jaali_eligibility_by_age"
    | "jaali_eligibility_by_profile"
    | "jaali_eligibility_by_attendance";
  scope: "member" | "hof_family";
  profile_field: string;
  operator: "eq" | "neq" | "lte" | "gte" | "lt" | "gt";
  compare_value: string;
  action: "allow_only" | "block";
  target_seat_types: string[];
  sequence_no?: number;
  stop_on_match?: boolean;
  is_active: boolean;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface SeatMasterVersion {
  id: string;
  version_name: string;
  description: string | null;
  is_active: boolean;
  created_by?: string | null;
  created_at?: string;
}

export interface SeatMasterCollectionItem {
  id: string;
  collection_id: string;
  version_id: string;
  sort_order: number;
  version?: SeatMasterVersion;
}

export interface SeatMasterCollection {
  id: string;
  collection_name: string;
  description: string | null;
  is_active: boolean;
  items?: SeatMasterCollectionItem[];
  created_by?: string | null;
  created_at?: string;
}

export interface SeatZone {
  id: string;
  event_id?: string | null;
  version_id?: string | null;
  zone_name: string;
  zone_type: "vip" | "chair" | "children" | "jaali" | "general";
  floor_name?: string;
  row_band?: number;
  position?: "left" | "middle" | "right" | "full";
  start_row?: number;
  seat_prefix?: string | null;
  walkway_gap?: boolean;
  layout_rows: number;
  layout_cols: number;
  seats?: Seat[];
}

export type SeatType =
  | "general"
  | "jaali"
  | "chair"
  | "plus_child"
  | "child"
  | "vip"
  | "aisle"
  | "blocked"
  | "standard";

export interface Seat {
  id: string;
  zone_id: string;
  row_label: string;
  seat_number: string;
  grid_x: number;
  grid_y: number;
  seat_type: SeatType;
  vip_its_number: string | null;
  is_occupied?: boolean;
  occupied_by?: string;
}

export interface EventSignup {
  id: string;
  event_id: string;
  slot_id: string;
  its_number: string;
  seat_id: string | null;
  signup_role: "host" | "co_host" | "attendee";
  custom_location: string | null;
  raza_status: "not_required" | "submitted" | "failed";
  jotform_submission_id: string | null;
  status: "confirmed" | "cancelled";
  seat_published?: boolean;
  seat_pinned?: boolean;
  created_at: string;
  member?: Pick<MemberProfile, "its_number" | "first_name" | "last_name" | "hof_id">;
  slot?: EventSlot;
  seat?: Pick<Seat, "id" | "row_label" | "seat_number">;
}

export type ZoneFillDirection = "col_down_ltr" | "row_ltr" | "col_down_rtl";

export interface ZoneStep {
  zone_name: string;
  fill_direction?: ZoneFillDirection;
  seat_type?: string;
}

export interface Phase3SeatingRule {
  id: string;
  rule_name: string;
  priority_no: number;
  condition_type:
    | "vip"
    | "chair"
    | "chair_age_gte"
    | "plus_child"
    | "age_range"
    | "title"
    | "hof_riba"
    | "general_age_gte"
    | "general"
    | "custom";
  condition_config: Record<string, unknown>;
  target_seat_type: "vip" | "chair" | "plus_child" | "child" | "general" | null;
  target_zone_name: string | null;
  zone_steps?: ZoneStep[];
  sort_order?: string;
  is_active: boolean;
  created_at?: string;
}

export interface LqCompanionSeat {
  id: string;
  event_id: string;
  slot_id: string;
  guardian_its_number: string;
  seat_id: string;
  label: string;
  full_name?: string;
}

export interface NewsArticle {
  title: string;
  url: string;
  date: string;
  excerpt: string;
  imageUrl?: string;
}
