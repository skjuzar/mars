import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";

const DEFAULTS: {
  show_news_feed_after_signin: boolean;
  allow_secondary_contacts: boolean;
  event_announcement_min_age: number;
  use_mars_logo_image: boolean;
  jaali_child_max_age: number;
  jaali_adult_min_age: number;
  jaali_adult_max_age: number;
  jaali_profile_max_excluded_age: number;
  sherullah_reserved_jaali_per_day: number;
  sherullah_waitlist_bonus_cap_pct: number;
  sherullah_edit_lockout_hours: number;
  lq_child_zone_min_age: number;
  lq_child_zone_max_age: number;
  lq_infant_max_age: number;
  session_idle_timeout_minutes: number;
  import_av_scan_enabled: boolean;
  import_av_fail_closed: boolean;
  import_av_block_macros: boolean;
  audit_log_retention_days: number;
} = {
  show_news_feed_after_signin: true,
  allow_secondary_contacts: true,
  event_announcement_min_age: 18,
  use_mars_logo_image: true,
  jaali_child_max_age: 6,
  jaali_adult_min_age: 18,
  jaali_adult_max_age: 60,
  jaali_profile_max_excluded_age: 13,
  sherullah_reserved_jaali_per_day: 1,
  sherullah_waitlist_bonus_cap_pct: 25,
  sherullah_edit_lockout_hours: 4,
  lq_child_zone_min_age: 7,
  lq_child_zone_max_age: 12,
  lq_infant_max_age: 3,
  session_idle_timeout_minutes: 30,
  import_av_scan_enabled: false,
  import_av_fail_closed: true,
  import_av_block_macros: true,
  audit_log_retention_days: 30,
};

const NUMERIC_KEYS = [
  "event_announcement_min_age",
  "jaali_child_max_age",
  "jaali_adult_min_age",
  "jaali_adult_max_age",
  "jaali_profile_max_excluded_age",
  "sherullah_reserved_jaali_per_day",
  "sherullah_waitlist_bonus_cap_pct",
  "sherullah_edit_lockout_hours",
  "lq_child_zone_min_age",
  "lq_child_zone_max_age",
  "lq_infant_max_age",
  "session_idle_timeout_minutes",
  "audit_log_retention_days",
] as const;

export async function GET() {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("app_settings")
      .select("setting_key, setting_value");

    if (error || !data) {
      return NextResponse.json(DEFAULTS);
    }

    const result: Record<string, boolean | number> = { ...DEFAULTS };
    for (const row of data) {
      if ((NUMERIC_KEYS as readonly string[]).includes(row.setting_key)) {
        const num = Number(row.setting_value);
        result[row.setting_key] =
          Number.isFinite(num) && num >= 0
            ? num
            : (DEFAULTS[row.setting_key as keyof typeof DEFAULTS] as number);
      } else {
        result[row.setting_key] = Boolean(row.setting_value);
      }
    }
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(DEFAULTS);
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Super Admin access required" },
      { status: 403 }
    );
  }

  const body = await request.json();
  const key = String(body.setting_key || "");
  if (
    ![
      "show_news_feed_after_signin",
      "allow_secondary_contacts",
      "event_announcement_min_age",
      "use_mars_logo_image",
      "jaali_child_max_age",
      "jaali_adult_min_age",
      "jaali_adult_max_age",
      "jaali_profile_max_excluded_age",
      "sherullah_reserved_jaali_per_day",
      "sherullah_waitlist_bonus_cap_pct",
      "sherullah_edit_lockout_hours",
      "lq_child_zone_min_age",
      "lq_child_zone_max_age",
      "lq_infant_max_age",
      "session_idle_timeout_minutes",
      "import_av_scan_enabled",
      "import_av_fail_closed",
      "import_av_block_macros",
      "audit_log_retention_days",
    ].includes(key)
  ) {
    return NextResponse.json({ error: "Invalid setting_key" }, { status: 400 });
  }

  const valueToSave = (NUMERIC_KEYS as readonly string[]).includes(key)
    ? Math.max(0, Math.floor(Number(body.setting_value) || 0))
    : Boolean(body.setting_value);

  const admin = createAdminClient();
  const { error } = await admin.from("app_settings").upsert(
    {
      setting_key: key,
      setting_value: valueToSave,
      updated_by: ctx.user.email,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "setting_key" }
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
