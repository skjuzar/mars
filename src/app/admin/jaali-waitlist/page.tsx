"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  LayoutGrid,
  List,
  ListOrdered,
  Phone,
  Search,
  Send,
  UserPlus,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { formatDualDate } from "@/lib/hijri";
import type { EventRecord, EventSlot, Seat, SeatZone, UserRole } from "@/types/database";

interface WaitlistRow {
  id: string;
  slot_id: string;
  its_number: string;
  member_name?: string;
  hof_id?: string;
  phone?: string | null;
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
  first_name?: string;
  middle_name?: string | null;
  last_name?: string;
  hof_id: string;
  phone?: string | null;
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
  const [zones, setZones] = useState<SeatZone[]>([]);
  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [activeZoneFilter, setActiveZoneFilter] = useState<string>("all");
  const [inspectedSeatId, setInspectedSeatId] = useState<string | null>(null);
  const [selectedWaitlistId, setSelectedWaitlistId] = useState<string | null>(null);
  const [selectedListSeatId, setSelectedListSeatId] = useState<string | null>(null);
  const [tileAssignIts, setTileAssignIts] = useState("");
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

  const loadSlotZones = async (evId: string, slId: string) => {
    try {
      const res = await fetch(
        `/api/seats?eventId=${evId}&slotId=${slId}&adminMode=true`
      );
      if (res.ok) {
        const d = await res.json();
        setZones(d.zones || []);
      }
    } catch {
      // ignore
    }
  };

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

    if (slId) {
      void loadSlotZones(evId, slId);
    } else if (nonLqSlots.length > 0) {
      const todayStr = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Los_Angeles",
      }).format(new Date());
      const todaySlot = nonLqSlots.find((s) => s.event_date === todayStr);
      const nextId = todaySlot?.id || nonLqSlots[0].id;
      setSlotId(nextId);
      const [res2] = await Promise.all([
        fetch(`/api/sherullah?eventId=${evId}&slotId=${nextId}`),
        loadSlotZones(evId, nextId),
      ]);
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

  const selectedWaitlist = useMemo(
    () => pendingWaitlist.find((w) => w.id === selectedWaitlistId) || null,
    [pendingWaitlist, selectedWaitlistId]
  );

  const assignedBySeatId = useMemo(() => {
    const map = new Map<string, AssignedSeatRow>();
    for (const a of assignedSeats) {
      map.set(a.seat_id, a);
    }
    return map;
  }, [assignedSeats]);

  const seatById = useMemo(() => {
    const map = new Map<string, { seat: Seat; zone: SeatZone }>();
    for (const z of zones) {
      for (const s of z.seats || []) {
        map.set(s.id, { seat: s, zone: z });
      }
    }
    return map;
  }, [zones]);

  const orderedZones = useMemo(() => {
    const posRank: Record<string, number> = {
      left: 1,
      middle: 2,
      right: 3,
      full: 4,
    };
    return [...zones].sort((a, b) => {
      const ra = posRank[a.position || "full"] ?? 4;
      const rb = posRank[b.position || "full"] ?? 4;
      if (ra !== rb) return ra - rb;
      return a.zone_name.localeCompare(b.zone_name);
    });
  }, [zones]);

  const inspectedMeta = inspectedSeatId ? seatById.get(inspectedSeatId) || null : null;
  const inspectedAssigned = inspectedSeatId
    ? assignedBySeatId.get(inspectedSeatId) || null
    : null;

  const filteredAssigned = useMemo(() => {
    const q = seatSearch.trim().toLowerCase();
    const list = q
      ? assignedSeats.filter((a) => {
          const zName = seatById.get(a.seat_id)?.zone.zone_name || "";
          return (
            a.seat_number.toLowerCase().includes(q) ||
            a.its_number.toLowerCase().includes(q) ||
            a.member_name.toLowerCase().includes(q) ||
            zName.toLowerCase().includes(q)
          );
        })
      : [...assignedSeats];

    return list.sort((a, b) => {
      const za = seatById.get(a.seat_id)?.zone.zone_name || "";
      const zb = seatById.get(b.seat_id)?.zone.zone_name || "";
      const zCmp = za.localeCompare(zb);
      if (zCmp !== 0) return zCmp;
      return a.seat_number.localeCompare(b.seat_number, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });
  }, [assignedSeats, seatSearch, seatById]);

  const handleAssignSpecificSeat = async (seatId: string, its: string) => {
    if (!eventId || !slotId || !its.trim()) return;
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
          its_number: its.trim(),
          seat_id: seatId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "error", text: data.error || "Seat assignment failed." });
      } else {
        setMsg({
          type: "success",
          text: `Assigned Seat ${data.seat_number} to ITS ${its.trim()}.`,
        });
        setTileAssignIts("");
        await loadSlotData(eventId, slotId);
      }
    } finally {
      setBusy(false);
    }
  };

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
                Admin: Jaali Allocation &amp; Waitlist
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
                onChange={(e) => {
                  setSlotId(e.target.value);
                  setInspectedSeatId(null);
                  setActiveZoneFilter("all");
                }}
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
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900 text-sm">
                  Prioritized Waitlist Queue ({pendingWaitlist.length})
                </h2>
                {selectedWaitlist && (
                  <button
                    type="button"
                    onClick={() => setSelectedWaitlistId(null)}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    Clear Selection
                  </button>
                )}
              </div>

              {selectedWaitlist && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                    Selected Waitlist Candidate
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {selectedWaitlist.member_name || "Waitlist Member"}
                    </span>
                    {selectedWaitlist.phone ? (
                      <a
                        href={`tel:${selectedWaitlist.phone}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{selectedWaitlist.phone}</span>
                      </a>
                    ) : (
                      <span className="text-xs text-slate-500">No phone on file</span>
                    )}
                  </div>
                  <p className="text-[11px] text-emerald-900">
                    Tap the phone number to confirm presence, then tap a seat or no-show
                    member to assign.
                  </p>
                </div>
              )}

              {pendingWaitlist.length === 0 ? (
                <p className="text-xs text-slate-600 py-4 text-center">
                  No pending waitlist entries for this day.
                </p>
              ) : (
                <div className="space-y-2">
                  {pendingWaitlist.map((w, idx) => {
                    const isSelected = selectedWaitlistId === w.id;
                    return (
                      <div
                        key={w.id}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          setSelectedWaitlistId(isSelected ? null : w.id)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedWaitlistId(isSelected ? null : w.id);
                          }
                        }}
                        className={`p-3 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                          isSelected
                            ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-600/20"
                            : "border-slate-200 bg-slate-50 hover:border-slate-300"
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-bold text-slate-900">
                            #{idx + 1} {w.member_name || "Waitlist Member"}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                            {w.phone ? (
                              <a
                                href={`tel:${w.phone}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
                              >
                                <Phone className="w-3 h-3" />
                                <span>{w.phone}</span>
                              </a>
                            ) : (
                              <span className="text-slate-500">No phone</span>
                            )}
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-900 shrink-0">
                          {tierLabel(w.priority_tier)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Assigned Seats: Seat Map View (mobile-first) + List View */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-slate-900 text-sm">
                    Jaali Seats ({assignedSeats.length})
                  </h2>
                  <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode("map")}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 ${
                        viewMode === "map"
                          ? "bg-white text-emerald-800 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Seat Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 ${
                        viewMode === "list"
                          ? "bg-white text-emerald-800 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>List</span>
                    </button>
                  </div>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={seatSearch}
                    onChange={(e) => setSeatSearch(e.target.value)}
                    placeholder="Search Seat #, Name, or ITS..."
                    aria-label="Search assigned seat number, member name, or ITS"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {viewMode === "map" ? (
                zones.length === 0 ? (
                  <p className="text-xs text-slate-600 py-6 text-center">
                    No Seat Master layout assigned for this slot.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {/* Mobile-friendly Zone Filter Pills */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setActiveZoneFilter("all")}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 border ${
                          activeZoneFilter === "all"
                            ? "bg-emerald-700 text-white border-emerald-700"
                            : "bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        All Zones
                      </button>
                      {orderedZones.map((z) => (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => setActiveZoneFilter(z.id)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 border ${
                            activeZoneFilter === z.id
                              ? "bg-emerald-700 text-white border-emerald-700"
                              : "bg-slate-50 text-slate-700 border-slate-200"
                          }`}
                        >
                          {z.zone_name}
                        </button>
                      ))}
                    </div>

                    {/* Legend */}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-3 rounded bg-emerald-700 inline-block" />
                        Allocated
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-3 rounded bg-white border border-teal-400 inline-block" />
                        Open
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-3 rounded bg-amber-100 border border-amber-400 inline-block" />
                        VIP
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-3 rounded bg-slate-700 inline-block" />
                        Blocked
                      </span>
                    </div>

                    {/* Zone Seat Grids (side-by-side when All Zones selected; 2-col vertical grid for wide Middle zone on mobile) */}
                    <div
                      className={`overflow-x-auto pb-2 ${
                        activeZoneFilter === "all"
                          ? "flex flex-row items-start gap-3 md:gap-4"
                          : "space-y-4"
                      }`}
                    >
                      {orderedZones
                        .filter(
                          (z) =>
                            activeZoneFilter === "all" || z.id === activeZoneFilter
                        )
                        .map((zone) => {
                          const zSeats = zone.seats || [];
                          const startRow = zone.start_row || 1;
                          const q = seatSearch.trim().toLowerCase();
                          const isWideZone =
                            zone.position === "middle" || zone.layout_cols > 4;

                          const renderSeatTile = (seat: Seat, compactMobile = false) => {
                            if (seat.seat_type === "aisle") {
                              return (
                                <div
                                  key={seat.id}
                                  className={
                                    compactMobile
                                      ? "w-[62px] h-[50px] shrink-0"
                                      : "w-[68px] h-[54px] shrink-0"
                                  }
                                />
                              );
                            }
                            const isBlocked = seat.seat_type === "blocked";
                            const isVip =
                              Boolean(seat.vip_its_number) ||
                              seat.seat_type === "vip";
                            const occ = assignedBySeatId.get(seat.id);
                            const shortName = occ
                              ? occ.first_name
                                ? `${occ.first_name[0].toUpperCase()}. ${occ.last_name || ""}`.trim()
                                : occ.member_name
                              : "";
                            const isMatch =
                              Boolean(q) &&
                              (seat.seat_number.toLowerCase().includes(q) ||
                                Boolean(
                                  occ &&
                                    (occ.member_name.toLowerCase().includes(q) ||
                                      occ.its_number.toLowerCase().includes(q))
                                ));

                            return (
                              <button
                                key={seat.id}
                                type="button"
                                disabled={isBlocked}
                                onClick={() => {
                                  setInspectedSeatId(seat.id);
                                  setTileAssignIts("");
                                }}
                                className={`${
                                  compactMobile
                                    ? "w-[62px] h-[50px] px-1"
                                    : "min-w-[68px] h-[54px] px-1.5"
                                } rounded-lg border text-[10px] font-bold flex flex-col items-center justify-center shrink-0 transition-all ${
                                  isBlocked
                                    ? "bg-slate-700 border-slate-800 text-slate-300 cursor-not-allowed"
                                    : occ
                                    ? "bg-emerald-700 border-emerald-800 text-white hover:bg-emerald-800"
                                    : isVip
                                    ? "bg-amber-50 border-amber-400 text-amber-900 hover:bg-amber-100"
                                    : "bg-white border-teal-400 text-teal-900 hover:bg-teal-50"
                                } ${
                                  isMatch ? "ring-2 ring-amber-400 ring-offset-1" : ""
                                } ${
                                  inspectedSeatId === seat.id
                                    ? "ring-2 ring-slate-900 ring-offset-1"
                                    : ""
                                }`}
                              >
                                <span className="leading-none">{seat.seat_number}</span>
                                <span
                                  className={`text-[9px] leading-tight mt-1 truncate ${
                                    compactMobile ? "max-w-[56px]" : "max-w-[64px]"
                                  } ${
                                    occ
                                      ? "text-amber-200 font-semibold"
                                      : isBlocked
                                      ? "text-slate-400"
                                      : isVip
                                      ? "text-amber-700"
                                      : "text-teal-700 font-normal"
                                  }`}
                                >
                                  {isBlocked
                                    ? "BLK"
                                    : occ
                                    ? shortName
                                    : isVip
                                    ? "VIP"
                                    : "Open"}
                                </span>
                              </button>
                            );
                          };

                          const sortedZoneSeats = [...zSeats].sort(
                            (a, b) =>
                              a.grid_y - b.grid_y ||
                              a.grid_x - b.grid_x ||
                              a.seat_number.localeCompare(b.seat_number, undefined, {
                                numeric: true,
                                sensitivity: "base",
                              })
                          );

                          return (
                            <div
                              key={zone.id}
                              className="p-2 md:p-3 rounded-xl border-2 border-slate-200 bg-slate-50/80 space-y-2 min-w-max shrink-0"
                            >
                              <div className="text-[11px] md:text-xs font-bold text-slate-800 text-center md:text-left">
                                {zone.zone_name}
                                {zone.floor_name ? (
                                  <span className="hidden md:inline">
                                    {" "}
                                    ({zone.floor_name})
                                  </span>
                                ) : null}
                              </div>

                              {/* Mobile: 2-column vertical grid for wide Middle zone, compact tiles */}
                              <div className="md:hidden">
                                {isWideZone ? (
                                  <div className="grid grid-cols-2 gap-1.5">
                                    {sortedZoneSeats
                                      .filter((s) => s.seat_type !== "aisle")
                                      .map((seat) => renderSeatTile(seat, true))}
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {Array.from(
                                      { length: zone.layout_rows },
                                      (_, rIdx) => rIdx + 1
                                    ).map((localRow) => {
                                      const rowSeats = zSeats
                                        .filter((s) => s.grid_y === localRow)
                                        .sort(
                                          (a, b) =>
                                            a.grid_x - b.grid_x ||
                                            a.seat_number.localeCompare(
                                              b.seat_number,
                                              undefined,
                                              { numeric: true, sensitivity: "base" }
                                            )
                                        );
                                      if (rowSeats.length === 0) return null;
                                      return (
                                        <div
                                          key={localRow}
                                          className="flex items-center gap-1"
                                        >
                                          {rowSeats.map((seat) =>
                                            renderSeatTile(seat, true)
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              {/* Desktop: Preserves physical horizontal/row layout */}
                              <div className="hidden md:block space-y-1.5">
                                {Array.from(
                                  { length: zone.layout_rows },
                                  (_, rIdx) => rIdx + 1
                                ).map((localRow) => {
                                  const rowSeats = zSeats
                                    .filter((s) => s.grid_y === localRow)
                                    .sort(
                                      (a, b) =>
                                        a.grid_x - b.grid_x ||
                                        a.seat_number.localeCompare(
                                          b.seat_number,
                                          undefined,
                                          { numeric: true, sensitivity: "base" }
                                        )
                                    );
                                  if (rowSeats.length === 0) return null;
                                  return (
                                    <div
                                      key={localRow}
                                      className="flex items-center gap-1.5"
                                    >
                                      <span className="w-6 text-[10px] font-bold text-slate-500 text-right shrink-0">
                                        R{startRow + localRow - 1}
                                      </span>
                                      {rowSeats.map((seat) =>
                                        renderSeatTile(seat, false)
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                    </div>

                    {/* Mobile Thumb-Friendly Seat Inspector (sticky bottom on mobile, card on desktop) */}
                    {inspectedMeta && (
                      <div className="sticky bottom-2 z-20 p-3.5 rounded-xl bg-slate-900 text-white shadow-lg border border-slate-700 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-amber-300">
                              Seat {inspectedMeta.seat.seat_number} ({inspectedMeta.zone.zone_name})
                            </div>
                            {inspectedAssigned ? (
                              <div className="text-xs mt-0.5 space-y-1">
                                <strong className="text-sm block">
                                  {inspectedAssigned.member_name}
                                </strong>
                                <div className="flex flex-wrap items-center gap-2 text-slate-300">
                                  {inspectedAssigned.phone ? (
                                    <a
                                      href={`tel:${inspectedAssigned.phone}`}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 border border-slate-600 text-emerald-300 font-semibold hover:bg-slate-700"
                                    >
                                      <Phone className="w-3.5 h-3.5" />
                                      <span>{inspectedAssigned.phone}</span>
                                    </a>
                                  ) : (
                                    <span>No phone on file</span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="text-xs text-slate-300 mt-0.5">
                                Open {inspectedMeta.seat.seat_type} seat
                                {activeSlot &&
                                  activeSlot.open_jaali_seats_including_reserved <=
                                    activeSlot.reserved_jaali_seats && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
                                      Reserved Walk-In Pool
                                    </span>
                                  )}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setInspectedSeatId(null)}
                            aria-label="Close seat details"
                            className="p-1 rounded hover:bg-slate-800 text-slate-300"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {inspectedAssigned ? (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy || pendingWaitlist.length === 0}
                              onClick={() =>
                                setConfirmHadiya({
                                  seat: inspectedAssigned,
                                  waitlistId:
                                    selectedWaitlist?.id || pendingWaitlist[0].id,
                                })
                              }
                              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>
                                {selectedWaitlist
                                  ? `No-Show → Assign to ${selectedWaitlist.member_name || "Selected Waitlist"}`
                                  : pendingWaitlist.length > 0
                                  ? "No-Show → Assign Hadiya"
                                  : "No Pending Waitlist"}
                              </span>
                            </button>
                          </div>
                        ) : (
                          inspectedMeta.seat.seat_type === "jaali" && (
                            <div className="space-y-2">
                              {selectedWaitlist && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleAssignSpecificSeat(
                                      inspectedMeta.seat.id,
                                      selectedWaitlist.its_number
                                    ).then(() => setSelectedWaitlistId(null))
                                  }
                                  className="w-full min-h-[40px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40"
                                >
                                  Assign {selectedWaitlist.member_name || "Waitlist Member"} to Seat{" "}
                                  {inspectedMeta.seat.seat_number}
                                </button>
                              )}
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={tileAssignIts}
                                  onChange={(e) => setTileAssignIts(e.target.value)}
                                  placeholder="Or enter ITS # (Walk-in / Member)"
                                  className="flex-1 min-w-[160px] min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-white text-xs placeholder:text-slate-400"
                                />
                                <button
                                  type="button"
                                  disabled={busy || !tileAssignIts.trim()}
                                  onClick={() =>
                                    handleAssignSpecificSeat(
                                      inspectedMeta.seat.id,
                                      tileAssignIts
                                    )
                                  }
                                  className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold disabled:opacity-40"
                                >
                                  Assign ITS
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>
                )
              ) : filteredAssigned.length === 0 ? (
                <p className="text-xs text-slate-600 py-4 text-center">
                  No matching assigned seats found.
                </p>
              ) : (
                <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                  {filteredAssigned.map((seat) => {
                    const zoneName = seatById.get(seat.seat_id)?.zone.zone_name;
                    const isRowSelected = selectedListSeatId === seat.seat_id;
                    return (
                    <div
                      key={seat.signup_id}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setSelectedListSeatId(isRowSelected ? null : seat.seat_id)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedListSeatId(isRowSelected ? null : seat.seat_id);
                        }
                      }}
                      className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-all ${
                        isRowSelected
                          ? "border-amber-500 bg-amber-50/70 ring-2 ring-amber-400/30"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-slate-900">
                          {zoneName ? `${zoneName} • ` : ""}Seat {seat.seat_number} &mdash;{" "}
                          {seat.member_name}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          {seat.phone ? (
                            <a
                              href={`tel:${seat.phone}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
                            >
                              <Phone className="w-3 h-3" />
                              <span>{seat.phone}</span>
                            </a>
                          ) : (
                            <span>No phone</span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy || pendingWaitlist.length === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmHadiya({
                            seat,
                            waitlistId: selectedWaitlist?.id || pendingWaitlist[0].id,
                          });
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          {selectedWaitlist
                            ? `No-Show → ${selectedWaitlist.member_name || "Waitlist"}`
                            : "No-Show → Assign Hadiya"}
                        </span>
                      </button>
                    </div>
                    );
                  })}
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
              Mark <strong>{confirmHadiya.seat.member_name}</strong>
              {confirmHadiya.seat.phone ? (
                <>
                  {" "}
                  (
                  <a
                    href={`tel:${confirmHadiya.seat.phone}`}
                    className="text-emerald-700 font-semibold underline"
                  >
                    {confirmHadiya.seat.phone}
                  </a>
                  )
                </>
              ) : null}{" "}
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
                    #{idx + 1} {w.member_name || "Waitlist Member"}
                    {w.phone ? ` (${w.phone})` : ""} &mdash; {tierLabel(w.priority_tier)}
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
