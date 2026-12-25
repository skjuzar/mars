"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ListOrdered,
  Search,
  Send,
  UserPlus,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { formatDualDate } from "@/lib/hijri";
import type { EventRecord, EventSlot, UserRole } from "@/types/database";

interface WaitlistRow {
  id: string;
  slot_id: string;
  its_number: string;
  member_name?: string;
  hof_id?: string;
  priority_tier: number;
  status: "pending" | "assigned" | "cancelled";
  seat_number?: string;
  registered_at: string;
  position: number | null;
}

interface AssignedSeatRow {
  signup_id: string;
  its_number: string;
  member_name: string;
  hof_id: string;
  seat_id: string;
  seat_number: string;
}

type SlotMeta = EventSlot & {
  total_jaali_seats: number;
  reserved_jaali_seats: number;
  open_jaali_seats_including_reserved: number;
  available_jaali_seats: number;
};

export default function AdminJaaliWaitlistPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [eventId, setEventId] = useState("");
  const [slots, setSlots] = useState<SlotMeta[]>([]);
  const [slotId, setSlotId] = useState("");
  const [waitlist, setWaitlist] = useState<WaitlistRow[]>([]);
  const [assignedSeats, setAssignedSeats] = useState<AssignedSeatRow[]>([]);
  const [seatSearch, setSeatSearch] = useState("");
  const [manualIts, setManualIts] = useState("");
  const [includeReserved, setIncludeReserved] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );
  const [confirmHadiya, setConfirmHadiya] = useState<{
    seat: AssignedSeatRow;
    waitlistId: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/events?all=true")
      .then((r) => r.json())
      .then((d) => {
        const shEvents: EventRecord[] = (d.events || []).filter(
          (e: EventRecord) => e.event_type === "sherullah"
        );
        setEvents(shEvents);
        if (shEvents.length > 0) setEventId(shEvents[0].id);
      })
      .catch(() => {});
  }, []);

  const loadSlotData = async (evId: string, slId?: string) => {
    if (!evId) return;
    const url = slId
      ? `/api/sherullah?eventId=${evId}&slotId=${slId}`
      : `/api/sherullah?eventId=${evId}`;
    const res = await fetch(url);
    if (!res.ok) return;
    const data = await res.json();
    const nonLqSlots: SlotMeta[] = (data.slots || []).filter(
      (s: SlotMeta) => !s.is_lailat_ul_qadr
    );
    setSlots(nonLqSlots);
    setWaitlist(data.waitlist || []);
    setAssignedSeats(data.assignedSeats || []);

    if (!slId && nonLqSlots.length > 0) {
      const todayStr = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Los_Angeles",
      }).format(new Date());
      const todaySlot = nonLqSlots.find((s) => s.event_date === todayStr);
      const nextId = todaySlot?.id || nonLqSlots[0].id;
      setSlotId(nextId);
      const res2 = await fetch(`/api/sherullah?eventId=${evId}&slotId=${nextId}`);
      if (res2.ok) {
        const d2 = await res2.json();
        setWaitlist(d2.waitlist || []);
        setAssignedSeats(d2.assignedSeats || []);
      }
    }
  };

  useEffect(() => {
    if (eventId) loadSlotData(eventId);
  }, [eventId]);

  useEffect(() => {
    if (eventId && slotId) loadSlotData(eventId, slotId);
  }, [slotId]);

  useEffect(() => {
    if (!confirmHadiya) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmHadiya(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmHadiya]);

  const activeSlot = slots.find((s) => s.id === slotId) || null;

  const pendingWaitlist = useMemo(
    () =>
      waitlist.filter(
        (w) => w.slot_id === slotId && w.status === "pending"
      ),
    [waitlist, slotId]
  );

  const filteredAssigned = useMemo(() => {
    const q = seatSearch.trim().toLowerCase();
    if (!q) return assignedSeats;
    return assignedSeats.filter(
      (a) =>
        a.seat_number.toLowerCase().includes(q) ||
        a.its_number.toLowerCase().includes(q) ||
        a.member_name.toLowerCase().includes(q)
    );
  }, [assignedSeats, seatSearch]);

  const handleManualAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventId || !slotId || !manualIts.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/sherullah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "manual_assign_jaali",
          event_id: eventId,
          slot_id: slotId,
          its_number: manualIts.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "error", text: data.error || "Assignment failed." });
      } else {
        setMsg({
          type: "success",
          text: `Assigned Seat ${data.seat_number} to ITS ${manualIts.trim()} and sent email.`,
        });
        setManualIts("");
        await loadSlotData(eventId, slotId);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseWaitlist = async () => {
    if (!eventId || !slotId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/sherullah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "release_waitlist_for_day",
          event_id: eventId,
          slot_id: slotId,
          include_reserved: includeReserved,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "error", text: data.error || "Release failed." });
      } else {
        setMsg({
          type: "success",
          text: `Released waitlist: ${data.assignedCount ?? 0} seat(s) assigned and notified.`,
        });
        await loadSlotData(eventId, slotId);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmHadiya = async () => {
    if (!confirmHadiya || !eventId || !slotId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/sherullah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reassign_noshow_hadiya",
          event_id: eventId,
          slot_id: slotId,
          noshow_signup_id: confirmHadiya.seat.signup_id,
          waitlist_id: confirmHadiya.waitlistId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "error", text: data.error || "Reassignment failed." });
      } else {
        setMsg({
          type: "success",
          text: `Seat ${data.seat_number} reassigned as Hadiya from ITS ${data.hadiya_from} to ITS ${data.assigned_to}. Both emails sent.`,
        });
        setConfirmHadiya(null);
        await loadSlotData(eventId, slotId);
      }
    } finally {
      setBusy(false);
    }
  };

  const tierLabel = (tier: number) =>
    tier === 1
      ? "P1: Newly Eligible"
      : tier === 2
      ? "P2: Unused Quota"
      : "P3: Bonus";

  return (
    <PortalShell onContextLoaded={(ctx) => setRole(ctx.role)}>
      {role && role !== "admin" && role !== "super_admin" ? (
        <div className="bg-white rounded-xl border border-rose-200 p-6 text-sm text-rose-700">
          Access Denied: Admin or Super Admin role required.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center gap-2.5">
            <ListOrdered className="w-6 h-6 text-emerald-700" />
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Admin: Jaali No-Show &amp; Waitlist
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Manage day-of waitlist releases and reassign no-show Jaali seats as
                Hadiya.
              </p>
            </div>
          </div>

          {msg && (
            <div
              role="alert"
              className={`p-3 rounded-xl text-xs sm:text-sm font-medium border ${
                msg.type === "error"
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              {msg.text}
            </div>
          )}

          {/* Event & Day/Slot Picker */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="wl-event"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Sherullah Event
              </label>
              <select
                id="wl-event"
                value={eventId}
                onChange={(e) => {
                  setEventId(e.target.value);
                  setSlotId("");
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="wl-slot"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Event Day / Slot
              </label>
              <select
                id="wl-slot"
                value={slotId}
                onChange={(e) => setSlotId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {slots.map((s) => {
                  const d = formatDualDate(s.event_date);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.sub_event_name || "Day"} — {d.gregorian} ({d.hijri})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {activeSlot && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-white rounded-xl border border-slate-200 p-3">
                <span className="text-slate-600 block">Total Jaali Seats</span>
                <span className="text-lg font-extrabold text-slate-900">
                  {activeSlot.total_jaali_seats}
                </span>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3">
                <span className="text-slate-600 block">Reserved</span>
                <span className="text-lg font-extrabold text-amber-700">
                  {activeSlot.reserved_jaali_seats}
                </span>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3">
                <span className="text-slate-600 block">Open (Incl. Reserved)</span>
                <span className="text-lg font-extrabold text-emerald-700">
                  {activeSlot.open_jaali_seats_including_reserved}
                </span>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3">
                <span className="text-slate-600 block">Pending Waitlist</span>
                <span className="text-lg font-extrabold text-purple-700">
                  {pendingWaitlist.length}
                </span>
              </div>
            </div>
          )}

          {/* Super Admin Day-Of Controls */}
          {role === "super_admin" && slotId && (
            <div className="bg-emerald-50/70 rounded-xl border border-emerald-200 p-4 space-y-3">
              <div className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                Super Admin Day-Of Allocation Controls
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <form
                  onSubmit={handleManualAssign}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={manualIts}
                    onChange={(e) => setManualIts(e.target.value)}
                    placeholder="Walk-in / Last-minute ITS #"
                    aria-label="Walk-in ITS Number"
                    className="flex-1 min-w-[180px] min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="submit"
                    disabled={busy || !manualIts.trim()}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Manual Assign Seat</span>
                  </button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeReserved}
                      onChange={(e) => setIncludeReserved(e.target.checked)}
                    />
                    <span>Include unallocated Reserved Seat</span>
                  </label>
                  <button
                    type="button"
                    disabled={busy || pendingWaitlist.length === 0}
                    onClick={handleReleaseWaitlist}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>Release Waitlist for Today</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Prioritized Unfulfilled Waitlist Queue */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 text-sm">
                  Prioritized Waitlist Queue ({pendingWaitlist.length})
                </h2>
              </div>
              {pendingWaitlist.length === 0 ? (
                <p className="text-xs text-slate-600 py-4 text-center">
                  No pending waitlist entries for this day.
                </p>
              ) : (
                <div className="space-y-2">
                  {pendingWaitlist.map((w, idx) => (
                    <div
                      key={w.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          #{idx + 1} {w.member_name || w.its_number}
                        </div>
                        <div className="text-xs text-slate-600">
                          ITS: {w.its_number} &bull; HOF: {w.hof_id || "—"}
                        </div>
                      </div>
                      <span className="px-2 py-1 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-900 shrink-0">
                        {tierLabel(w.priority_tier)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Assigned Seats + Instant Seat # Search + No-Show Reassignment */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900 text-sm">
                  Assigned Jaali Seats ({assignedSeats.length})
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={seatSearch}
                    onChange={(e) => setSeatSearch(e.target.value)}
                    placeholder="Search Seat # (e.g. J-12) or ITS..."
                    aria-label="Search assigned seat number or ITS"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {filteredAssigned.length === 0 ? (
                <p className="text-xs text-slate-600 py-4 text-center">
                  No matching assigned seats found.
                </p>
              ) : (
                <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                  {filteredAssigned.map((seat) => (
                    <div
                      key={seat.signup_id}
                      className="p-3 rounded-lg border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          Seat {seat.seat_number} &mdash; {seat.member_name}
                        </div>
                        <div className="text-xs text-slate-600">
                          ITS: {seat.its_number} &bull; HOF: {seat.hof_id}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy || pendingWaitlist.length === 0}
                        onClick={() =>
                          setConfirmHadiya({
                            seat,
                            waitlistId: pendingWaitlist[0].id,
                          })
                        }
                        className="min-h-[44px] px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>No-Show &rarr; Assign Hadiya</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Accessible Confirmation Modal for No-Show Hadiya Reassignment */}
      {confirmHadiya && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hadiya-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3
                id="hadiya-modal-title"
                className="font-bold text-slate-900 text-base"
              >
                Confirm No-Show Hadiya Reassignment
              </h3>
              <button
                type="button"
                onClick={() => setConfirmHadiya(null)}
                aria-label="Close modal"
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-700">
              Mark{" "}
              <strong>
                {confirmHadiya.seat.member_name} (ITS:{" "}
                {confirmHadiya.seat.its_number})
              </strong>{" "}
              as a no-show for <strong>Seat {confirmHadiya.seat.seat_number}</strong>{" "}
              and reassign it as Hadiya to:
            </p>
            <div>
              <label
                htmlFor="hadiya-wl-select"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Waitlist Recipient (Prioritized)
              </label>
              <select
                id="hadiya-wl-select"
                value={confirmHadiya.waitlistId}
                onChange={(e) =>
                  setConfirmHadiya({ ...confirmHadiya, waitlistId: e.target.value })
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {pendingWaitlist.map((w, idx) => (
                  <option key={w.id} value={w.id}>
                    #{idx + 1} {w.member_name || w.its_number} (ITS:{" "}
                    {w.its_number} — {tierLabel(w.priority_tier)})
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-600">
              This will email the waitlisted member with their assigned seat and
              send a Hadiya thank-you email to the original member.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmHadiya(null)}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmHadiya}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50"
              >
                {busy ? "Reassigning..." : "Confirm & Send Emails"}
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
