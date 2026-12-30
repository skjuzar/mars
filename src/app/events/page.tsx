"use client";

import { useEffect, useMemo, useState } from "react";
import { ColumnDef } from "@tanstack/react-table";
import {
  Armchair,
  CalendarCheck,
  Edit,
  FileCheck2,
  MapPin,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { PortalShell, type FamilyContextState } from "@/components/PortalShell";
import { DataTable } from "@/components/DataTable";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import { AddressAutocomplete } from "@/components/AddressAutocomplete";
import { SeatPicker } from "@/components/SeatPicker";
import { formatDualDate } from "@/lib/hijri";
import type {
  EventRecord,
  EventSignup,
  EventSlot,
  Seat,
  SeatZone,
  SherullahRegistration,
} from "@/types/database";

type SherullahSlotMeta = EventSlot & {
  total_jaali_seats: number;
  available_jaali_seats: number;
  is_locked?: boolean;
};

interface MemberWaitlistItem {
  id: string;
  slot_id: string;
  its_number: string;
  priority_tier: number;
  status: "pending" | "assigned" | "cancelled";
  seat_number?: string;
  position: number | null;
}

export default function EventsPage() {
  const [ctx, setCtx] = useState<FamilyContextState | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [signups, setSignups] = useState<EventSignup[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<EventRecord | null>(null);

  // Sign-Up Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedIts, setSelectedIts] = useState("");
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [signupRole, setSignupRole] = useState<"host" | "co_host" | "attendee">("attendee");
  const [coHostPrompt, setCoHostPrompt] = useState<{
    mode: "select_slot" | "conflict_submit";
    slotId: string;
    hostLocation?: string | null;
  } | null>(null);
  const [locationMode, setLocationMode] = useState<"fixed" | "other">("fixed");
  const [customLocation, setCustomLocation] = useState("");
  const [zones, setZones] = useState<SeatZone[]>([]);

  // Sherullah Phase 1 & Phase 2 State
  const [sherullahRegs, setSherullahRegs] = useState<SherullahRegistration[]>([]);
  const [sherullahSlots, setSherullahSlots] = useState<SherullahSlotMeta[]>([]);
  const [shWaitlist, setShWaitlist] = useState<MemberWaitlistItem[]>([]);
  const [shSettings, setShSettings] = useState<{
    reservedJaaliPerDay: number;
    waitlistBonusCapPct: number;
    editLockoutHours: number;
  }>({ reservedJaaliPerDay: 1, waitlistBonusCapPct: 25, editLockoutHours: 4 });
  const [phase2SlotId, setPhase2SlotId] = useState("");
  const [sherullahModalTab, setSherullahModalTab] = useState<"attendance" | "jaali">(
    "attendance"
  );
  const [phase2Zones, setPhase2Zones] = useState<SeatZone[]>([]);
  const [phase2SelectedSeat, setPhase2SelectedSeat] = useState<Seat | null>(null);
  const [shChair, setShChair] = useState<boolean | null>(null);
  const [shDaily, setShDaily] = useState<boolean | null>(null);
  const [shWeekend, setShWeekend] = useState<boolean | null>(null);
  const [shLayali, setShLayali] = useState<boolean | null>(null);
  const [shLQ, setShLQ] = useState<boolean | null>(null);
  const [shJaaliReq, setShJaaliReq] = useState<boolean | null>(null);
  const [shEligible, setShEligible] = useState<boolean | null>(null);
  const [shSlotIds, setShSlotIds] = useState<string[]>([]);
  const [lqPromptStep, setLqPromptStep] = useState<
    null | "ask_missed" | "hope_attend"
  >(null);
  const [lqPromptFromSubmit, setLqPromptFromSubmit] = useState(false);
  const [lqConfirmedNo, setLqConfirmedNo] = useState(false);
  const [phase1View, setPhase1View] = useState<"questions" | "days">("questions");
  const [daysFilter, setDaysFilter] = useState<"all" | "selected">("all");
  const [signupMemberFilter, setSignupMemberFilter] = useState<string>("all");
  const [showAllMembersAdmin, setShowAllMembersAdmin] = useState(false);
  const [shBusy, setShBusy] = useState(false);
  const [selectedSeat, setSelectedSeat] = useState<Seat | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );

  const loadAll = async () => {
    const [evRes, suRes] = await Promise.all([
      fetch("/api/events?includeUpcoming=true"),
      fetch("/api/signups"),
    ]);
    if (evRes.ok) {
      const d = await evRes.json();
      const list = d.events || [];
      setEvents(list);
      if (!selectedEvent && list.length > 0) setSelectedEvent(list[0]);
    }
    if (suRes.ok) {
      const d = await suRes.json();
      setSignups(d.signups || []);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const adultFamilyMembers = useMemo(
    () =>
      (ctx?.familyMembers || []).filter((m) =>
        selectedEvent?.event_type === "sherullah"
          ? m.is_adult || m.is_sherullah_eligible || (m.age ?? 0) >= 7
          : m.is_adult
      ),
    [ctx, selectedEvent?.event_type]
  );

  const loadSherullahState = async (eventId: string) => {
    try {
      const res = await fetch(`/api/sherullah?eventId=${eventId}`);
      if (!res.ok) return;
      const data = await res.json();
      setSherullahRegs(data.registrations || []);
      const sls: SherullahSlotMeta[] = data.slots || [];
      setSherullahSlots(sls);
      setShWaitlist(data.waitlist || []);
      if (data.settings) setShSettings(data.settings);
      const firstNonLq = sls.find((s) => !s.is_lailat_ul_qadr);
      setPhase2SlotId((prev) =>
        prev && sls.some((s) => s.id === prev && !s.is_lailat_ul_qadr)
          ? prev
          : firstNonLq?.id || ""
      );
    } catch {
      // ignore
    }
  };

  const refreshOccupiedSeats = async (
    slotId: string,
    setZonesFn: React.Dispatch<React.SetStateAction<SeatZone[]>>
  ) => {
    try {
      const res = await fetch(`/api/seats?slotId=${slotId}&occupiedOnly=true`);
      if (!res.ok) return;
      const d = (await res.json()) as { occupiedSeatIds?: string[] };
      const occSet = new Set(d.occupiedSeatIds || []);
      setZonesFn((prev) =>
        prev.map((z) => ({
          ...z,
          seats: (z.seats || []).map((s) => ({
            ...s,
            is_occupied: occSet.has(s.id),
          })),
        }))
      );
    } catch {
      // ignore transient poll errors
    }
  };

  useEffect(() => {
    if (
      !modalOpen ||
      selectedEvent?.event_type !== "sherullah" ||
      selectedEvent.sherullah_phase !== "phase_2" ||
      !phase2SlotId ||
      !selectedIts
    ) {
      setPhase2Zones([]);
      setPhase2SelectedSeat(null);
      return;
    }
    setPhase2SelectedSeat(null);
    fetch(
      `/api/seats?eventId=${selectedEvent.id}&slotId=${phase2SlotId}&itsNumber=${selectedIts}`
    )
      .then((r) => r.json())
      .then((d) => setPhase2Zones(d.zones || []))
      .catch(() => {});

    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshOccupiedSeats(phase2SlotId, setPhase2Zones);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [modalOpen, selectedEvent, phase2SlotId, selectedIts]);

  const openSignUpModal = (ev: EventRecord, initialIts?: string) => {
    setSelectedEvent(ev);
    setSelectedIts(initialIts || adultFamilyMembers[0]?.its_number || "");
    setSelectedSlotIds(ev.slots?.[0] ? [ev.slots[0].id] : []);
    setSignupRole("attendee");
    setLocationMode("fixed");
    setCustomLocation("");
    setSelectedSeat(null);
    setFeedback(null);
    setPhase1View("questions");
    setDaysFilter("all");
    setSherullahModalTab(
      ev.event_type === "sherullah" && ev.sherullah_phase === "phase_2"
        ? "jaali"
        : "attendance"
    );
    setModalOpen(true);
    if (ev.event_type === "sherullah") {
      loadSherullahState(ev.id);
    } else {
      setSherullahRegs([]);
      setSherullahSlots([]);
    }
  };

  useEffect(() => {
    if (!modalOpen || selectedEvent?.event_type !== "sherullah" || !selectedIts) return;
    const existing = sherullahRegs.find((r) => r.its_number === selectedIts);
    const member = (ctx?.familyMembers || []).find((m) => m.its_number === selectedIts);
    if (existing) {
      setShChair(Boolean(existing.chair_needed));
      setShDaily(Boolean(existing.daily));
      setShWeekend(Boolean(existing.weekend_only));
      setShLayali(Boolean(existing.layali_fadhela));
      setShLQ(Boolean(existing.lailat_ul_qadr));
      setShJaaliReq(Boolean(existing.jaali_requested));
      const existingSignupSlotIds = signups
        .filter(
          (s) =>
            s.event_id === selectedEvent.id &&
            s.its_number === selectedIts &&
            s.status === "confirmed"
        )
        .map((s) => s.slot_id);
      setShSlotIds(
        existing.daily
          ? (selectedEvent.slots || []).map((sl) => sl.id)
          : existingSignupSlotIds
      );
    } else {
      setShChair(Boolean(member?.chair));
      setShDaily(null);
      setShWeekend(null);
      setShLayali(null);
      setShLQ(null);
      setShJaaliReq(null);
      setShEligible(null);
      setShSlotIds([]);
    }
  }, [modalOpen, selectedEvent, selectedIts, sherullahRegs, signups, ctx]);

  useEffect(() => {
    if (
      !modalOpen ||
      selectedEvent?.event_type !== "sherullah" ||
      (selectedEvent.sherullah_phase || "phase_1") === "phase_3" ||
      !selectedIts
    ) {
      return;
    }
    const allAnswered =
      shChair !== null &&
      shDaily !== null &&
      (shDaily === true ||
        (shWeekend !== null && shLayali !== null && shLQ !== null));
    if (!allAnswered) {
      setShEligible(null);
      setShJaaliReq(null);
      return;
    }
    let cancelled = false;
    fetch("/api/sherullah", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "check_eligibility",
        event_id: selectedEvent.id,
        its_number: selectedIts,
        chair_needed: Boolean(shChair),
        daily: Boolean(shDaily),
        weekend_only: Boolean(shWeekend),
        layali_fadhela: Boolean(shLayali),
        lailat_ul_qadr: Boolean(shLQ),
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const ok = Boolean(d.eligible);
        setShEligible(ok);
        if (!ok) setShJaaliReq(null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    modalOpen,
    selectedEvent,
    selectedIts,
    shChair,
    shDaily,
    shWeekend,
    shLayali,
    shLQ,
  ]);

  // Load Seat Master zones whenever modal is open for a Sherullah or Seat-Master-enabled slot
  useEffect(() => {
    if (!modalOpen || !selectedEvent || selectedSlotIds.length === 0 || !selectedIts) {
      return;
    }
    const activeSlot = (selectedEvent.slots || []).find(
      (s) => s.id === selectedSlotIds[0]
    );
    const needsSeatPicker =
      Boolean(activeSlot?.seat_master_enabled) ||
      selectedEvent.event_type === "sherullah";

    if (!needsSeatPicker) {
      setZones([]);
      return;
    }
    const slotId = selectedSlotIds[0];
    fetch(
      `/api/seats?eventId=${selectedEvent.id}&slotId=${slotId}&itsNumber=${selectedIts}`
    )
      .then((r) => r.json())
      .then((d) => setZones(d.zones || []))
      .catch(() => {});

    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshOccupiedSeats(slotId, setZones);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [modalOpen, selectedEvent, selectedSlotIds, selectedIts]);

  useEffect(() => {
    if (!selectedEvent) return;
    const picked = (selectedEvent.slots || []).filter((s) =>
      selectedSlotIds.includes(s.id)
    );
    const canAttend =
      picked.length > 0
        ? picked.every((s) => s.attendee_signup_needed !== false)
        : (selectedEvent.slots || []).some(
            (s) => s.attendee_signup_needed !== false
          );
    if (!canAttend && signupRole === "attendee") {
      setSignupRole("host");
    }
  }, [selectedEvent, selectedSlotIds, signupRole]);

  const toggleSlot = (slotId: string) => {
    if (!selectedEvent) return;
    const isAlreadySelected = selectedSlotIds.includes(slotId);

    if (!isAlreadySelected && signupRole !== "attendee") {
      const hostSignup = signups.find(
        (s) => s.slot_id === slotId && s.signup_role === "host"
      );
      if (hostSignup) {
        const coHostCount = signups.filter(
          (s) => s.slot_id === slotId && s.signup_role === "co_host"
        ).length;
        const maxCoHosts = Math.max(0, Number(selectedEvent.max_co_hosts) || 0);
        if (coHostCount >= maxCoHosts) {
          setFeedback({
            type: "error",
            text: "The permitted number of Co-hosts for this day/slot has already been reached.",
          });
          return;
        }
        setCoHostPrompt({
          mode: "select_slot",
          slotId,
          hostLocation: hostSignup.custom_location,
        });
        return;
      }
    }

    if (selectedEvent.allow_multi_day) {
      setSelectedSlotIds((prev) =>
        prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId]
      );
    } else {
      setSelectedSlotIds([slotId]);
    }
  };

  const submitSignup = async (overrideRole?: "host" | "co_host" | "attendee") => {
    if (!selectedEvent) return;
    setSubmitting(true);
    setFeedback(null);

    const roleToSubmit = overrideRole || signupRole;

    try {
      const res = await fetch("/api/signups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: selectedEvent.id,
          slot_ids: selectedSlotIds,
          its_number: selectedIts,
          signup_role: roleToSubmit,
          seat_id: selectedSeat?.id || null,
          custom_location:
            roleToSubmit === "co_host"
              ? null
              : locationMode === "other"
              ? customLocation
              : null,
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.code === "HOST_TAKEN_COHOST_AVAILABLE") {
        setCoHostPrompt({
          mode: "conflict_submit",
          slotId: data.slot_id || selectedSlotIds[0],
        });
        setSubmitting(false);
        return;
      }
      if (res.status === 409 && data.code === "SEAT_TAKEN") {
        setSelectedSeat(null);
        const targetSlot = data.slot_id || selectedSlotIds[0];
        if (targetSlot) void refreshOccupiedSeats(targetSlot, setZones);
      }
      if (!res.ok) throw new Error(data.error || "Sign-up failed");
      setFeedback({
        type: "success",
        text: "Sign-up confirmed! A confirmation email has been sent.",
      });
      await loadAll();
      setTimeout(() => setModalOpen(false), 1200);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Error submitting sign-up",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitSignup();
  };

  const handleCancelSignup = async (id: string) => {
    const ok = await requestConfirm({
      title: "Cancel Sign-Up?",
      message: "Are you sure you want to cancel this sign-up?",
      confirmLabel: "Cancel Sign-Up",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/signups?id=${id}`, { method: "DELETE" });
    showToast("Sign-up cancelled.", "success");
    loadAll();
    if (selectedEvent?.event_type === "sherullah") {
      loadSherullahState(selectedEvent.id);
    }
  };

  const getMatchingSlotIds = (
    slots: EventSlot[],
    opts: {
      daily: boolean;
      weekendOnly: boolean;
      layaliFadhela: boolean;
      lailatUlQadr: boolean;
    }
  ): string[] => {
    if (opts.daily) return slots.map((s) => s.id);
    return slots
      .filter((s) => {
        if (opts.weekendOnly) {
          const [y, m, d] = s.event_date.split("-").map(Number);
          if (y && m && d) {
            const dow = new Date(y, m - 1, d).getDay();
            if (dow === 0 || dow === 6) return true;
          }
        }
        if (
          opts.layaliFadhela &&
          /\bsherullah\s+(16|18|20)\b/i.test(s.sub_event_name || "")
        ) {
          return true;
        }
        if (opts.lailatUlQadr && s.is_lailat_ul_qadr) return true;
        return false;
      })
      .map((s) => s.id);
  };

  const syncShSlotsForToggles = (nextOpts: {
    daily: boolean;
    weekendOnly: boolean;
    layaliFadhela: boolean;
    lailatUlQadr: boolean;
  }) => {
    const slots = selectedEvent?.slots || [];
    const matched = getMatchingSlotIds(slots, nextOpts);
    if (nextOpts.daily) {
      setShSlotIds(matched);
      return;
    }
    const prevMatched = new Set(
      getMatchingSlotIds(slots, {
        daily: Boolean(shDaily),
        weekendOnly: Boolean(shWeekend),
        layaliFadhela: Boolean(shLayali),
        lailatUlQadr: Boolean(shLQ),
      })
    );
    const nextSet = new Set(matched);
    // Keep manually added extra slots, drop slots that were only auto-selected by a turned-off toggle
    setShSlotIds((prev) => {
      const kept = prev.filter((id) => !prevMatched.has(id) || nextSet.has(id));
      return Array.from(new Set([...kept, ...matched]));
    });
  };

  const submitSherullahPhase1 = async (overrideLq?: boolean) => {
    if (!selectedEvent || !selectedIts) return;
    const effectiveLq = overrideLq !== undefined ? overrideLq : shLQ;
    setShBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/sherullah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register_phase1",
          event_id: selectedEvent.id,
          its_number: selectedIts,
          chair_needed: shChair,
          daily: shDaily,
          weekend_only: shDaily ? false : shWeekend,
          layali_fadhela: shDaily ? false : shLayali,
          lailat_ul_qadr: shDaily ? true : effectiveLq,
          jaali_requested: shEligible ? shJaaliReq : false,
          selected_slot_ids: shSlotIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Phase 1 registration failed." });
      } else {
        setFeedback({
          type: "success",
          text: "Sherullah Phase 1 registration saved and confirmation email sent.",
        });
        loadAll();
        loadSherullahState(selectedEvent.id);
      }
    } catch {
      setFeedback({ type: "error", text: "Network error submitting registration." });
    } finally {
      setShBusy(false);
    }
  };

  const handleSherullahPhase1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || !selectedIts) return;
    const lqSlotIds = (selectedEvent.slots || [])
      .filter((s) => s.is_lailat_ul_qadr)
      .map((s) => s.id);
    const hasLqSelected =
      shDaily || shLQ || lqSlotIds.some((id) => shSlotIds.includes(id));

    if (!hasLqSelected && !lqConfirmedNo) {
      setLqPromptFromSubmit(true);
      setLqPromptStep("ask_missed");
      return;
    }
    const existingReg = sherullahRegs.find((r) => r.its_number === selectedIts);
    if (
      existingReg &&
      existingReg.jaali_quota_days > 0 &&
      (shEligible === false || shJaaliReq === false)
    ) {
      const ok = await requestConfirm({
        title: "Release Jaali Quota?",
        message:
          "This update makes you ineligible for Jaali sitting. Your allocated Jaali quota and any booked Jaali seats will be released. Continue?",
        confirmLabel: "Continue",
        variant: "danger",
      });
      if (!ok) return;
    }
    await submitSherullahPhase1();
  };

  const handleSherullahAllocateJaali = async (slotId: string, seatId?: string) => {
    if (!selectedEvent || !selectedIts) return;
    setShBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/sherullah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "allocate_phase2_jaali",
          event_id: selectedEvent.id,
          its_number: selectedIts,
          slot_id: slotId,
          seat_id: seatId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409) {
          setPhase2SelectedSeat(null);
          void refreshOccupiedSeats(slotId, setPhase2Zones);
        }
        setFeedback({ type: "error", text: data.error || "Could not allocate Jaali seat." });
      } else {
        setFeedback({
          type: "success",
          text: `Jaali seat ${data.seat_number} allocated for ${data.date}.`,
        });
        setPhase2SelectedSeat(null);
        await Promise.all([loadAll(), loadSherullahState(selectedEvent.id)]);
      }
    } catch {
      setFeedback({ type: "error", text: "Network error allocating Jaali seat." });
    } finally {
      setShBusy(false);
    }
  };

  const handleSherullahReleaseJaali = async (slotId: string) => {
    if (!selectedEvent || !selectedIts) return;
    const ok = await requestConfirm({
      title: "Release Jaali Seat?",
      message: "Release your Jaali seat for this date?",
      confirmLabel: "Release Seat",
      variant: "danger",
    });
    if (!ok) return;
    setShBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/sherullah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "release_phase2_jaali",
          event_id: selectedEvent.id,
          its_number: selectedIts,
          slot_id: slotId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Could not release seat." });
      } else {
        setFeedback({ type: "success", text: "Jaali seat released." });
        await Promise.all([loadAll(), loadSherullahState(selectedEvent.id)]);
      }
    } finally {
      setShBusy(false);
    }
  };

  const handleSherullahRegisterWaitlist = async (slotId: string) => {
    if (!selectedEvent || !selectedIts) return;
    setShBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/sherullah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register_waitlist",
          event_id: selectedEvent.id,
          its_number: selectedIts,
          slot_id: slotId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Waitlist registration failed." });
      } else {
        setFeedback({ type: "success", text: "Registered on Jaali waitlist for this date." });
        await loadSherullahState(selectedEvent.id);
      }
    } finally {
      setShBusy(false);
    }
  };

  const renderYesNoSegmented = (
    label: string,
    value: boolean | null,
    onChange: (val: boolean) => void,
    hint?: string
  ) => (
    <div className="flex flex-wrap items-center justify-between gap-3 py-1.5">
      <div>
        <span className="text-sm font-semibold text-slate-800">{label}</span>
        {hint && (
          <span className="ml-2 text-xs font-medium text-slate-600">{hint}</span>
        )}
        {value === null && (
          <span className="ml-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 px-1.5 py-0.5 rounded">
            Select Yes or No
          </span>
        )}
      </div>
      <div
        role="radiogroup"
        aria-label={label}
        className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 shadow-xs"
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === true}
          onClick={() => onChange(true)}
          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            value === true
              ? "bg-emerald-600 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Yes
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value === false}
          onClick={() => onChange(false)}
          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            value === false
              ? "bg-slate-700 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          No
        </button>
      </div>
    </div>
  );

  const familyItsSet = useMemo(
    () => new Set((ctx?.familyMembers || []).map((m) => m.its_number)),
    [ctx]
  );

  const visibleSignups = useMemo(() => {
    const toTime24 = (slot?: EventSlot | null): string => {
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

    const isStaff = ctx?.role === "admin" || ctx?.role === "super_admin";
    const filtered = signups.filter((s) => {
      if (selectedEvent && s.event_id !== selectedEvent.id) return false;
      if (!(isStaff && showAllMembersAdmin) && !familyItsSet.has(s.its_number)) {
        return false;
      }
      if (signupMemberFilter !== "all" && s.its_number !== signupMemberFilter) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const itsCmp = a.its_number.localeCompare(b.its_number);
      if (itsCmp !== 0) return itsCmp;
      const dateCmp = (a.slot?.event_date || "").localeCompare(
        b.slot?.event_date || ""
      );
      if (dateCmp !== 0) return dateCmp;
      return toTime24(a.slot).localeCompare(toTime24(b.slot));
    });
  }, [signups, selectedEvent, signupMemberFilter, familyItsSet, showAllMembersAdmin, ctx?.role]);

  const eventSupportsRole = (ev?: EventRecord) =>
    Boolean(
      ev &&
        ev.event_type !== "sherullah" &&
        ((ev.max_co_hosts ?? 0) > 0 ||
          Boolean(ev.allow_other_location) ||
          (ev.slots || []).some((sl) => sl.attendee_signup_needed === false))
    );

  const eventSupportsSeat = (ev?: EventRecord) =>
    Boolean(
      ev &&
        (ev.event_type === "sherullah" ||
          (ev.slots || []).some((sl) => Boolean(sl.seat_master_enabled)))
    );

  const eventSupportsRaza = (ev?: EventRecord) => Boolean(ev?.requires_raza);

  const showRoleColumn = useMemo(() => {
    if (
      visibleSignups.some(
        (s) => s.signup_role === "host" || s.signup_role === "co_host"
      )
    ) {
      return true;
    }
    return selectedEvent
      ? eventSupportsRole(selectedEvent)
      : events.some((ev) => eventSupportsRole(ev));
  }, [visibleSignups, selectedEvent, events]);

  const showSeatColumn = useMemo(() => {
    if (visibleSignups.some((s) => Boolean(s.seat_id || s.seat?.seat_number))) {
      return true;
    }
    return selectedEvent
      ? eventSupportsSeat(selectedEvent)
      : events.some((ev) => eventSupportsSeat(ev));
  }, [visibleSignups, selectedEvent, events]);

  const showRazaColumn = useMemo(() => {
    if (visibleSignups.some((s) => s.raza_status !== "not_required")) {
      return true;
    }
    return selectedEvent
      ? eventSupportsRaza(selectedEvent)
      : events.some((ev) => eventSupportsRaza(ev));
  }, [visibleSignups, selectedEvent, events]);

  const signupColumns: ColumnDef<EventSignup>[] = [
    {
      header: "ITS #",
      accessorKey: "its_number",
    },
    {
      header: "Member Name",
      accessorFn: (row) =>
        `${row.member?.first_name || ""} ${row.member?.last_name || ""}`,
    },
    {
      header: "Date (Gregorian / Hijri)",
      accessorFn: (row) => {
        if (!row.slot?.event_date) return "";
        const d = formatDualDate(row.slot.event_date);
        return `${d.gregorian} (${d.hijri})`;
      },
    },
    {
      header: "Slot / Sub-Event",
      accessorFn: (row) =>
        `${row.slot?.sub_event_name ? `${row.slot.sub_event_name} - ` : ""}${
          row.slot?.time_slot_label || ""
        }`,
    },
    ...(showRoleColumn
      ? [
          {
            header: "Role",
            accessorFn: (row: EventSignup) => {
              const ev = events.find((e) => e.id === row.event_id);
              if (ev && !eventSupportsRole(ev) && row.signup_role === "attendee") {
                return "—";
              }
              return row.signup_role === "host"
                ? "Host"
                : row.signup_role === "co_host"
                ? "Co-host"
                : "Attendee";
            },
            cell: ({ row }: { row: { original: EventSignup } }) => {
              const ev = events.find((e) => e.id === row.original.event_id);
              if (
                ev &&
                !eventSupportsRole(ev) &&
                row.original.signup_role === "attendee"
              ) {
                return <span className="text-slate-500">—</span>;
              }
              return row.original.signup_role === "host" ? (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold">
                  Host
                </span>
              ) : row.original.signup_role === "co_host" ? (
                <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[11px] font-semibold">
                  Co-host
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium">
                  Attendee
                </span>
              );
            },
          },
        ]
      : []),
    ...(showSeatColumn
      ? [
          {
            header: "Seat #",
            accessorFn: (row: EventSignup) => row.seat?.seat_number || "—",
          },
        ]
      : []),
    {
      header: "Location",
      accessorFn: (row) => row.custom_location || selectedEvent?.default_location || "Masjid",
    },
    ...(showRazaColumn
      ? [
          {
            header: "Raza",
            accessorFn: (row: EventSignup) => {
              const ev = events.find((e) => e.id === row.event_id);
              if (
                ev &&
                !eventSupportsRaza(ev) &&
                row.raza_status === "not_required"
              ) {
                return "—";
              }
              return row.raza_status;
            },
          },
        ]
      : []),
    {
      id: "actions",
      header: "Action",
      enableColumnFilter: false,
      enableSorting: false,
      cell: ({ row }) => {
        const canCancel =
          familyItsSet.has(row.original.its_number) ||
          ctx?.role === "admin" ||
          ctx?.role === "super_admin";
        if (!canCancel) return null;
        const ev = events.find((e) => e.id === row.original.event_id);
        const canEditSherullah =
          ev?.event_type === "sherullah" &&
          ev.is_active &&
          adultFamilyMembers.some((m) => m.its_number === row.original.its_number);
        return (
          <div className="flex items-center gap-1">
            {canEditSherullah && ev && (
              <button
                type="button"
                onClick={() => openSignUpModal(ev, row.original.its_number)}
                title="Edit Sherullah Sign-Up"
                className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
              >
                <Edit className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCancelSignup(row.original.id)}
              title="Cancel Sign-Up"
              className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <PortalShell onContextLoaded={setCtx}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Community Events</h1>
          <p className="text-sm text-slate-600">
            Sign up eligible adult family members (age 14+) and view community registrations.
          </p>
        </div>

        {/* Active Events Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {events.map((ev) => {
            const isSelected = selectedEvent?.id === ev.id;
            return (
              <div
                key={ev.id}
                onClick={() => setSelectedEvent(ev)}
                className={`cursor-pointer rounded-xl border p-4 transition-all bg-white shadow-sm ${
                  isSelected
                    ? "border-emerald-600 ring-2 ring-emerald-600/20"
                    : "border-slate-200 hover:border-emerald-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-slate-900">{ev.title}</h3>
                  {ev.event_type === "sherullah" && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold uppercase flex items-center gap-1 shrink-0">
                      <Armchair className="w-3 h-3" /> Seat Master
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                  {ev.description || "Community event"}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-3 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {ev.allow_multi_day ? "Multi-Day Allowed" : "Single Day/Slot"}
                  </span>
                  {ev.requires_raza && (
                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 flex items-center gap-1">
                      <FileCheck2 className="w-3 h-3" /> Raza Required
                    </span>
                  )}
                  {ev.is_slot_exclusive && (
                    <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                      Exclusive Slot
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between gap-2">
                  {!ev.is_active && ev.registration_start_at ? (
                    <span className="text-[11px] font-medium text-amber-800">
                      Opens{" "}
                      {new Date(ev.registration_start_at).toLocaleString("en-US", {
                        timeZone: "America/Los_Angeles",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      })}{" "}
                      PST
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    disabled={!ev.is_active}
                    onClick={(e) => {
                      e.stopPropagation();
                      openSignUpModal(ev);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <CalendarCheck className="w-3.5 h-3.5" />
                    <span>
                      {!ev.is_active
                        ? "Opens Soon"
                        : ev.event_type === "sherullah" &&
                          signups.some(
                            (s) =>
                              s.event_id === ev.id &&
                              familyItsSet.has(s.its_number)
                          )
                        ? "Sign Up / Edit"
                        : "Sign Up"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Host Attendees View (visible when user's family is Host for any slot) */}
        {(() => {
          const hostedSignups = signups.filter(
            (s) =>
              (!selectedEvent || s.event_id === selectedEvent.id) &&
              s.signup_role === "host" &&
              familyItsSet.has(s.its_number)
          );
          if (hostedSignups.length === 0) return null;
          return (
            <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-5 shadow-sm space-y-3">
              <h2 className="font-bold text-amber-950 text-sm">
                Members Attending Your Hosted Day &amp; Time
              </h2>
              {hostedSignups.map((hostSignup) => {
                const slotAttendees = signups.filter(
                  (s) =>
                    s.slot_id === hostSignup.slot_id && s.signup_role !== "host"
                );
                const dual = hostSignup.slot?.event_date
                  ? formatDualDate(hostSignup.slot.event_date)
                  : null;
                return (
                  <div
                    key={hostSignup.id}
                    className="bg-white rounded-lg border border-amber-200 p-3 text-xs space-y-2"
                  >
                    <div className="font-semibold text-slate-900">
                      {dual ? `${dual.gregorian} (${dual.hijri})` : ""} &bull;{" "}
                      {hostSignup.slot?.time_slot_label} —{" "}
                      <span className="text-emerald-700">
                        {slotAttendees.length} Attendee(s)
                      </span>
                    </div>
                    {slotAttendees.length === 0 ? (
                      <div className="text-slate-500">No attendees signed up yet.</div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {slotAttendees.map((att) => (
                          <span
                            key={att.id}
                            className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 font-medium"
                          >
                            {att.member?.first_name} {att.member?.last_name} (ITS:{" "}
                            {att.its_number})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* All Members' Sign-Ups Transparency Table */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-700" />
              <h2 className="font-bold text-slate-900">
                Member Sign-Ups{" "}
                {selectedEvent ? `— ${selectedEvent.title}` : "(All Events)"}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(ctx?.role === "admin" || ctx?.role === "super_admin") && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAllMembersAdmin((prev) => !prev);
                    setSignupMemberFilter("all");
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    showAllMembersAdmin
                      ? "bg-amber-600 text-white border-amber-700"
                      : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  {showAllMembersAdmin
                    ? "Showing All Members (Admin)"
                    : "Show All Members (Admin)"}
                </button>
              )}
              {(ctx?.familyMembers || []).length > 1 && !showAllMembersAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setSignupMemberFilter("all")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      signupMemberFilter === "all"
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    All Family ({(ctx?.familyMembers || []).length})
                  </button>
                  {(ctx?.familyMembers || []).map((m) => (
                    <button
                      key={m.its_number}
                      type="button"
                      onClick={() => setSignupMemberFilter(m.its_number)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        signupMemberFilter === m.its_number
                          ? "bg-emerald-700 text-white border-emerald-700"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {m.first_name} ({m.its_number})
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
          <DataTable
            columns={signupColumns}
            data={visibleSignups}
            searchPlaceholder="Search sign-ups by name, ITS, seat..."
          />
        </div>
      </div>

      {/* Sign-Up Modal */}
      {modalOpen && selectedEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div
            className={`bg-white rounded-2xl shadow-xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5 transition-all ${
              selectedEvent.event_type === "sherullah" &&
              selectedEvent.sherullah_phase === "phase_2" &&
              sherullahModalTab === "jaali"
                ? "max-w-[96vw]"
                : "max-w-3xl"
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Sign Up: {selectedEvent.title}
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedEvent.default_location || "Community Center"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                title="Close"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {feedback && (
              <div
                className={`p-3 rounded-lg text-xs font-medium ${
                  feedback.type === "error"
                    ? "bg-rose-50 text-rose-700 border border-rose-200"
                    : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                }`}
              >
                {feedback.text}
              </div>
            )}

            <form onSubmit={handleConfirmSignup} className="space-y-5">
              {/* 1. Member Selector (Adult 14+ only) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Adult Family Member (Age 14+)
                </label>
                {adultFamilyMembers.length === 0 ? (
                  <p className="text-xs text-rose-600">
                    No adult family members (age 14+) found under your HOF ID.
                  </p>
                ) : (
                  <select
                    value={selectedIts}
                    onChange={(e) => setSelectedIts(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {adultFamilyMembers.map((m) => (
                      <option key={m.its_number} value={m.its_number}>
                        {m.first_name} {m.last_name} (ITS: {m.its_number})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* 1a. Family (HOF ID) Sign-Up Status for this Event */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Family (HOF ID: {ctx?.familyMembers[0]?.hof_id || "—"}) Sign-Up Status
                </div>
                <div className="space-y-1.5 text-xs">
                  {(ctx?.familyMembers || []).map((m) => {
                    const memberSignups = signups.filter(
                      (s) =>
                        s.event_id === selectedEvent.id &&
                        s.its_number === m.its_number
                    );
                    return (
                      <div
                        key={m.its_number}
                        className="flex flex-wrap items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded border border-slate-200"
                      >
                        <span className="font-medium text-slate-800">
                          {m.first_name} {m.last_name}{" "}
                          <span className="text-slate-400">(ITS: {m.its_number})</span>
                        </span>
                        {memberSignups.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {memberSignups.map((ms) => (
                              <span
                                key={ms.id}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  ms.signup_role === "host"
                                    ? "bg-amber-100 text-amber-800"
                                    : ms.signup_role === "co_host"
                                    ? "bg-teal-100 text-teal-800"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {ms.signup_role === "host"
                                  ? "Host"
                                  : ms.signup_role === "co_host"
                                  ? "Co-host"
                                  : "Attendee"}
                                {ms.slot?.event_date
                                  ? ` (${ms.slot.event_date} ${ms.slot.time_slot_label})`
                                  : ""}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {m.is_adult ||
                            (selectedEvent.event_type === "sherullah" &&
                              (m.is_sherullah_eligible || (m.age ?? 0) >= 7))
                              ? "Not signed up"
                              : selectedEvent.event_type === "sherullah"
                              ? "Under 7"
                              : "Under 14"}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Sherullah Phase 2 Tab Switcher (Profile & Attendance vs Jaali Seat Allocation) */}
              {selectedEvent.event_type === "sherullah" &&
                selectedEvent.sherullah_phase === "phase_2" && (
                  <div
                    role="tablist"
                    aria-label="Sherullah Phase 2 Sections"
                    className="inline-flex rounded-xl border border-slate-300 bg-slate-100 p-1 w-full sm:w-auto"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sherullahModalTab === "attendance"}
                      onClick={() => setSherullahModalTab("attendance")}
                      className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                        sherullahModalTab === "attendance"
                          ? "bg-white text-emerald-800 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Profile &amp; Attendance
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sherullahModalTab === "jaali"}
                      onClick={() => setSherullahModalTab("jaali")}
                      className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                        sherullahModalTab === "jaali"
                          ? "bg-white text-emerald-800 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Jaali Seat Allocation
                    </button>
                  </div>
                )}

              {/* Sherullah Phase 1 / Phase 2 vs Standard / Phase 3 */}
              {selectedEvent.event_type === "sherullah" &&
              ((selectedEvent.sherullah_phase || "phase_1") === "phase_1" ||
                (selectedEvent.sherullah_phase === "phase_2" &&
                  sherullahModalTab === "attendance")) ? (
                <div className="space-y-4">
                  {(() => {
                    const member = (ctx?.familyMembers || []).find(
                      (m) => m.its_number === selectedIts
                    );
                    const existingReg = sherullahRegs.find(
                      (r) => r.its_number === selectedIts
                    );
                    const canAnswerQuestions =
                      shChair !== null &&
                      shDaily !== null &&
                      (shDaily === true ||
                        (shWeekend !== null &&
                          shLayali !== null &&
                          shLQ !== null)) &&
                      (shEligible !== true || shJaaliReq !== null);
                    const canSubmitPhase1 =
                      canAnswerQuestions &&
                      (shDaily === true || shSlotIds.length > 0);
                    const allEventSlots = selectedEvent.slots || [];
                    const visibleDaySlots =
                      daysFilter === "selected"
                        ? allEventSlots.filter((s) => shSlotIds.includes(s.id))
                        : allEventSlots;
                    return phase1View === "days" ? (
                      <>
                        {/* Dedicated Screen 2: Review & Add Days */}
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-bold text-slate-900">
                                Review &amp; Add Days — {selectedEvent.title}
                              </div>
                              <p className="text-xs text-slate-600">
                                Your selections from Step 2 are pre-checked. Check any
                                additional days you plan to attend, then submit.
                              </p>
                            </div>
                            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                              <button
                                type="button"
                                onClick={() => setDaysFilter("all")}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                                  daysFilter === "all"
                                    ? "bg-emerald-600 text-white"
                                    : "text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                All Days ({allEventSlots.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setDaysFilter("selected")}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                                  daysFilter === "selected"
                                    ? "bg-emerald-600 text-white"
                                    : "text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                Selected ({shSlotIds.length})
                              </button>
                            </div>
                          </div>

                          {visibleDaySlots.length === 0 ? (
                            <p className="text-xs text-slate-600 py-4 text-center">
                              No days selected yet. Switch to &ldquo;All Days&rdquo; to
                              pick days.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                              {visibleDaySlots.map((slot: EventSlot) => {
                                const dual = formatDualDate(slot.event_date);
                                const checked = shSlotIds.includes(slot.id);
                                return (
                                  <label
                                    key={slot.id}
                                    className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                      checked
                                        ? "border-emerald-600 bg-emerald-50"
                                        : "border-slate-200 bg-white hover:border-slate-300"
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        setShSlotIds((prev) =>
                                          prev.includes(slot.id)
                                            ? prev.filter((id) => id !== slot.id)
                                            : [...prev, slot.id]
                                        )
                                      }
                                      className="mt-0.5"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1">
                                        <span>{slot.sub_event_name || "Day"}</span>
                                        {slot.is_lailat_ul_qadr && (
                                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                                            Lailat-ul Qadr
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-700">
                                        {dual.gregorian} &bull; {slot.time_slot_label}
                                      </div>
                                      <div className="text-[11px] text-slate-600">
                                        {dual.hijri}
                                      </div>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                          <button
                            type="button"
                            onClick={() => setPhase1View("questions")}
                            className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            &larr; Back
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setModalOpen(false)}
                              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Close
                            </button>
                            <button
                              type="button"
                              disabled={shBusy || !selectedIts || !canSubmitPhase1}
                              onClick={handleSherullahPhase1Submit}
                              className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50"
                            >
                              {shBusy
                                ? "Saving..."
                                : existingReg
                                ? "Update Registration"
                                : "Submit Registration"}
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Step 1: Member Profile (No Riba displayed) */}
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-800">
                              Step 1 — Member Profile
                            </span>
                            {existingReg && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                                Registered
                              </span>
                            )}
                          </div>
                          {member ? (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm text-slate-900">
                              <div>
                                <span className="text-xs font-medium text-slate-600 block">
                                  Name
                                </span>
                                <span className="font-semibold">
                                  {member.first_name} {member.last_name}
                                </span>
                              </div>
                              <div>
                                <span className="text-xs font-medium text-slate-600 block">
                                  ITS #
                                </span>
                                <span className="font-semibold">{member.its_number}</span>
                              </div>
                              <div>
                                <span className="text-xs font-medium text-slate-600 block">
                                  HOF ID
                                </span>
                                <span className="font-semibold">{member.hof_id}</span>
                              </div>
                            </div>
                          ) : null}
                          <div className="pt-2 border-t border-slate-200">
                            {renderYesNoSegmented(
                              "Chair Needed",
                              shChair,
                              (val) => setShChair(val),
                              member
                                ? `(Profile: ${member.chair ? "Yes" : "No"})`
                                : undefined
                            )}
                          </div>
                        </div>

                        {/* Step 2: Attendance */}
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <div className="text-xs font-bold text-slate-800">
                            Step 2 — Attendance
                          </div>
                          {renderYesNoSegmented("Daily Attendance", shDaily, (next) => {
                            setShDaily(next);
                            if (next) {
                              setShWeekend(false);
                              setShLayali(false);
                              setShLQ(false);
                              syncShSlotsForToggles({
                                daily: true,
                                weekendOnly: false,
                                layaliFadhela: false,
                                lailatUlQadr: false,
                              });
                            } else {
                              setShWeekend(null);
                              setShLayali(null);
                              setShLQ(null);
                              setShSlotIds([]);
                            }
                          })}
                          {shDaily === true && (
                            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                              All {(selectedEvent.slots || []).length} days of{" "}
                              <strong>{selectedEvent.title}</strong> will be auto-signed up.
                            </p>
                          )}
                          {shDaily === false && (
                            <div className="pl-3 border-l-2 border-emerald-200 space-y-1">
                              {renderYesNoSegmented(
                                "Weekend Only",
                                shWeekend,
                                (next) => {
                                  setShWeekend(next);
                                  syncShSlotsForToggles({
                                    daily: false,
                                    weekendOnly: next,
                                    layaliFadhela: Boolean(shLayali),
                                    lailatUlQadr: Boolean(shLQ),
                                  });
                                }
                              )}
                              {renderYesNoSegmented(
                                "Layali Fadhela",
                                shLayali,
                                (next) => {
                                  setShLayali(next);
                                  syncShSlotsForToggles({
                                    daily: false,
                                    weekendOnly: Boolean(shWeekend),
                                    layaliFadhela: next,
                                    lailatUlQadr: Boolean(shLQ),
                                  });
                                }
                              )}
                              {renderYesNoSegmented(
                                "Lailat-ul Qadr",
                                shLQ,
                                (next) => {
                                  setShLQ(next);
                                  syncShSlotsForToggles({
                                    daily: false,
                                    weekendOnly: Boolean(shWeekend),
                                    layaliFadhela: Boolean(shLayali),
                                    lailatUlQadr: next,
                                  });
                                  if (next === false) {
                                    setLqConfirmedNo(false);
                                    setLqPromptFromSubmit(false);
                                    setLqPromptStep("ask_missed");
                                  } else {
                                    setLqConfirmedNo(false);
                                  }
                                }
                              )}
                            </div>
                          )}
                        </div>

                        {/* Step 3: Jaali Sitting (only displayed if eligible per Jaali Rule Set) */}
                        {shEligible === true && (
                          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                            <div className="text-xs font-bold text-slate-800">
                              Step 3 — Jaali Sitting
                            </div>
                            {renderYesNoSegmented(
                              "Request Jaali Sitting",
                              shJaaliReq,
                              (val) => setShJaaliReq(val)
                            )}
                          </div>
                        )}

                        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                          <button
                            type="button"
                            onClick={() => setModalOpen(false)}
                            className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Close
                          </button>
                          {shDaily === false ? (
                            <button
                              type="button"
                              disabled={!selectedIts || !canAnswerQuestions}
                              onClick={() => setPhase1View("days")}
                              className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50"
                            >
                              Next: Review &amp; Add Days ({shSlotIds.length}) &rarr;
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={shBusy || !selectedIts || !canSubmitPhase1}
                              onClick={handleSherullahPhase1Submit}
                              className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50"
                            >
                              {shBusy
                                ? "Saving..."
                                : existingReg
                                ? "Update Registration"
                                : "Submit Registration"}
                            </button>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>
              ) : selectedEvent.event_type === "sherullah" &&
                selectedEvent.sherullah_phase === "phase_2" &&
                sherullahModalTab === "jaali" ? (
                <div className="space-y-4">
                  {(() => {
                    const reg = sherullahRegs.find((r) => r.its_number === selectedIts);
                    const quota = reg?.jaali_quota_days ?? 0;
                    const memberNonLqSignups = signups.filter(
                      (s) =>
                        s.event_id === selectedEvent.id &&
                        s.its_number === selectedIts &&
                        !s.slot?.is_lailat_ul_qadr &&
                        Boolean(s.seat_id)
                    );
                    const used = memberNonLqSignups.length;
                    const nonLqSlots = sherullahSlots
                      .filter((s) => !s.is_lailat_ul_qadr)
                      .sort(
                        (a, b) =>
                          (a.event_date || "").localeCompare(b.event_date || "") ||
                          (a.start_time || "").localeCompare(b.start_time || "")
                      );
                    const activeSlot =
                      nonLqSlots.find((s) => s.id === phase2SlotId) || nonLqSlots[0];
                    const activeSignup = activeSlot
                      ? memberNonLqSignups.find((s) => s.slot_id === activeSlot.id)
                      : undefined;
                    const memberWlForEvent = shWaitlist.filter(
                      (w) => w.its_number === selectedIts
                    );
                    const activeWl = activeSlot
                      ? memberWlForEvent.find(
                          (w) => w.slot_id === activeSlot.id && w.status === "pending"
                        )
                      : undefined;
                    const isAttendingActiveSlot =
                      Boolean(reg?.daily) ||
                      (activeSlot
                        ? signups.some(
                            (s) =>
                              s.event_id === selectedEvent.id &&
                              s.its_number === selectedIts &&
                              s.slot_id === activeSlot.id
                          )
                        : false);
                    const quotaPct =
                      quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;

                    return (
                      <>
                        {/* Top Quota & Own Waitlist Banner */}
                        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-bold text-emerald-950">
                                Phase 2 — Jaali Seat Self-Allocation
                              </div>
                              <div className="text-xs text-emerald-900">
                                Allocated: <strong>{used}</strong> /{" "}
                                <strong>{quota}</strong> day(s) &bull; Select a date
                                below to view your seat or pick an open Jaali seat.
                              </div>
                            </div>
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-white text-emerald-900 border border-emerald-300">
                              Remaining: {Math.max(0, quota - used)}
                            </span>
                          </div>
                          {quota > 0 && (
                            <div className="h-2 w-full rounded-full bg-emerald-200 overflow-hidden">
                              <div
                                className="h-full bg-emerald-700 transition-all"
                                style={{ width: `${quotaPct}%` }}
                              />
                            </div>
                          )}
                        </div>

                        {!reg || !reg.jaali_eligible || !reg.jaali_requested ? (
                          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                            Phase 2 Jaali allocation is not available for this member.
                          </div>
                        ) : (
                          <div className="flex flex-col lg:flex-row gap-4 items-start">
                            {/* Left Panel: Independently scrollable Non-LQ Dates (ascending by date) */}
                            <div className="w-full lg:w-72 shrink-0 max-h-[540px] overflow-y-auto border border-slate-200 rounded-xl p-2 bg-slate-50/70 space-y-2">
                              {nonLqSlots.map((slot) => {
                                const dual = formatDualDate(slot.event_date);
                                const su = memberNonLqSignups.find(
                                  (s) => s.slot_id === slot.id
                                );
                                const wl = memberWlForEvent.find(
                                  (w) => w.slot_id === slot.id && w.status === "pending"
                                );
                                const isActive = activeSlot?.id === slot.id;
                                return (
                                  <button
                                    key={slot.id}
                                    type="button"
                                    onClick={() => setPhase2SlotId(slot.id)}
                                    className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                                      isActive
                                        ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-600/20"
                                        : "border-slate-200 bg-white hover:border-slate-300"
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-slate-900 truncate">
                                        {slot.sub_event_name || "Sherullah"} &bull;{" "}
                                        {dual.gregorian}
                                      </div>
                                      <div className="text-[11px] text-slate-600">
                                        {dual.hijri} &bull; {slot.time_slot_label}
                                      </div>
                                    </div>
                                    {su ? (
                                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-700 text-white shrink-0">
                                        ★ Seat {su.seat?.seat_number || "Assigned"}
                                      </span>
                                    ) : wl ? (
                                      <span className="px-2 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                                        Waitlist #{wl.position || "—"}
                                      </span>
                                    ) : slot.available_jaali_seats > 0 ? (
                                      <span className="px-2 py-1 rounded-full text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 shrink-0">
                                        {slot.available_jaali_seats} left
                                      </span>
                                    ) : (
                                      <span className="px-2 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                                        Full
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Right Panel: Fixed Seat Map Window */}
                            <div className="flex-1 min-w-0 w-full space-y-3">
                              {activeSlot && (
                                <>
                                  {activeSignup ? (
                                    <div className="p-3.5 rounded-xl bg-emerald-700 text-white flex flex-wrap items-center justify-between gap-2">
                                      <div>
                                        <div className="text-xs font-bold uppercase tracking-wide text-amber-200">
                                          Your Selected Seat
                                        </div>
                                        <div className="text-sm font-extrabold">
                                          ★ Seat {activeSignup.seat?.seat_number || "Assigned"}{" "}
                                          &mdash;{" "}
                                          {activeSlot.sub_event_name || activeSlot.event_date}
                                        </div>
                                      </div>
                                      {activeSlot.is_locked ? (
                                        <span className="px-2.5 py-1 rounded-lg bg-white/15 text-xs font-medium">
                                          Locked within {shSettings.editLockoutHours}h of event
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={shBusy}
                                          onClick={() =>
                                            handleSherullahReleaseJaali(activeSlot.id)
                                          }
                                          className="px-3 py-1.5 rounded-lg bg-white text-rose-700 hover:bg-rose-50 text-xs font-bold"
                                        >
                                          Release Seat
                                        </button>
                                      )}
                                    </div>
                                  ) : activeWl ? (
                                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 font-semibold">
                                      You are on the Jaali Waitlist for this date (Position #
                                      {activeWl.position || "—"}). You will be emailed if a
                                      seat opens.
                                    </div>
                                  ) : activeSlot.is_locked ? (
                                    <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-300 text-xs text-slate-700 font-medium">
                                      Seat selection is locked within{" "}
                                      {shSettings.editLockoutHours} hours of this event.
                                    </div>
                                  ) : activeSlot.available_jaali_seats <= 0 ||
                                    used >= quota ? (
                                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-xs font-semibold text-rose-800">
                                        {activeSlot.available_jaali_seats <= 0
                                          ? "No Seats available for this date"
                                          : `Quota full (${used}/${quota}). Release an earlier date or join waitlist.`}
                                      </span>
                                      {isAttendingActiveSlot && (
                                        <button
                                          type="button"
                                          disabled={shBusy}
                                          onClick={() =>
                                            handleSherullahRegisterWaitlist(activeSlot.id)
                                          }
                                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                                        >
                                          Register for Today&apos;s Jaali Waitlist
                                        </button>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-xs font-semibold text-slate-800">
                                        {phase2SelectedSeat
                                          ? `Selected: Seat ${phase2SelectedSeat.seat_number}`
                                          : "Click an available Jaali seat on the map below"}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={shBusy || !phase2SelectedSeat}
                                        onClick={() =>
                                          phase2SelectedSeat &&
                                          handleSherullahAllocateJaali(
                                            activeSlot.id,
                                            phase2SelectedSeat.id
                                          )
                                        }
                                        className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-45"
                                      >
                                        {shBusy
                                          ? "Confirming..."
                                          : phase2SelectedSeat
                                          ? `Confirm Seat ${phase2SelectedSeat.seat_number}`
                                          : "Select a Seat"}
                                      </button>
                                    </div>
                                  )}

                                  <SeatPicker
                                    zones={phase2Zones}
                                    selectedSeatId={phase2SelectedSeat?.id || null}
                                    mySeatId={activeSignup?.seat_id || null}
                                    onSelectSeat={(seat) => {
                                      if (
                                        activeSignup ||
                                        activeSlot.is_locked ||
                                        activeSlot.available_jaali_seats <= 0 ||
                                        used >= quota
                                      ) {
                                        return;
                                      }
                                      setPhase2SelectedSeat(seat);
                                    }}
                                  />
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-slate-200">
                          <button
                            type="button"
                            onClick={() => setModalOpen(false)}
                            className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Close
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              ) : (
                <>
              {/* 1b. Signing up as Host or Attendee */}
              {(() => {
                const pickedSlots = (selectedEvent.slots || []).filter((s) =>
                  selectedSlotIds.includes(s.id)
                );
                const attendeeAllowed =
                  pickedSlots.length > 0
                    ? pickedSlots.every((s) => s.attendee_signup_needed !== false)
                    : (selectedEvent.slots || []).some(
                        (s) => s.attendee_signup_needed !== false
                      );
                return (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Signing up as
                      {!attendeeAllowed && (
                        <span className="ml-2 text-[11px] font-normal text-amber-700">
                          (Host sign-up only for selected Day/Slot)
                        </span>
                      )}
                    </label>
                    <div className="flex gap-4 text-xs">
                      <label
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${
                          attendeeAllowed
                            ? "cursor-pointer border-slate-200 bg-slate-50"
                            : "cursor-not-allowed border-slate-200 bg-slate-100 opacity-50"
                        }`}
                      >
                        <input
                          type="radio"
                          name="signupRole"
                          disabled={!attendeeAllowed}
                          checked={signupRole === "attendee"}
                          onChange={() => setSignupRole("attendee")}
                        />
                        <span className="font-semibold text-slate-800">Attendee</span>
                      </label>
                      {selectedEvent.event_type !== "sherullah" && (
                        <label className="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border border-slate-200 bg-slate-50">
                          <input
                            type="radio"
                            name="signupRole"
                            checked={signupRole === "host"}
                            onChange={() => setSignupRole("host")}
                          />
                          <span className="font-semibold text-slate-800">Host</span>
                        </label>
                      )}
                      {selectedEvent.event_type !== "sherullah" &&
                        (selectedEvent.max_co_hosts ?? 0) > 0 && (
                        <label className="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border border-slate-200 bg-slate-50">
                          <input
                            type="radio"
                            name="signupRole"
                            checked={signupRole === "co_host"}
                            onChange={() => setSignupRole("co_host")}
                          />
                          <span className="font-semibold text-slate-800">Co-host</span>
                        </label>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* 2. Day & Time Slot Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Day &amp; Time Slot{" "}
                  {selectedEvent.allow_multi_day ? "(Multi-day enabled)" : "(Single slot)"}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(selectedEvent.slots || []).map((slot: EventSlot) => {
                    const dual = formatDualDate(slot.event_date);
                    const checked = selectedSlotIds.includes(slot.id);
                    const hostSignup = signups.find(
                      (s) => s.slot_id === slot.id && s.signup_role === "host"
                    );
                    const coHostCount = signups.filter(
                      (s) => s.slot_id === slot.id && s.signup_role === "co_host"
                    ).length;
                    const maxCoHosts = Math.max(
                      0,
                      Number(selectedEvent.max_co_hosts) || 0
                    );
                    const coHostsRemaining = Math.max(0, maxCoHosts - coHostCount);
                    const slotHostFull =
                      Boolean(hostSignup) && coHostsRemaining === 0;
                    const disabledForRole =
                      signupRole !== "attendee" && slotHostFull;

                    return (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={disabledForRole}
                        onClick={() => toggleSlot(slot.id)}
                        className={`text-left p-3 rounded-lg border text-xs transition-all ${
                          disabledForRole
                            ? "border-slate-200 bg-slate-100 opacity-50 cursor-not-allowed"
                            : checked
                            ? "border-emerald-600 bg-emerald-50 text-emerald-950 font-semibold"
                            : "border-slate-200 hover:border-emerald-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            {slot.sub_event_name ? `${slot.sub_event_name} — ` : ""}
                            {slot.time_slot_label}
                          </span>
                          <div className="flex items-center gap-1">
                            {hostSignup && coHostsRemaining > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px] font-semibold">
                                Co-host ({coHostsRemaining} left)
                              </span>
                            )}
                            {slotHostFull && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold">
                                Host Full
                              </span>
                            )}
                            {slot.attendee_signup_needed === false && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                Host Only
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-600 font-normal mt-0.5">
                          {dual.gregorian} &bull; {dual.hijri}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Location Option (if allow_other_location) */}
              {selectedEvent.allow_other_location && (
                <div className="space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <label className="block text-xs font-semibold text-slate-700">
                    Hosting / Attendance Location
                  </label>
                  {signupRole === "co_host" ? (
                    <p className="text-xs text-teal-800 font-medium">
                      Locked to Host&apos;s location:{" "}
                      {signups.find(
                        (s) =>
                          selectedSlotIds.includes(s.slot_id) &&
                          s.signup_role === "host"
                      )?.custom_location ||
                        selectedEvent.default_location ||
                        "Masjid"}
                    </p>
                  ) : (
                    <>
                  <div className="flex gap-4 text-xs">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        checked={locationMode === "fixed"}
                        onChange={() => setLocationMode("fixed")}
                      />
                      <span>
                        Fixed ({selectedEvent.default_location || "Masjid"})
                      </span>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        checked={locationMode === "other"}
                        onChange={() => setLocationMode("other")}
                      />
                      <span>Other Location</span>
                    </label>
                  </div>
                  {locationMode === "other" && (
                    <AddressAutocomplete
                      value={customLocation}
                      onChange={setCustomLocation}
                      placeholder="Enter hosting address (Radar.com)..."
                    />
                  )}
                    </>
                  )}
                </div>
              )}

              {/* 4. Movie-Theater Seat Picker (when Seat Master enabled on slot or Sherullah) */}
              {(selectedEvent.event_type === "sherullah" ||
                (selectedEvent.slots || []).some(
                  (s) =>
                    selectedSlotIds.includes(s.id) && Boolean(s.seat_master_enabled)
                )) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Select Your Seat (Filtered by Member Profile)
                    </label>
                    {selectedSeat && (
                      <span className="text-xs font-bold text-emerald-700">
                        Selected: Seat {selectedSeat.seat_number}
                      </span>
                    )}
                  </div>
                  <SeatPicker
                    zones={zones}
                    selectedSeatId={selectedSeat?.id || null}
                    onSelectSeat={setSelectedSeat}
                  />
                </div>
              )}

              {selectedEvent.requires_raza && (
                <div className="p-3 rounded-lg bg-purple-50 border border-purple-200 text-xs text-purple-900 flex items-center gap-2">
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span>
                    This event requires <strong>Raza</strong>. Submitting will
                    automatically fill and submit the JotForm permission request.
                  </span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !selectedIts ||
                    selectedSlotIds.length === 0 ||
                    (selectedEvent.event_type === "sherullah" && !selectedSeat)
                  }
                  className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {submitting ? "Submitting..." : "Confirm Sign-Up"}
                </button>
              </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}
      {/* Co-host Confirmation Pop-up */}
      {coHostPrompt && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-slate-900 text-base">
              Co-host Confirmation
            </h3>
            <p className="text-sm text-slate-700">
              You are the co-host. Date, time and location will be based on the
              Host preference, ok to continue?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const wasConflict = coHostPrompt.mode === "conflict_submit";
                  setCoHostPrompt(null);
                  if (wasConflict) {
                    loadAll();
                  }
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                No
              </button>
              <button
                type="button"
                onClick={async () => {
                  const prompt = coHostPrompt;
                  setCoHostPrompt(null);
                  setSignupRole("co_host");
                  if (prompt.hostLocation) {
                    setLocationMode("other");
                    setCustomLocation(prompt.hostLocation);
                  } else {
                    setLocationMode("fixed");
                    setCustomLocation("");
                  }
                  if (prompt.mode === "select_slot") {
                    if (selectedEvent?.allow_multi_day) {
                      setSelectedSlotIds((prev) =>
                        prev.includes(prompt.slotId)
                          ? prev
                          : [...prev, prompt.slotId]
                      );
                    } else {
                      setSelectedSlotIds([prompt.slotId]);
                    }
                  } else {
                    await submitSignup("co_host");
                  }
                }}
                className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lailat-ul Qadr Prompt Pop-up */}
      {lqPromptStep && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            {lqPromptStep === "ask_missed" ? (
              <>
                <h3 className="font-bold text-slate-900 text-base">
                  Lailat-ul Qadr Confirmation
                </h3>
                <p className="text-sm text-slate-700">
                  Did you miss responding for Lailat-ul Qadr?
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setLqPromptStep("hope_attend")}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    N (No)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShLQ(true);
                      syncShSlotsForToggles({
                        daily: false,
                        weekendOnly: Boolean(shWeekend),
                        layaliFadhela: Boolean(shLayali),
                        lailatUlQadr: true,
                      });
                      setLqPromptStep(null);
                    }}
                    className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
                  >
                    Y (Yes)
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="font-bold text-slate-900 text-base">
                  Lailat-ul Qadr
                </h3>
                <p className="text-sm text-slate-700">
                  We sincerely hope that you will make every effort to attend
                  Lailat-ul Qadr.
                </p>
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setLqConfirmedNo(true);
                      setLqPromptStep(null);
                      if (lqPromptFromSubmit) {
                        await submitSherullahPhase1(false);
                      }
                    }}
                    className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
                  >
                    Continue
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </PortalShell>
  );
}
