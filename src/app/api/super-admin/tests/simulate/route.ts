import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateAgeFromYob } from "@/lib/validation";
import {
  computeSherullahQuota,
  evaluateJaaliEligibility,
  isWeekendDateStr,
} from "@/lib/sherullah";
import type { MemberProfile } from "@/types/database";

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Super Admin access required." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const eventId = String(body.event_id || "");
  const dailyPct = Number(body.daily_pct ?? 0);
  const weekendLfLqPct = Number(body.weekend_lf_lq_pct ?? 0);
  const lfLqPct = Number(body.lf_lq_pct ?? 0);
  const lqOnlyPct = Number(body.lq_only_pct ?? 0);
  const chairPct = Number(body.chair_pct ?? 0);
  const guestPct = Number(body.guest_pct ?? 0);

  if (!eventId) {
    return NextResponse.json({ error: "Please select a Sherullah Event." }, { status: 400 });
  }

  const sum = dailyPct + weekendLfLqPct + lfLqPct + lqOnlyPct;
  if (Math.abs(sum - 100) > 0.001) {
    return NextResponse.json(
      { error: `Attendance percentages must sum to 100% (currently ${sum}%).` },
      { status: 400 }
    );
  }
  if (chairPct < 0 || chairPct > 100 || guestPct < 0 || guestPct > 100) {
    return NextResponse.json(
      { error: "Chair % and Guest % must be between 0 and 100." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const [{ data: ev }, { data: slots }, { data: membersRaw }] = await Promise.all([
    admin.from("events").select("id, title, event_type").eq("id", eventId).single(),
    admin
      .from("event_days_slots")
      .select("id, event_date, sub_event_name, is_lailat_ul_qadr")
      .eq("event_id", eventId),
    admin.from("member_profiles").select("*"),
  ]);

  if (!ev || ev.event_type !== "sherullah") {
    return NextResponse.json(
      { error: "Selected event must be a Sherullah event." },
      { status: 404 }
    );
  }

  const allSlots = slots || [];
  if (allSlots.length === 0) {
    return NextResponse.json(
      { error: "Selected event has no Day/Slots configured." },
      { status: 400 }
    );
  }

  const allMembers = (membersRaw || []) as MemberProfile[];
  const byHof = new Map<string, MemberProfile[]>();
  for (const m of allMembers) {
    if (!byHof.has(m.hof_id)) byHof.set(m.hof_id, []);
    byHof.get(m.hof_id)!.push(m);
  }

  const adults = shuffle(
    allMembers.filter((m) => calculateAgeFromYob(m.yob) >= 14)
  );
  const total = adults.length;
  if (total === 0) {
    return NextResponse.json({ error: "No adult members found." }, { status: 400 });
  }

  const nDaily = Math.round((total * dailyPct) / 100);
  const nWeekend = Math.round((total * weekendLfLqPct) / 100);
  const nLf = Math.round((total * lfLqPct) / 100);
  const nLq = Math.max(0, total - nDaily - nWeekend - nLf);

  const buckets: Array<{
    key: "daily" | "weekend_lf_lq" | "lf_lq" | "lq_only";
    members: MemberProfile[];
    daily: boolean;
    weekend_only: boolean;
    layali_fadhela: boolean;
    lailat_ul_qadr: boolean;
  }> = [
    {
      key: "daily",
      members: adults.slice(0, nDaily),
      daily: true,
      weekend_only: false,
      layali_fadhela: false,
      lailat_ul_qadr: true,
    },
    {
      key: "weekend_lf_lq",
      members: adults.slice(nDaily, nDaily + nWeekend),
      daily: false,
      weekend_only: true,
      layali_fadhela: true,
      lailat_ul_qadr: true,
    },
    {
      key: "lf_lq",
      members: adults.slice(nDaily + nWeekend, nDaily + nWeekend + nLf),
      daily: false,
      weekend_only: false,
      layali_fadhela: true,
      lailat_ul_qadr: true,
    },
    {
      key: "lq_only",
      members: adults.slice(nDaily + nWeekend + nLf, nDaily + nWeekend + nLf + nLq),
      daily: false,
      weekend_only: false,
      layali_fadhela: false,
      lailat_ul_qadr: true,
    },
  ];

  // Clear previous registrations/signups/waitlist on this Test Event only
  await Promise.all([
    admin.from("sherullah_jaali_waitlist").delete().eq("event_id", eventId),
    admin.from("event_signups").delete().eq("event_id", eventId),
    admin.from("sherullah_member_registrations").delete().eq("event_id", eventId),
  ]);

  const regRows: Array<Record<string, unknown>> = [];
  const signupRows: Array<Record<string, unknown>> = [];

  let totalChair = 0;
  let totalGuest = 0;
  let jaaliEligibleCount = 0;
  let jaaliIneligibleCount = 0;

  for (const b of buckets) {
    const bLen = b.members.length;
    const chairCountInBucket = Math.round((bLen * chairPct) / 100);
    const guestCountInBucket = Math.round((bLen * guestPct) / 100);

    const chairSet = new Set(
      shuffle(b.members)
        .slice(0, chairCountInBucket)
        .map((m) => m.its_number)
    );
    const guestSet = new Set(
      shuffle(b.members)
        .slice(0, guestCountInBucket)
        .map((m) => m.its_number)
    );

    const matchingSlotIds = allSlots
      .filter((s) => {
        if (b.daily) return true;
        if (b.weekend_only && isWeekendDateStr(s.event_date)) return true;
        if (
          b.layali_fadhela &&
          /\bsherullah\s+(16|18|20)\b/i.test(s.sub_event_name || "")
        ) {
          return true;
        }
        if (b.lailat_ul_qadr && s.is_lailat_ul_qadr) return true;
        return false;
      })
      .map((s) => s.id);

    for (const m of b.members) {
      const chairNeeded = chairSet.has(m.its_number);
      const simGuest = guestSet.has(m.its_number);
      if (chairNeeded) totalChair += 1;
      if (simGuest) totalGuest += 1;

      const simulatedMember: MemberProfile = {
        ...m,
        guest: Boolean(m.guest || simGuest),
        chair: Boolean(chairNeeded),
      };

      const { eligible, reasons } = await evaluateJaaliEligibility({
        admin,
        member: simulatedMember,
        familyInHof: byHof.get(m.hof_id) || [simulatedMember],
        chairNeeded,
        attendance: {
          daily: b.daily,
          weekend_only: b.weekend_only,
          layali_fadhela: b.layali_fadhela,
          lailat_ul_qadr: b.lailat_ul_qadr,
        },
      });

      if (eligible) jaaliEligibleCount += 1;
      else jaaliIneligibleCount += 1;

      const jaaliRequested = eligible && (b.daily || b.weekend_only);

      regRows.push({
        event_id: eventId,
        its_number: m.its_number,
        chair_needed: chairNeeded,
        daily: b.daily,
        weekend_only: b.weekend_only,
        layali_fadhela: b.layali_fadhela,
        lailat_ul_qadr: b.lailat_ul_qadr,
        jaali_eligible: eligible,
        jaali_ineligible_reasons: reasons,
        jaali_requested: jaaliRequested,
        jaali_quota_days: 0,
      });

      for (const slotId of matchingSlotIds) {
        signupRows.push({
          event_id: eventId,
          slot_id: slotId,
          its_number: m.its_number,
          signed_up_by_auth_id: ctx.user.id,
          seat_id: null,
          signup_role: "attendee",
          raza_status: "not_required",
          status: "confirmed",
          seat_published: false,
        });
      }
    }
  }

  for (let i = 0; i < regRows.length; i += 200) {
    await admin
      .from("sherullah_member_registrations")
      .insert(regRows.slice(i, i + 200));
  }
  for (let i = 0; i < signupRows.length; i += 500) {
    await admin.from("event_signups").insert(signupRows.slice(i, i + 500));
  }

  const quotaPreview = await computeSherullahQuota(admin, eventId);

  return NextResponse.json({
    success: true,
    eventTitle: ev.title,
    totalAdults: total,
    bucketCounts: {
      daily: buckets[0].members.length,
      weekend_lf_lq: buckets[1].members.length,
      lf_lq: buckets[2].members.length,
      lq_only: buckets[3].members.length,
    },
    totalChair,
    totalGuest,
    jaaliEligibleCount,
    jaaliIneligibleCount,
    totalSignupsInserted: signupRows.length,
    quotaPreview,
  });
}
