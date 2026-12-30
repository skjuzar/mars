"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Armchair,
  CheckCircle2,
  Eye,
  List,
  Lock,
  Pin,
  PinOff,
  Play,
  RotateCcw,
  Search,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { formatDualDate } from "@/lib/hijri";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import type {
  EventRecord,
  EventSlot,
  LqCompanionSeat,
  Phase3SeatingRule,
  Seat,
  SeatMasterCollection,
  SeatZone,
  UserRole,
  ZoneStep,
} from "@/types/database";

interface Phase3Attendee {
  its_number: string;
  hof_id: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  name: string;
  initials: string;
  age: number;
  title: string | null;
  guest?: boolean;
  hof_riba?: boolean;
  chair: boolean;
  is_vip: boolean;
  has_small_child: boolean;
  adjacent_child_seats_needed?: number;
  daily: boolean;
  phase2_jaali_days: number;
  signup_id: string | null;
  seat_id: string | null;
  seat_published: boolean;
  seat_pinned: boolean;
  recommended_priority: number;
  recommended_rule: string;
  recommended_seat_type: string;
  recommended_zone_name: string | null;
  recommended_zone_steps?: ZoneStep[];
}

interface Phase3Layout {
  version_id: string;
  version_name: string;
  zones: SeatZone[];
}

interface DeficitInfo {
  totalUnassigned: number;
  totalOpenSeats: number;
  overallDeficit: number;
  byCategory: Array<{
    category: string;
    unassigned: number;
    openSeats: number;
    deficit: number;
  }>;
}

export default function AdminPhase3SeatingPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [eventId, setEventId] = useState("");
  const [lqSlots, setLqSlots] = useState<EventSlot[]>([]);
  const [slotId, setSlotId] = useState("");
  const [slotMeta, setSlotMeta] = useState<EventSlot | null>(null);
  const [collections, setCollections] = useState<SeatMasterCollection[]>([]);
  const [rules, setRules] = useState<Phase3SeatingRule[]>([]);
  const [layouts, setLayouts] = useState<Phase3Layout[]>([]);
  const [attendees, setAttendees] = useState<Phase3Attendee[]>([]);
  const [companionSeats, setCompanionSeats] = useState<LqCompanionSeat[]>([]);
  const [deficit, setDeficit] = useState<DeficitInfo | null>(null);

  const [leftTab, setLeftTab] = useState<"map" | "list">("map");
  const [tileViewMode, setTileViewMode] = useState<"detailed" | "compact">(
    "detailed"
  );
  const [unassignedViewMode, setUnassignedViewMode] = useState<
    "grouped" | "flat"
  >("grouped");
  const [unassignedSort, setUnassignedSort] = useState<
    "age_desc" | "hof_id" | "name"
  >("age_desc");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set()
  );
  const [activeLayoutIdx, setActiveLayoutIdx] = useState(0);
  const [mapSearch, setMapSearch] = useState("");
  const [unassignedSearch, setUnassignedSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [selectedUnassignedIts, setSelectedUnassignedIts] = useState<string | null>(
    null
  );
  const [inspectedSeatId, setInspectedSeatId] = useState<string | null>(null);
  const [undoAction, setUndoAction] = useState<{
    itsNumber: string;
    prevSeatId: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );
  const [rulesOpen, setRulesOpen] = useState(false);
  const [newRuleName, setNewRuleName] = useState("");
  const [newRulePriority, setNewRulePriority] = useState(70);
  const [newRuleType, setNewRuleType] =
    useState<Phase3SeatingRule["condition_type"]>("title");
  const [newRuleConfigVal, setNewRuleConfigVal] = useState("");
  const [newRuleSeatType, setNewRuleSeatType] =
    useState<NonNullable<Phase3SeatingRule["target_seat_type"]>>("general");
  const [newRuleZoneName, setNewRuleZoneName] = useState("");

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

  useEffect(() => {
    const ev = events.find((e) => e.id === eventId);
    const slots = (ev?.slots || []).filter((s) => s.is_lailat_ul_qadr);
    const fallback = slots.length > 0 ? slots : ev?.slots || [];
    setLqSlots(fallback);
    if (fallback.length > 0) {
      setSlotId(fallback[0].id);
    } else {
      setSlotId("");
    }
  }, [eventId, events]);

  const loadPhase3 = async () => {
    if (!eventId || !slotId) return;
    const res = await fetch(
      `/api/phase3-seating?eventId=${eventId}&slotId=${slotId}`
    );
    if (!res.ok) return;
    const data = await res.json();
    setSlotMeta(data.slot || null);
    setCollections(data.collections || []);
    setRules(data.rules || []);
    setLayouts(data.layouts || []);
    setAttendees(data.attendees || []);
    setCompanionSeats(data.companionSeats || []);
    setDeficit(data.deficit || null);
    setActiveLayoutIdx(0);
  };

  useEffect(() => {
    if (eventId && slotId) loadPhase3();
  }, [eventId, slotId]);

  const attendeeBySeatId = useMemo(() => {
    const m = new Map<string, Phase3Attendee>();
    for (const a of attendees) {
      if (a.seat_id) m.set(a.seat_id, a);
    }
    return m;
  }, [attendees]);

  const companionBySeatId = useMemo(() => {
    const m = new Map<string, LqCompanionSeat>();
    for (const c of companionSeats) {
      m.set(c.seat_id, c);
    }
    return m;
  }, [companionSeats]);

  const seatMetaById = useMemo(() => {
    const m = new Map<
      string,
      { seat: Seat; zone: SeatZone; layoutName: string }
    >();
    for (const l of layouts) {
      for (const z of l.zones) {
        for (const s of z.seats || []) {
          m.set(s.id, { seat: s, zone: z, layoutName: l.version_name });
        }
      }
    }
    return m;
  }, [layouts]);

  const unassignedAttendees = useMemo(
    () => attendees.filter((a) => !a.seat_id),
    [attendees]
  );

  const assignedAttendees = useMemo(
    () => attendees.filter((a) => Boolean(a.seat_id)),
    [attendees]
  );

  const hasUnpublishedDrafts = assignedAttendees.some((a) => !a.seat_published);
  const allPublished =
    assignedAttendees.length > 0 && assignedAttendees.every((a) => a.seat_published);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of unassignedAttendees) {
      counts.set(a.recommended_rule, (counts.get(a.recommended_rule) || 0) + 1);
    }
    return counts;
  }, [unassignedAttendees]);

  const filteredUnassigned = useMemo(() => {
    const q = unassignedSearch.trim().toLowerCase();
    const list = unassignedAttendees.filter((a) => {
      if (categoryFilter === "GUEST") {
        if (!a.guest) return false;
      } else if (
        categoryFilter !== "ALL" &&
        a.recommended_rule !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.its_number.toLowerCase().includes(q) ||
        a.hof_id.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (unassignedSort === "age_desc") return b.age - a.age;
      if (unassignedSort === "hof_id") return a.hof_id.localeCompare(b.hof_id);
      return a.name.localeCompare(b.name);
    });
  }, [unassignedAttendees, unassignedSearch, categoryFilter, unassignedSort]);

  const groupedUnassigned = useMemo(() => {
    const map = new Map<
      string,
      {
        ruleName: string;
        priority: number;
        targetZones: string;
        members: Phase3Attendee[];
        extraChildSeats: number;
      }
    >();
    for (const a of filteredUnassigned) {
      if (!map.has(a.recommended_rule)) {
        const steps = a.recommended_zone_steps || [];
        const targetZones =
          steps.length > 0
            ? steps.map((s) => s.zone_name).join(" → ")
            : a.recommended_zone_name || "Any Open Zone";
        map.set(a.recommended_rule, {
          ruleName: a.recommended_rule,
          priority: a.recommended_priority,
          targetZones,
          members: [],
          extraChildSeats: 0,
        });
      }
      const g = map.get(a.recommended_rule)!;
      g.members.push(a);
      if (a.recommended_seat_type === "plus_child") {
        g.extraChildSeats += a.adjacent_child_seats_needed || 0;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.priority - b.priority);
  }, [filteredUnassigned]);

  const runAction = async (
    payload: Record<string, unknown>,
    successMsg?: string
  ) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/phase3-seating", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: eventId,
          slot_id: slotId,
          ...payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "error", text: data.error || "Action failed." });
      } else {
        if (successMsg) setMsg({ type: "success", text: successMsg });
        await loadPhase3();
      }
      return data;
    } finally {
      setBusy(false);
    }
  };

  const handleAssignSeat = async (itsNumber: string, seatId: string) => {
    const prev = attendees.find((a) => a.its_number === itsNumber)?.seat_id || null;
    setUndoAction({ itsNumber, prevSeatId: prev });
    setSelectedUnassignedIts(null);
    await runAction({
      action: "assign_seat",
      its_number: itsNumber,
      seat_id: seatId,
      swap_if_occupied: true,
    });
  };

  const handleUnassignSeat = async (itsNumber: string) => {
    const prev = attendees.find((a) => a.its_number === itsNumber)?.seat_id || null;
    setUndoAction({ itsNumber, prevSeatId: prev });
    setInspectedSeatId(null);
    await runAction({ action: "unassign_seat", its_number: itsNumber });
  };

  const handleUndo = async () => {
    if (!undoAction) return;
    const { itsNumber, prevSeatId } = undoAction;
    setUndoAction(null);
    if (prevSeatId) {
      await runAction({
        action: "assign_seat",
        its_number: itsNumber,
        seat_id: prevSeatId,
      });
    } else {
      await runAction({ action: "unassign_seat", its_number: itsNumber });
    }
  };

  const seatTypeColor = (seat: Seat, isOccupied: boolean, isHighlighted: boolean) => {
    if (isHighlighted) {
      return "bg-amber-400 border-amber-700 text-slate-950 ring-2 ring-amber-600";
    }
    if (isOccupied) {
      return "bg-emerald-700 border-emerald-900 text-white";
    }
    switch (seat.seat_type) {
      case "vip":
        return "bg-amber-100 border-amber-400 text-amber-950 hover:bg-amber-200";
      case "chair":
        return "bg-sky-100 border-sky-400 text-sky-950 hover:bg-sky-200";
      case "plus_child":
        return "bg-orange-100 border-orange-400 text-orange-950 hover:bg-orange-200";
      case "child":
        return "bg-yellow-100 border-yellow-400 text-yellow-950 hover:bg-yellow-200";
      case "jaali":
        return "bg-teal-100 border-teal-400 text-teal-950 hover:bg-teal-200";
      default:
        return "bg-emerald-50 border-emerald-300 text-emerald-950 hover:bg-emerald-100";
    }
  };

  const activeLayout = layouts[activeLayoutIdx] || null;
  const inspectedMeta = inspectedSeatId ? seatMetaById.get(inspectedSeatId) : null;
  const inspectedAttendee = inspectedSeatId
    ? attendeeBySeatId.get(inspectedSeatId) || null
    : null;
  const inspectedCompanion = inspectedSeatId
    ? companionBySeatId.get(inspectedSeatId) || null
    : null;
  const inspectedCompanionGuardian = inspectedCompanion
    ? attendees.find((a) => a.its_number === inspectedCompanion.guardian_its_number) ||
      null
    : null;

  return (
    <PortalShell wide onContextLoaded={(ctx) => setRole(ctx.role)}>
      {role && role !== "admin" && role !== "super_admin" ? (
        <div className="bg-white rounded-xl border border-rose-200 p-6 text-sm text-rose-700">
          Access Denied: Admin or Super Admin role required.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Header & Status */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Armchair className="w-6 h-6 text-emerald-700" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                    Phase 3 (Lailat-ul Qadr) Seating Workbench
                  </h1>
                  {hasUnpublishedDrafts ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                      DRAFT — Hidden from Members
                    </span>
                  ) : allPublished ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                      PUBLISHED
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-300">
                      NOT ASSIGNED
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-600">
                  Generate rule-based seat proposals in Draft mode, drag-and-drop to
                  adjust, then Publish &amp; Notify when ready.
                </p>
              </div>
            </div>

            {role === "super_admin" && (
              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
              >
                <Settings2 className="w-4 h-4 text-emerald-700" />
                <span>Phase 3 Rules ({rules.filter((r) => r.is_active).length})</span>
              </button>
            )}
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

          {/* Event, Slot, Seat Master Collection & Action Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sherullah Event
                </label>
                <select
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lailat-ul Qadr / Target Slot
                </label>
                <select
                  value={slotId}
                  onChange={(e) => setSlotId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {lqSlots.map((s) => {
                    const d = formatDualDate(s.event_date);
                    return (
                      <option key={s.id} value={s.id}>
                        {s.sub_event_name || "Slot"} — {d.gregorian} ({d.hijri})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assigned Seat Master Collection
                </label>
                <select
                  value={slotMeta?.seat_master_collection_id || ""}
                  onChange={(e) =>
                    runAction(
                      {
                        action: "assign_collection",
                        collection_id: e.target.value || null,
                      },
                      "Seat Master Collection updated for Phase 3."
                    )
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select Seat Master Collection...</option>
                  {collections
                    .filter((c) => c.is_active)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.collection_name} ({(c.items || []).length} layouts)
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold">
                  Attending: {attendees.length}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 font-semibold">
                  Seated: {assignedAttendees.length}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 font-semibold">
                  Unassigned: {unassignedAttendees.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy || !slotId}
                  onClick={async () => {
                    const data = await runAction({
                      action: "generate_proposal",
                      dry_run: true,
                    });
                    if (data && !data.error) {
                      setMsg({
                        type: data.overallDeficit > 0 ? "error" : "success",
                        text: `Dry-Run Preview: ${data.proposedSeated} / ${data.totalAttendees} attendees will be seated; ${data.unassignedCount} unassigned (Overall Deficit: ${data.overallDeficit} seats).`,
                      });
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Dry-Run Preview</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !slotId}
                  onClick={() =>
                    runAction(
                      { action: "generate_proposal", dry_run: false },
                      "Initial Phase 3 seat proposal generated in Draft mode (hidden from members)."
                    )
                  }
                  className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate Initial Proposal</span>
                </button>
                {undoAction && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleUndo}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>Undo</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || assignedAttendees.length === 0}
                  onClick={async () => {
                    const ok = await requestConfirm({
                      title: "Clear Unpinned Draft Assignments?",
                      message:
                        "This will clear all unpinned draft seat assignments.",
                      confirmLabel: "Clear Unpinned",
                      variant: "danger",
                    });
                    if (ok) {
                      runAction(
                        { action: "clear_unpinned" },
                        "Cleared unpinned draft assignments."
                      );
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear Unpinned</span>
                </button>
                <button
                  type="button"
                  disabled={busy || allPublished || assignedAttendees.length === 0}
                  onClick={async () => {
                    const ok = await requestConfirm({
                      title: "Reset ALL Draft Assignments?",
                      message:
                        "Reset ALL draft seat assignments (including pinned draft seats and companion holds)?",
                      confirmLabel: "Reset Draft",
                      variant: "danger",
                    });
                    if (ok) {
                      runAction(
                        { action: "reset_draft" },
                        "All draft seat assignments have been reset."
                      );
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-800 text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Draft</span>
                </button>
                <button
                  type="button"
                  disabled={busy || assignedAttendees.length === 0}
                  onClick={async () => {
                    const ok = await requestConfirm({
                      title: "Publish & Notify Members?",
                      message: `Publish ${assignedAttendees.length} seat assignment(s) and email all seated members?`,
                      confirmLabel: "Publish & Notify",
                      variant: "primary",
                    });
                    if (ok) {
                      runAction(
                        { action: "publish_and_notify" },
                        "Phase 3 seat assignments published and notification emails sent."
                      );
                    }
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Publish &amp; Notify</span>
                </button>
              </div>
            </div>
          </div>

          {/* Seat Deficit Alert Banner */}
          {deficit &&
            (deficit.overallDeficit > 0 ||
              deficit.byCategory.some((c) => c.deficit > 0)) && (
              <div className="bg-rose-50 border border-rose-300 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-rose-950">
                      Seat Capacity Deficit Detected ({deficit.totalUnassigned}{" "}
                      unassigned, {deficit.totalOpenSeats} open seats remaining)
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs text-rose-900">
                      {deficit.overallDeficit > 0 && (
                        <span className="px-2 py-0.5 rounded bg-rose-100 border border-rose-300 font-bold">
                          Overall Shortage: -{deficit.overallDeficit} seats
                        </span>
                      )}
                      {deficit.byCategory
                        .filter((c) => c.deficit > 0)
                        .map((c) => (
                          <span
                            key={c.category}
                            className="px-2 py-0.5 rounded bg-white border border-rose-200 font-semibold"
                          >
                            {c.category}: -{c.deficit} ({c.unassigned} need /{" "}
                            {c.openSeats} open)
                          </span>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* 75% / 25% Two-Panel Workbench */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Panel (~75% on xl): Seat Map & Assigned List */}
            <div className="lg:col-span-8 xl:col-span-9 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLeftTab("map")}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 ${
                      leftTab === "map"
                        ? "bg-white text-emerald-800 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Map View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab("list")}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 ${
                      leftTab === "list"
                        ? "bg-white text-emerald-800 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Assigned List ({assignedAttendees.length})</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {leftTab === "map" && (
                    <div
                      role="group"
                      aria-label="Seat tile density"
                      className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-[11px] font-semibold"
                    >
                      <button
                        type="button"
                        onClick={() => setTileViewMode("detailed")}
                        className={`px-2.5 py-1 rounded-md ${
                          tileViewMode === "detailed"
                            ? "bg-white text-emerald-800 shadow-xs"
                            : "text-slate-600"
                        }`}
                      >
                        Detailed
                      </button>
                      <button
                        type="button"
                        onClick={() => setTileViewMode("compact")}
                        className={`px-2.5 py-1 rounded-md ${
                          tileViewMode === "compact"
                            ? "bg-white text-emerald-800 shadow-xs"
                            : "text-slate-600"
                        }`}
                      >
                        Compact
                      </button>
                    </div>
                  )}
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={mapSearch}
                      onChange={(e) => setMapSearch(e.target.value)}
                      placeholder="Highlight Seat #, Name or ITS..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {layouts.length === 0 ? (
                <p className="text-xs text-slate-600 py-8 text-center">
                  Select a Seat Master Collection above to load seat zones.
                </p>
              ) : leftTab === "list" ? (
                <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 sticky top-0">
                      <tr>
                        <th className="py-2 px-2">Seat #</th>
                        <th className="py-2 px-2">Layout / Zone</th>
                        <th className="py-2 px-2">Member</th>
                        <th className="py-2 px-2">ITS #</th>
                        <th className="py-2 px-2">Rule</th>
                        <th className="py-2 px-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {assignedAttendees
                        .filter((a) => {
                          const q = mapSearch.trim().toLowerCase();
                          if (!q) return true;
                          const meta = a.seat_id
                            ? seatMetaById.get(a.seat_id)
                            : null;
                          return (
                            a.name.toLowerCase().includes(q) ||
                            a.its_number.toLowerCase().includes(q) ||
                            (meta?.seat.seat_number.toLowerCase().includes(q) ??
                              false)
                          );
                        })
                        .map((a) => {
                          const meta = a.seat_id
                            ? seatMetaById.get(a.seat_id)
                            : null;
                          return (
                            <tr key={a.its_number} className="hover:bg-slate-50">
                              <td className="py-2 px-2 font-bold text-slate-900">
                                {meta?.seat.seat_number || "—"}
                              </td>
                              <td className="py-2 px-2 text-slate-700">
                                {meta
                                  ? `${meta.layoutName} — ${meta.zone.zone_name}`
                                  : "—"}
                              </td>
                              <td className="py-2 px-2 font-semibold text-slate-900">
                                {a.name}
                              </td>
                              <td className="py-2 px-2 text-slate-700">
                                {a.its_number}
                              </td>
                              <td className="py-2 px-2">
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {a.recommended_rule}
                                </span>
                              </td>
                              <td className="py-2 px-2 flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    runAction({
                                      action: "toggle_pin",
                                      its_number: a.its_number,
                                      pinned: !a.seat_pinned,
                                    })
                                  }
                                  title={a.seat_pinned ? "Unpin Seat" : "Pin Seat"}
                                  className={`p-1 rounded ${
                                    a.seat_pinned
                                      ? "text-amber-600 bg-amber-50"
                                      : "text-slate-500 hover:bg-slate-100"
                                  }`}
                                >
                                  <Pin className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUnassignSeat(a.its_number)}
                                  title="Unassign Seat"
                                  className="p-1 rounded text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  {/* Component Layout Tabs */}
                  <div className="flex flex-wrap gap-1.5">
                    {layouts.map((l, idx) => {
                      const seatsInLayout = l.zones.flatMap(
                        (z) =>
                          (z.seats || []).filter(
                            (s) =>
                              s.seat_type !== "aisle" && s.seat_type !== "blocked"
                          )
                      );
                      const filled = seatsInLayout.filter((s) =>
                        attendeeBySeatId.has(s.id)
                      ).length;
                      return (
                        <button
                          key={l.version_id}
                          type="button"
                          onClick={() => setActiveLayoutIdx(idx)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            activeLayoutIdx === idx
                              ? "bg-emerald-700 text-white border-emerald-700"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {l.version_name} ({filled}/{seatsInLayout.length})
                        </button>
                      );
                    })}
                  </div>

                  {/* Click Inspector */}
                  {inspectedMeta && (
                    <div className="p-3 rounded-xl bg-slate-900 text-white text-xs flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-amber-300">
                          Seat {inspectedMeta.seat.seat_number} (
                          {inspectedMeta.zone.zone_name} &bull;{" "}
                          {inspectedMeta.seat.seat_type})
                        </div>
                        {inspectedAttendee ? (
                          <div>
                            <strong>{inspectedAttendee.name}</strong> (ITS:{" "}
                            {inspectedAttendee.its_number} &bull; HOF:{" "}
                            {inspectedAttendee.hof_id} &bull; Age{" "}
                            {inspectedAttendee.age} &bull; Rule:{" "}
                            {inspectedAttendee.recommended_rule})
                          </div>
                        ) : inspectedCompanion ? (
                          <div>
                            <strong>{inspectedCompanion.full_name || inspectedCompanion.label}</strong>{" "}
                            <span className="text-orange-300">(Adjacent +Child Hold)</span>
                            {inspectedCompanionGuardian && (
                              <>
                                {" "}
                                &bull; Guardian:{" "}
                                <strong>{inspectedCompanionGuardian.name}</strong> (ITS:{" "}
                                {inspectedCompanionGuardian.its_number} &bull; HOF:{" "}
                                {inspectedCompanionGuardian.hof_id})
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="text-slate-300">Open seat</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {inspectedCompanion && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                {
                                  action: "release_companion",
                                  seat_id: inspectedMeta.seat.id,
                                },
                                `Released child hold on seat ${inspectedMeta.seat.seat_number}.`
                              )
                            }
                            className="px-2.5 py-1 rounded bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold flex items-center gap-1 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" /> Release Child Hold
                          </button>
                        )}
                        {inspectedAttendee && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                runAction({
                                  action: "toggle_pin",
                                  its_number: inspectedAttendee.its_number,
                                  pinned: !inspectedAttendee.seat_pinned,
                                })
                              }
                              className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-bold flex items-center gap-1"
                            >
                              {inspectedAttendee.seat_pinned ? (
                                <>
                                  <PinOff className="w-3 h-3" /> Unpin
                                </>
                              ) : (
                                <>
                                  <Pin className="w-3 h-3" /> Pin
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUnassignSeat(inspectedAttendee.its_number)
                              }
                              className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold"
                            >
                              Unassign
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setInspectedSeatId(null)}
                          className="p-1 rounded hover:bg-white/10"
                          aria-label="Close inspector"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Active Layout Zones */}
                  {activeLayout && (
                    <div className="space-y-4 overflow-x-auto">
                      {activeLayout.zones.map((zone) => {
                        const rowMap = new Map<number, Seat[]>();
                        for (const s of zone.seats || []) {
                          if (!rowMap.has(s.grid_y)) rowMap.set(s.grid_y, []);
                          rowMap.get(s.grid_y)!.push(s);
                        }
                        const q = mapSearch.trim().toLowerCase();
                        const zoneSeats = (zone.seats || []).filter(
                          (s) => s.seat_type !== "aisle" && s.seat_type !== "blocked"
                        );
                        const zoneAssigned = zoneSeats.filter(
                          (s) =>
                            attendeeBySeatId.has(s.id) ||
                            companionBySeatId.has(s.id)
                        ).length;
                        const pickedAtt = selectedUnassignedIts
                          ? unassignedAttendees.find(
                              (a) => a.its_number === selectedUnassignedIts
                            )
                          : null;
                        const isTargetZone = Boolean(
                          pickedAtt &&
                            ((pickedAtt.recommended_zone_steps || []).some((st) =>
                              zone.zone_name
                                .toLowerCase()
                                .includes(st.zone_name.toLowerCase())
                            ) ||
                              (pickedAtt.recommended_zone_name &&
                                zone.zone_name
                                  .toLowerCase()
                                  .includes(
                                    pickedAtt.recommended_zone_name.toLowerCase()
                                  )))
                        );
                        return (
                          <div
                            key={zone.id}
                            className={`p-3 rounded-xl border space-y-2 ${
                              isTargetZone
                                ? "border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-400/30"
                                : "border-slate-200 bg-slate-50/70"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-800">
                              <span>
                                {zone.floor_name || "Floor"} &mdash; {zone.zone_name}
                              </span>
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                                {zoneAssigned} / {zoneSeats.length} seated
                              </span>
                            </div>
                            <div className="space-y-1">
                              {Array.from(rowMap.entries())
                                .sort(([a], [b]) => a - b)
                                .map(([rowIdx, rSeats]) => (
                                  <div
                                    key={rowIdx}
                                    className="flex items-center gap-1"
                                  >
                                    {rSeats
                                      .sort((a, b) => a.grid_x - b.grid_x)
                                      .map((seat) => {
                                        const tileSizeClass =
                                          tileViewMode === "detailed"
                                            ? "w-[108px] h-[58px]"
                                            : "w-[78px] h-[48px]";
                                        if (seat.seat_type === "aisle") {
                                          return (
                                            <div
                                              key={seat.id}
                                              className={`${tileSizeClass} shrink-0`}
                                            />
                                          );
                                        }
                                        if (seat.seat_type === "blocked") {
                                          return (
                                            <div
                                              key={seat.id}
                                              className={`${tileSizeClass} rounded-lg bg-slate-700 text-slate-300 text-[9px] flex items-center justify-center shrink-0`}
                                            >
                                              BLK
                                            </div>
                                          );
                                        }
                                        const comp = companionBySeatId.get(seat.id);
                                        if (comp) {
                                          const parts = comp.label.trim().split(/\s+/);
                                          const compLast =
                                            parts.length > 1 ? parts[parts.length - 1] : "";
                                          const compFirstMid =
                                            parts.length > 1
                                              ? parts.slice(0, -1).join(" ")
                                              : comp.label;
                                          return (
                                            <button
                                              key={seat.id}
                                              type="button"
                                              onClick={() => setInspectedSeatId(seat.id)}
                                              title={`Seat ${seat.seat_number} — ${comp.label} (Adjacent +Child Hold — Click to inspect or release)`}
                                              className={`${tileSizeClass} px-1 rounded-lg border border-orange-400 bg-orange-100 hover:bg-orange-200 text-orange-950 text-[10px] font-bold flex flex-col items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                                inspectedSeatId === seat.id
                                                  ? "ring-2 ring-orange-600"
                                                  : ""
                                              }`}
                                            >
                                              <span>{seat.seat_number}</span>
                                              {tileViewMode === "detailed" && compLast ? (
                                                <>
                                                  <span className="text-[9px] text-orange-800 leading-tight truncate w-full text-center">
                                                    {compFirstMid}
                                                  </span>
                                                  <span className="text-[9px] text-orange-900 leading-tight truncate w-full text-center">
                                                    {compLast}
                                                  </span>
                                                </>
                                              ) : (
                                                <span className="text-[9px] text-orange-800 leading-tight truncate w-full text-center">
                                                  {comp.label}
                                                </span>
                                              )}
                                            </button>
                                          );
                                        }
                                        const occ = attendeeBySeatId.get(seat.id);
                                        const isHighlighted =
                                          Boolean(q) &&
                                          (seat.seat_number
                                            .toLowerCase()
                                            .includes(q) ||
                                            Boolean(
                                              occ &&
                                                (occ.name
                                                  .toLowerCase()
                                                  .includes(q) ||
                                                  occ.its_number
                                                    .toLowerCase()
                                                    .includes(q))
                                            ));
                                        const isOverride =
                                          occ &&
                                          occ.recommended_seat_type === "chair" &&
                                          seat.seat_type !== "chair";
                                        return (
                                          <button
                                            key={seat.id}
                                            type="button"
                                            draggable={Boolean(occ)}
                                            onDragStart={(e) => {
                                              if (!occ) return;
                                              e.dataTransfer.setData(
                                                "text/plain",
                                                occ.its_number
                                              );
                                            }}
                                            onDragOver={(e) => e.preventDefault()}
                                            onDrop={(e) => {
                                              e.preventDefault();
                                              const its =
                                                e.dataTransfer.getData("text/plain");
                                              if (its) handleAssignSeat(its, seat.id);
                                            }}
                                            onClick={() => {
                                              if (selectedUnassignedIts) {
                                                handleAssignSeat(
                                                  selectedUnassignedIts,
                                                  seat.id
                                                );
                                              } else {
                                                setInspectedSeatId(seat.id);
                                              }
                                            }}
                                            title={
                                              occ
                                                ? `Seat ${seat.seat_number} — ${occ.name} (ITS: ${occ.its_number}, Rule: ${occ.recommended_rule})`
                                                : `Seat ${seat.seat_number} (${seat.seat_type}) — Click or Drop to assign`
                                            }
                                            className={`${tileSizeClass} px-1 rounded-lg border text-[10px] font-bold flex flex-col items-center justify-center shrink-0 relative transition-all ${seatTypeColor(
                                              seat,
                                              Boolean(occ),
                                              isHighlighted
                                            )} ${
                                              selectedUnassignedIts && !occ
                                                ? "ring-2 ring-emerald-500/60"
                                                : ""
                                            }`}
                                          >
                                            <span>{seat.seat_number}</span>
                                            {occ &&
                                              (tileViewMode === "detailed" ? (
                                                <>
                                                  <span className="text-[9px] text-amber-200 leading-tight truncate w-full text-center">
                                                    {[
                                                      occ.first_name?.[0]
                                                        ? `${occ.first_name[0].toUpperCase()}.`
                                                        : "",
                                                      occ.middle_name || "",
                                                    ]
                                                      .filter(Boolean)
                                                      .join(" ")}
                                                  </span>
                                                  <span className="text-[9px] text-amber-100 leading-tight truncate w-full text-center">
                                                    {occ.last_name}
                                                  </span>
                                                </>
                                              ) : (
                                                <span className="text-[9px] text-amber-200 leading-tight truncate w-full text-center">
                                                  {[
                                                    occ.first_name?.[0]
                                                      ? `${occ.first_name[0].toUpperCase()}.`
                                                      : "",
                                                    occ.middle_name?.[0]
                                                      ? `${occ.middle_name[0].toUpperCase()}.`
                                                      : "",
                                                    occ.last_name || "",
                                                  ]
                                                    .filter(Boolean)
                                                    .join(" ")}
                                                </span>
                                              ))}
                                            {occ?.seat_pinned && (
                                              <Pin className="w-2.5 h-2.5 text-amber-300 absolute top-0.5 right-0.5" />
                                            )}
                                            {isOverride && (
                                              <AlertTriangle className="w-2.5 h-2.5 text-amber-300 absolute top-0.5 left-0.5" />
                                            )}
                                            {seat.vip_its_number && !occ && (
                                              <Lock className="w-2.5 h-2.5 text-amber-700 absolute top-0.5 right-0.5" />
                                            )}
                                          </button>
                                        );
                                      })}
                                  </div>
                                ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Right Panel (~25% Sticky on xl): Unassigned Members */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const its = e.dataTransfer.getData("text/plain");
                if (its) handleUnassignSeat(its);
              }}
              className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-4 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3"
            >
              <div>
                <h2 className="font-bold text-slate-900 text-sm">
                  Unassigned Members ({unassignedAttendees.length})
                </h2>
                <p className="text-[11px] text-slate-600">
                  Drag onto a seat (or click member &rarr; click seat). Drop seated
                  members here to unassign.
                </p>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={unassignedSearch}
                  onChange={(e) => setUnassignedSearch(e.target.value)}
                  placeholder="Search Name, ITS # or HOF ID..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setCategoryFilter("ALL")}
                  className={`px-2 py-1 rounded-full text-[11px] font-semibold border ${
                    categoryFilter === "ALL"
                      ? "bg-emerald-700 text-white border-emerald-700"
                      : "bg-slate-50 text-slate-700 border-slate-200"
                  }`}
                >
                  All ({unassignedAttendees.length})
                </button>
                {Array.from(categoryCounts.entries()).map(([cat, cnt]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-1 rounded-full text-[11px] font-semibold border ${
                      categoryFilter === cat
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    {cat} ({cnt})
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCategoryFilter("GUEST")}
                  className={`px-2 py-1 rounded-full text-[11px] font-semibold border ${
                    categoryFilter === "GUEST"
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-amber-50 text-amber-900 border-amber-200"
                  }`}
                >
                  Guest ({unassignedAttendees.filter((a) => a.guest).length})
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setUnassignedViewMode("grouped")}
                    className={`px-2 py-0.5 rounded ${
                      unassignedViewMode === "grouped"
                        ? "bg-white text-emerald-800 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    Grouped
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnassignedViewMode("flat")}
                    className={`px-2 py-0.5 rounded ${
                      unassignedViewMode === "flat"
                        ? "bg-white text-emerald-800 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    Flat List
                  </button>
                </div>
                <select
                  aria-label="Sort unassigned members"
                  value={unassignedSort}
                  onChange={(e) =>
                    setUnassignedSort(
                      e.target.value as "age_desc" | "hof_id" | "name"
                    )
                  }
                  className="px-2 py-1 text-[11px] border border-slate-300 rounded-lg bg-white"
                >
                  <option value="age_desc">Sort: Age Desc</option>
                  <option value="hof_id">Sort: HOF ID</option>
                  <option value="name">Sort: Name</option>
                </select>
              </div>

              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {filteredUnassigned.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-600 flex flex-col items-center gap-1">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    <span>No unassigned members match.</span>
                  </div>
                ) : unassignedViewMode === "grouped" ? (
                  groupedUnassigned.map((grp) => {
                    const isCollapsed = collapsedGroups.has(grp.ruleName);
                    return (
                      <div
                        key={grp.ruleName}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden"
                      >
                        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-100/80 border-b border-slate-200">
                          <button
                            type="button"
                            onClick={() => {
                              setCollapsedGroups((prev) => {
                                const next = new Set(prev);
                                if (next.has(grp.ruleName)) {
                                  next.delete(grp.ruleName);
                                } else {
                                  next.add(grp.ruleName);
                                }
                                return next;
                              });
                            }}
                            className="text-left flex-1 min-w-0"
                          >
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {grp.ruleName} ({grp.members.length}
                              {grp.extraChildSeats > 0
                                ? ` + ${grp.extraChildSeats} child`
                                : ""}
                              )
                            </div>
                            <div className="text-[10px] text-slate-600 truncate">
                              {grp.targetZones}
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                {
                                  action: "generate_proposal",
                                  dry_run: false,
                                  target_rule_name: grp.ruleName,
                                },
                                `Auto-assigned ${grp.ruleName} group.`
                              )
                            }
                            className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-semibold shrink-0 disabled:opacity-50"
                          >
                            Auto-Assign
                          </button>
                        </div>
                        {!isCollapsed && (
                          <div className="p-2 space-y-1.5">
                            {grp.members.map((a) => {
                              const isPicked =
                                selectedUnassignedIts === a.its_number;
                              return (
                                <div
                                  key={a.its_number}
                                  draggable
                                  onDragStart={(e) =>
                                    e.dataTransfer.setData(
                                      "text/plain",
                                      a.its_number
                                    )
                                  }
                                  onClick={() =>
                                    setSelectedUnassignedIts(
                                      isPicked ? null : a.its_number
                                    )
                                  }
                                  className={`p-2 rounded-lg border text-xs cursor-grab active:cursor-grabbing transition-all ${
                                    isPicked
                                      ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-600/30"
                                      : "border-slate-200 bg-white hover:border-slate-300"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-slate-900">
                                      {a.name}
                                    </span>
                                    <span className="text-[11px] font-semibold text-slate-600">
                                      Age {a.age}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-600">
                                    ITS: {a.its_number} &bull; HOF: {a.hof_id}
                                    {a.title ? ` • ${a.title}` : ""}
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    {a.chair && (
                                      <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-semibold">
                                        Chair
                                      </span>
                                    )}
                                    {(a.adjacent_child_seats_needed ?? 0) > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-900 text-[10px] font-semibold">
                                        +{a.adjacent_child_seats_needed} child seat(s)
                                      </span>
                                    )}
                                    {a.hof_riba && (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 text-[10px] font-semibold">
                                        Riba
                                      </span>
                                    )}
                                    {a.guest && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                                        Guest
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  filteredUnassigned.map((a) => {
                    const isPicked = selectedUnassignedIts === a.its_number;
                    return (
                      <div
                        key={a.its_number}
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData("text/plain", a.its_number)
                        }
                        onClick={() =>
                          setSelectedUnassignedIts(isPicked ? null : a.its_number)
                        }
                        className={`p-2.5 rounded-xl border text-xs cursor-grab active:cursor-grabbing transition-all ${
                          isPicked
                            ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-600/30"
                            : "border-slate-200 bg-slate-50/70 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{a.name}</span>
                          <span className="text-[11px] font-semibold text-slate-600">
                            Age {a.age}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          ITS: {a.its_number} &bull; HOF: {a.hof_id}
                          {a.title ? ` • Title: ${a.title}` : ""}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 text-[10px] font-bold">
                            Rec:{" "}
                            {a.recommended_zone_name
                              ? `${a.recommended_zone_name} (${a.recommended_seat_type})`
                              : a.recommended_rule}
                          </span>
                          {a.chair && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-semibold">
                              Chair
                            </span>
                          )}
                          {a.guest && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                              Guest
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Super Admin Phase 3 Rules Modal */}
      {rulesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="p3-rules-title"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 id="p3-rules-title" className="font-bold text-slate-900 text-base">
                Phase 3 Seating Rules (Priority Order)
              </h2>
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">
                      #{r.priority_no} {r.rule_name}
                    </span>{" "}
                    <span className="text-slate-600">
                      ({r.condition_type} &rarr; {r.target_seat_type || "general"}
                      {r.target_zone_name ? ` / Zone: ${r.target_zone_name}` : ""})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAction({ action: "delete_rule", id: r.id })}
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                    title="Delete Rule"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newRuleName.trim()) return;
                const config =
                  newRuleType === "title"
                    ? { title: newRuleConfigVal.trim() }
                    : newRuleType === "custom"
                    ? { field: "org", value: newRuleConfigVal.trim() }
                    : {};
                await runAction({
                  action: "save_rule",
                  rule_name: newRuleName.trim(),
                  priority_no: newRulePriority,
                  condition_type: newRuleType,
                  condition_config: config,
                  target_seat_type: newRuleSeatType,
                  target_zone_name: newRuleZoneName.trim() || null,
                });
                setNewRuleName("");
                setNewRuleConfigVal("");
                setNewRuleZoneName("");
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-200 text-xs"
            >
              <input
                type="text"
                required
                placeholder="Rule Name"
                value={newRuleName}
                onChange={(e) => setNewRuleName(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
              <input
                type="number"
                placeholder="Priority #"
                value={newRulePriority}
                onChange={(e) => setNewRulePriority(Number(e.target.value) || 70)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
              <select
                value={newRuleType}
                onChange={(e) =>
                  setNewRuleType(e.target.value as Phase3SeatingRule["condition_type"])
                }
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="title">Title (e.g. S, M)</option>
                <option value="chair">Chair</option>
                <option value="plus_child">+Child Guardian</option>
                <option value="age_range">Child Age Range</option>
                <option value="vip">VIP</option>
                <option value="custom">Custom (Org)</option>
              </select>
              <input
                type="text"
                placeholder="Condition Value (e.g. S, M)"
                value={newRuleConfigVal}
                onChange={(e) => setNewRuleConfigVal(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
              <select
                value={newRuleSeatType}
                onChange={(e) =>
                  setNewRuleSeatType(
                    e.target.value as NonNullable<
                      Phase3SeatingRule["target_seat_type"]
                    >
                  )
                }
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="general">General</option>
                <option value="chair">Chair</option>
                <option value="plus_child">+Child</option>
                <option value="child">Child</option>
                <option value="vip">VIP</option>
              </select>
              <input
                type="text"
                placeholder="Target Zone Name (Optional)"
                value={newRuleZoneName}
                onChange={(e) => setNewRuleZoneName(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={busy}
                className="sm:col-span-3 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
              >
                Add Rule
              </button>
            </form>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
