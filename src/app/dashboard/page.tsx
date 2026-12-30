"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, CheckCircle2, Trash2, Users, Armchair } from "lucide-react";
import { PortalShell, type FamilyContextState } from "@/components/PortalShell";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import { formatDualDate } from "@/lib/hijri";
import type { EventRecord, EventSignup } from "@/types/database";

export default function DashboardPage() {
  const [ctx, setCtx] = useState<FamilyContextState | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [signups, setSignups] = useState<EventSignup[]>([]);

  const loadData = () => {
    fetch("/api/events?includeUpcoming=true")
      .then((r) => r.json())
      .then((d) => setEvents(d.events || []))
      .catch(() => {});
    fetch("/api/signups")
      .then((r) => r.json())
      .then((d) => setSignups(d.signups || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  const familyItsSet = new Set((ctx?.familyMembers || []).map((m) => m.its_number));
  const todayLa = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
  }).format(new Date());
  const myFamilySignups = signups.filter(
    (s) =>
      familyItsSet.has(s.its_number) &&
      (!s.slot?.event_date || s.slot.event_date >= todayLa)
  );

  const handleCancel = async (id: string) => {
    const confirmed = await requestConfirm({
      title: "Cancel Sign-Up?",
      message: "Are you sure you want to cancel this event sign-up?",
      confirmLabel: "Cancel Sign-Up",
      variant: "danger",
    });
    if (!confirmed) return;
    await fetch(`/api/signups?id=${id}`, { method: "DELETE" });
    showToast("Sign-up cancelled.", "success");
    loadData();
  };

  return (
    <PortalShell onContextLoaded={setCtx}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Member Dashboard</h1>
            <p className="text-sm text-slate-600">
              Family members grouped by HOF ID &bull; Adult sign-up eligibility: Age 14+
            </p>
          </div>
          <Link
            href="/events"
            className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center gap-2"
          >
            <Calendar className="w-4 h-4" />
            <span>Browse &amp; Sign Up for Events</span>
          </Link>
        </div>

        {/* Family Roster */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-5 h-5 text-emerald-700" />
            <h2 className="font-bold text-slate-900">
              Family Members (HOF ID: {ctx?.familyMembers[0]?.hof_id || "—"})
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(ctx?.familyMembers || []).map((m) => (
              <div
                key={m.its_number}
                className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-sm text-slate-900">
                    {m.first_name} {m.last_name}
                  </div>
                  <div className="text-xs text-slate-500">
                    ITS: {m.its_number}
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        m.is_adult
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {m.is_adult ? "Adult (Eligible)" : "Under 14"}
                    </span>
                    {m.is_vip && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                        VIP Seat
                      </span>
                    )}
                    {m.chair && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800">
                        Chair
                      </span>
                    )}
                  </div>
                </div>
                <Link
                  href={`/profile?its=${m.its_number}`}
                  className="text-xs font-medium text-emerald-700 hover:underline shrink-0"
                >
                  Profile
                </Link>
              </div>
            ))}
          </div>
        </div>

        {/* Active Events & My Family Sign-Ups */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h2 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-emerald-700" />
              Active &amp; Upcoming Events ({events.length})
            </h2>
            <div className="space-y-3">
              {events.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No active or upcoming events at this time.
                </p>
              ) : (
                events.map((ev) => {
                  const regStartPst = ev.registration_start_at
                    ? new Date(ev.registration_start_at).toLocaleString("en-US", {
                        timeZone: "America/Los_Angeles",
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      }) + " PST"
                    : null;

                  return (
                    <div
                      key={ev.id}
                      className="p-3.5 rounded-lg border border-slate-200 hover:border-emerald-300 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-semibold text-sm text-slate-900 flex flex-wrap items-center gap-2">
                          {ev.title}
                          {ev.event_type === "sherullah" && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold uppercase flex items-center gap-1">
                              <Armchair className="w-3 h-3" /> Sherullah Seated
                            </span>
                          )}
                          {!ev.is_active && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                              Upcoming
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {ev.slots?.length || 0} day/time slot(s) &bull;{" "}
                          {ev.default_location || "Masjid / Custom"}
                        </div>
                        {!ev.is_active && regStartPst && (
                          <div className="text-[11px] font-medium text-amber-800 mt-1">
                            Registration starts: {regStartPst}
                          </div>
                        )}
                      </div>
                      {ev.is_active ? (
                        <Link
                          href="/events"
                          className="px-3 py-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold shrink-0"
                        >
                          Sign Up
                        </Link>
                      ) : (
                        <span className="px-3 py-1.5 rounded-md bg-slate-100 text-slate-500 text-xs font-semibold shrink-0">
                          Opens Soon
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h2 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-700" />
              My Family&apos;s Sign-Up Status ({myFamilySignups.length} Confirmed)
            </h2>
            <div className="space-y-2.5">
              {(ctx?.familyMembers || []).length === 0 ? (
                <p className="text-sm text-slate-500">Loading family members...</p>
              ) : (
                (ctx?.familyMembers || []).map((m) => {
                  const toTime24 = (slot?: EventSignup["slot"] | null): string => {
                    if (!slot) return "99:99";
                    if (slot.start_time) return slot.start_time.slice(0, 5);
                    const lbl = (slot.time_slot_label || "").trim();
                    const m12 = lbl.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
                    if (m12) {
                      let h = Number(m12[1]);
                      const min = m12[2];
                      const ap = m12[3].toUpperCase();
                      if (ap === "PM" && h < 12) h += 12;
                      if (ap === "AM" && h === 12) h = 0;
                      return `${String(h).padStart(2, "0")}:${min}`;
                    }
                    const m24 = lbl.match(/^(\d{1,2}):(\d{2})/);
                    if (m24) return `${m24[1].padStart(2, "0")}:${m24[2]}`;
                    return lbl || "99:99";
                  };
                  const memberSignups = myFamilySignups
                    .filter((s) => s.its_number === m.its_number)
                    .sort((a, b) => {
                      const dateCmp = (a.slot?.event_date || "").localeCompare(
                        b.slot?.event_date || ""
                      );
                      if (dateCmp !== 0) return dateCmp;
                      return toTime24(a.slot).localeCompare(toTime24(b.slot));
                    });
                  return (
                    <div
                      key={m.its_number}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50/40 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-slate-900">
                          {m.first_name} {m.last_name}{" "}
                          <span className="font-normal text-slate-500">
                            (ITS: {m.its_number})
                          </span>
                        </div>
                        {memberSignups.length > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                            Signed Up ({memberSignups.length})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-semibold">
                            {m.is_adult ? "Not Signed Up" : "Under 14"}
                          </span>
                        )}
                      </div>

                      {memberSignups.map((s) => {
                        const dual = s.slot?.event_date
                          ? formatDualDate(s.slot.event_date)
                          : null;
                        const evTitle =
                          events.find((e) => e.id === s.event_id)?.title || "Event";
                        return (
                          <div
                            key={s.id}
                            className="bg-white p-2.5 rounded-md border border-slate-200 flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                                <span>{evTitle}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    s.signup_role === "host"
                                      ? "bg-amber-100 text-amber-800"
                                      : s.signup_role === "co_host"
                                      ? "bg-teal-100 text-teal-800"
                                      : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {s.signup_role === "host"
                                    ? "Host"
                                    : s.signup_role === "co_host"
                                    ? "Co-host"
                                    : "Attendee"}
                                </span>
                              </div>
                              <div className="text-slate-600 mt-0.5">
                                {s.slot?.sub_event_name
                                  ? `${s.slot.sub_event_name} — `
                                  : ""}
                                {s.slot?.time_slot_label}{" "}
                                {dual ? `• ${dual.gregorian} (${dual.hijri})` : ""}
                              </div>
                              {s.seat && (
                                <div className="text-emerald-700 font-semibold mt-0.5">
                                  Seat: {s.seat.seat_number}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCancel(s.id)}
                              title="Cancel Sign-Up"
                              className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
