"use client";

import { useEffect, useState } from "react";
import { ColumnDef } from "@tanstack/react-table";
import { CalendarPlus, Edit, Eye, Plus, Save, Trash2, X } from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { DataTable } from "@/components/DataTable";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import { AddressAutocomplete } from "@/components/AddressAutocomplete";
import { DatePicker } from "@/components/DatePicker";
import { formatDualDate } from "@/lib/hijri";
import { computeSunsetTime24 } from "@/lib/namaz";
import type {
  EmailTemplate,
  EmailTriggerType,
  EventRecord,
  EventType,
  RuleSet,
  SeatMasterCollection,
  SeatMasterVersion,
  SeatingRule,
  SherullahPhase,
  UserRole,
} from "@/types/database";

interface SlotDraft {
  sub_event_name: string;
  event_date: string;
  time_slot_label: string;
  attendee_signup_needed: boolean;
  seat_master_enabled: boolean;
  seat_master_version_id: string;
  seat_master_collection_id: string;
  is_lailat_ul_qadr: boolean;
  assigned_rule_ids: string[];
  assigned_rule_set_ids: string[];
}

/**
 * Converts a YYYY-MM-DDTHH:mm string entered in America/Los_Angeles (PST/PDT)
 * to a UTC ISO string.
 */
function pstLocalToUtcIso(localStr: string): string | null {
  if (!localStr) return null;
  const [datePart, timePart] = localStr.split("T");
  if (!datePart || !timePart) return null;
  // Determine offset for America/Los_Angeles at that date
  const approx = new Date(`${datePart}T${timePart}:00Z`);
  const laStr = approx.toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
  const utcStr = approx.toLocaleString("en-US", { timeZone: "UTC" });
  const offsetMs = new Date(utcStr).getTime() - new Date(laStr).getTime();
  return new Date(approx.getTime() + offsetMs).toISOString();
}

function formatUtcToPst(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return (
    d.toLocaleString("en-US", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }) + " PST"
  );
}

function formatTime24To12(time24: string): string {
  if (!time24 || !time24.includes(":")) return time24 || "6:00 PM";
  const [hStr, mStr] = time24.split(":");
  const h = Number(hStr);
  if (Number.isNaN(h)) return time24;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr.padStart(2, "0")} ${ampm}`;
}

function utcIsoToPstLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  const hr = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hr}:${get("minute")}`;
}

function formatEventType(t: string): string {
  switch (t) {
    case "sherullah":
      return "Sherullah";
    case "jaman_serving":
      return "Jaman Serving";
    case "masjid_cleaning":
      return "Masjid Cleaning";
    default:
      return "Standard";
  }
}

export default function AdminEventsPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const isSuperAdmin = role === "super_admin";
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState<EventType>("standard");
  const [defaultLocation, setDefaultLocation] = useState("");
  const [locationCoords, setLocationCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [allowMultiDay, setAllowMultiDay] = useState(false);
  const [allowOtherLocation, setAllowOtherLocation] = useState(false);
  const [isSlotExclusive, setIsSlotExclusive] = useState(false);
  const [requiresRaza, setRequiresRaza] = useState(false);
  const [jotformId, setJotformId] = useState("");
  const [isActive, setIsActive] = useState(false);
  const [registrationStartPst, setRegistrationStartPst] = useState("");
  const [registrationEndPst, setRegistrationEndPst] = useState("");
  const [phase2StartPst, setPhase2StartPst] = useState("");
  const [phase3StartPst, setPhase3StartPst] = useState("");
  const [sherullahPhase, setSherullahPhase] = useState<SherullahPhase>("phase_1");
  const [maxCoHosts, setMaxCoHosts] = useState(0);
  const [slots, setSlots] = useState<SlotDraft[]>([
    {
      sub_event_name: "",
      event_date: "",
      time_slot_label: "18:00",
      attendee_signup_needed: true,
      seat_master_enabled: false,
      seat_master_version_id: "",
      seat_master_collection_id: "",
      is_lailat_ul_qadr: false,
      assigned_rule_ids: [],
      assigned_rule_set_ids: [],
    },
  ]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );
  const [viewingEvent, setViewingEvent] = useState<EventRecord | null>(null);
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplate[]>([]);
  const [seatVersions, setSeatVersions] = useState<SeatMasterVersion[]>([]);
  const [seatCollections, setSeatCollections] = useState<SeatMasterCollection[]>([]);
  const [seatingRules, setSeatingRules] = useState<SeatingRule[]>([]);
  const [ruleSets, setRuleSets] = useState<RuleSet[]>([]);
  const [templateOverrides, setTemplateOverrides] = useState<
    Partial<Record<EmailTriggerType, string>>
  >({});
  const [editingEvent, setEditingEvent] = useState<
    (EventRecord & {
      regStartPst: string;
      regEndPst: string;
      phase2Pst: string;
      phase3Pst: string;
      editSlots: Array<SlotDraft & { id?: string }>;
      template_overrides?: Partial<Record<EmailTriggerType, string>>;
    }) | null
  >(null);
  const [sherullahBusy, setSherullahBusy] = useState<string | null>(null);
  const [sherullahActionMsg, setSherullahActionMsg] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const generateSherullahSlots = async (firstDateStr: string) => {
    const [y, m, d] = firstDateStr.split("-").map(Number);
    if (!y || !m || !d) return;

    let coords = locationCoords;
    if (!coords && defaultLocation.trim().length >= 3) {
      try {
        const res = await fetch(
          `/api/address-autocomplete?q=${encodeURIComponent(defaultLocation.trim())}`
        );
        const data = await res.json();
        const first = Array.isArray(data.suggestions) ? data.suggestions[0] : null;
        if (first && typeof first.latitude === "number" && typeof first.longitude === "number") {
          coords = { latitude: first.latitude, longitude: first.longitude };
          setLocationCoords(coords);
        }
      } catch {
        // fallback below
      }
    }
    const resolvedCoords = coords || { latitude: 37.5485, longitude: -121.9886 };

    const activeVersions = seatVersions.filter((v) => v.is_active);
    const activeCollections = seatCollections.filter((c) => c.is_active);
    const defaultCollectionId =
      slots[0]?.seat_master_collection_id ||
      (!slots[0]?.seat_master_version_id && activeCollections.length === 1
        ? activeCollections[0].id
        : "");
    const defaultVersionId = defaultCollectionId
      ? ""
      : slots[0]?.seat_master_version_id ||
        (activeVersions.length === 1 ? activeVersions[0].id : "");
    const jaaliRuleSet = ruleSets.find(
      (rs) => rs.is_active && rs.rule_set_name.toLowerCase().includes("jaali")
    );

    const generated: SlotDraft[] = [];
    for (let offset = 0; offset <= 31; offset++) {
      const dt = new Date(y, m - 1, d + offset);
      const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(dt.getDate()).padStart(2, "0")}`;

      let subName = `Sherullah ${offset}`;
      if (offset === 0) subName = "Pehli Raat";
      else if (offset === 30) subName = "Eid ni Raat";
      else if (offset === 31) subName = "Eid-ul Fitr";

      const isLQ = offset === 22;
      generated.push({
        sub_event_name: subName,
        event_date: dateStr,
        time_slot_label: computeSunsetTime24(
          dateStr,
          resolvedCoords.latitude,
          resolvedCoords.longitude
        ),
        attendee_signup_needed: true,
        seat_master_enabled: true,
        seat_master_version_id: defaultVersionId,
        seat_master_collection_id: defaultCollectionId,
        is_lailat_ul_qadr: isLQ,
        assigned_rule_ids: [],
        assigned_rule_set_ids: !isLQ && jaaliRuleSet ? [jaaliRuleSet.id] : [],
      });
    }
    setSlots(generated);
  };

  const handleSherullahAction = async (
    eventId: string,
    action: "calculate_quotas" | "send_phase1_reminder" | "reset_jaali_quotas"
  ) => {
    if (action === "reset_jaali_quotas") {
      const ok = await requestConfirm({
        title: "Reset Jaali Quotas?",
        message:
          "Reset Jaali seat allocation quota to 0 for ALL members, release all Phase 2 Jaali seats, clear the waitlist, and return this event to Phase 1? You can recalculate quotas again later.",
        confirmLabel: "Reset Jaali Quotas",
        variant: "danger",
      });
      if (!ok) return;
    }
    setSherullahBusy(action);
    setSherullahActionMsg(null);
    try {
      const res = await fetch("/api/sherullah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "calculate_quotas"
            ? { action, event_id: eventId, notify_members: true }
            : { action, event_id: eventId }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setSherullahActionMsg({
          type: "error",
          text: data.error || "Action failed.",
        });
      } else if (action === "calculate_quotas") {
        setSherullahActionMsg({
          type: "success",
          text: `Quotas calculated for ${data.updatedCount ?? 0} members; ${data.notifiedCount ?? 0} Phase 2 notification(s) sent.`,
        });
        if (editingEvent && editingEvent.id === eventId) {
          setEditingEvent({
            ...editingEvent,
            quotas_calculated_at: data.quotasCalculatedAt || new Date().toISOString(),
          });
        }
        loadEvents();
      } else if (action === "reset_jaali_quotas") {
        setSherullahActionMsg({
          type: "success",
          text: "All member Jaali quotas, Phase 2 seats, and waitlists have been reset. Event returned to Phase 1.",
        });
        if (editingEvent && editingEvent.id === eventId) {
          setEditingEvent({
            ...editingEvent,
            sherullah_phase: "phase_1",
            quotas_calculated_at: null,
          });
        }
        loadEvents();
      } else {
        setSherullahActionMsg({
          type: "success",
          text: `3-Day reminder sent via BCC to ${data.remindedCount ?? 0} unregistered member(s).`,
        });
        loadEvents();
      }
    } catch {
      setSherullahActionMsg({ type: "error", text: "Network error." });
    } finally {
      setSherullahBusy(null);
    }
  };

  const loadEvents = () => {
    fetch("/api/events?all=true")
      .then((r) => r.json())
      .then((d) => setEvents(d.events || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadEvents();
    fetch("/api/super-admin/email-templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d) => setEmailTemplates(d.templates || []))
      .catch(() => {});
    fetch("/api/seat-master/versions")
      .then((r) => (r.ok ? r.json() : { versions: [] }))
      .then((d) => setSeatVersions(d.versions || []))
      .catch(() => {});
    fetch("/api/seat-master/collections")
      .then((r) => (r.ok ? r.json() : { collections: [] }))
      .then((d) => setSeatCollections(d.collections || []))
      .catch(() => {});
    fetch("/api/super-admin/rules")
      .then((r) => (r.ok ? r.json() : { rules: [] }))
      .then((d) => setSeatingRules(d.rules || []))
      .catch(() => {});
    fetch("/api/super-admin/rule-sets")
      .then((r) => (r.ok ? r.json() : { ruleSets: [] }))
      .then((d) => setRuleSets(d.ruleSets || []))
      .catch(() => {});
  }, []);

  const handleAddSlotRow = () => {
    setSlots((prev) => {
      const last = prev[prev.length - 1];
      let nextDate = "";
      if (last?.event_date) {
        const [y, m, d] = last.event_date.split("-").map(Number);
        if (y && m && d) {
          const next = new Date(y, m - 1, d + 1);
          nextDate = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(
            2,
            "0"
          )}-${String(next.getDate()).padStart(2, "0")}`;
        }
      }
      return [
        ...prev,
        {
          sub_event_name: "",
          event_date: nextDate,
          time_slot_label: last?.time_slot_label || "18:00",
          attendee_signup_needed: last?.attendee_signup_needed ?? true,
          seat_master_enabled: last?.seat_master_enabled ?? false,
          seat_master_version_id: last?.seat_master_version_id || "",
          seat_master_collection_id: last?.seat_master_collection_id || "",
          is_lailat_ul_qadr: false,
          assigned_rule_ids: last?.assigned_rule_ids || [],
          assigned_rule_set_ids: last?.assigned_rule_set_ids || [],
        },
      ];
    });
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          event_type: eventType,
          default_location: defaultLocation,
          allow_multi_day: allowMultiDay,
          allow_other_location: allowOtherLocation,
          is_slot_exclusive: isSlotExclusive,
          requires_raza: requiresRaza,
          jotform_id: jotformId || null,
          is_active: isActive,
          registration_start_at: pstLocalToUtcIso(registrationStartPst),
          registration_end_at: pstLocalToUtcIso(registrationEndPst),
          phase2_start_at: pstLocalToUtcIso(phase2StartPst),
          phase3_start_at: pstLocalToUtcIso(phase3StartPst),
          sherullah_phase: sherullahPhase,
          max_co_hosts: Math.max(0, Number(maxCoHosts) || 0),
          template_overrides: templateOverrides,
          slots: slots
            .filter((s) => s.event_date)
            .map((s) => ({
              sub_event_name: s.sub_event_name,
              event_date: s.event_date,
              start_time: s.time_slot_label || null,
              time_slot_label: formatTime24To12(s.time_slot_label),
              attendee_signup_needed: s.attendee_signup_needed,
              seat_master_enabled:
                s.attendee_signup_needed && s.seat_master_enabled,
              seat_master_version_id:
                s.attendee_signup_needed && s.seat_master_enabled
                  ? s.seat_master_version_id || null
                  : null,
              seat_master_collection_id:
                s.attendee_signup_needed && s.seat_master_enabled
                  ? s.seat_master_collection_id || null
                  : null,
              is_lailat_ul_qadr: Boolean(s.is_lailat_ul_qadr),
              assigned_rule_ids: s.assigned_rule_ids || [],
              assigned_rule_set_ids: s.assigned_rule_set_ids || [],
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create event");
      }
      setTitle("");
      setDescription("");
      setIsActive(false);
      setRegistrationStartPst("");
      setRegistrationEndPst("");
      setPhase2StartPst("");
      setPhase3StartPst("");
      setSherullahPhase("phase_1");
      setMaxCoHosts(0);
      setTemplateOverrides({});
      setSlots([
        {
          sub_event_name: "",
          event_date: "",
          time_slot_label: "18:00",
          attendee_signup_needed: true,
          seat_master_enabled: false,
          seat_master_version_id: "",
          seat_master_collection_id: "",
          is_lailat_ul_qadr: false,
          assigned_rule_ids: [],
          assigned_rule_set_ids: [],
        },
      ]);
      setFeedback({ type: "success", text: "Event created successfully." });
      loadEvents();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to create event",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (ev: EventRecord) => {
    await fetch("/api/events", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ev.id, is_active: !ev.is_active }),
    });
    loadEvents();
  };

  const handleDelete = async (id: string, title: string) => {
    const ok = await requestConfirm({
      title: "Delete Event?",
      message: `Are you sure you want to delete event "${title}"?`,
      confirmLabel: "Delete Event",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/events?id=${id}`, { method: "DELETE" });
    showToast(`Event "${title}" deleted.`, "success");
    loadEvents();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;
    const res = await fetch("/api/events", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editingEvent.id,
        title: editingEvent.title,
        description: editingEvent.description,
        event_type: editingEvent.event_type,
        default_location: editingEvent.default_location,
        allow_multi_day: editingEvent.allow_multi_day,
        allow_other_location: editingEvent.allow_other_location,
        is_slot_exclusive: editingEvent.is_slot_exclusive,
        requires_raza: editingEvent.requires_raza,
        jotform_id: editingEvent.jotform_id || null,
        is_active: editingEvent.is_active,
        registration_start_at: pstLocalToUtcIso(editingEvent.regStartPst),
        registration_end_at: pstLocalToUtcIso(editingEvent.regEndPst),
        phase2_start_at: pstLocalToUtcIso(editingEvent.phase2Pst),
        phase3_start_at: pstLocalToUtcIso(editingEvent.phase3Pst),
        sherullah_phase: editingEvent.sherullah_phase || "phase_1",
        max_co_hosts: Math.max(0, Number(editingEvent.max_co_hosts) || 0),
        template_overrides: editingEvent.template_overrides || {},
        slots: editingEvent.editSlots
          .filter((s) => s.event_date)
          .map((s) => ({
            id: s.id,
            sub_event_name: s.sub_event_name,
            event_date: s.event_date,
            start_time: s.time_slot_label || null,
            time_slot_label: formatTime24To12(s.time_slot_label),
            attendee_signup_needed: s.attendee_signup_needed,
            seat_master_enabled:
              s.attendee_signup_needed && s.seat_master_enabled,
            seat_master_version_id:
              s.attendee_signup_needed && s.seat_master_enabled
                ? s.seat_master_version_id || null
                : null,
            seat_master_collection_id:
              s.attendee_signup_needed && s.seat_master_enabled
                ? s.seat_master_collection_id || null
                : null,
            is_lailat_ul_qadr: Boolean(s.is_lailat_ul_qadr),
            assigned_rule_ids: s.assigned_rule_ids || [],
            assigned_rule_set_ids: s.assigned_rule_set_ids || [],
          })),
      }),
    });
    if (res.ok) {
      setEditingEvent(null);
      loadEvents();
    }
  };

  const columns: ColumnDef<EventRecord>[] = [
    { header: "Title", accessorKey: "title" },
    {
      header: "Type",
      id: "event_type",
      accessorFn: (r) => formatEventType(r.event_type),
    },
    {
      header: "Slots",
      accessorFn: (row) => `${row.slots?.length || 0} slot(s)`,
    },
    { header: "Location", accessorKey: "default_location" },
    {
      header: "Multi-Day",
      accessorFn: (row) => (row.allow_multi_day ? "Yes" : "No"),
    },
    {
      header: "Co-hosts",
      accessorFn: (row) => String(row.max_co_hosts ?? 0),
    },
    {
      header: "Raza",
      accessorFn: (row) => (row.requires_raza ? `Yes (${row.jotform_id || "—"})` : "No"),
    },
    {
      header: "Registration Start (PST)",
      accessorFn: (row) => formatUtcToPst(row.registration_start_at),
    },
    {
      header: "Registration Status",
      accessorFn: (row) =>
        row.is_active ? "Active" : "Inactive for Registration",
      cell: ({ row }) =>
        row.original.is_active ? (
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
            Active
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold">
            Inactive for Registration
          </span>
        ),
    },
    {
      id: "is_active",
      header: "Event Active",
      accessorFn: (row) => (row.is_active ? "Y" : "N"),
      cell: ({ row }) => {
        const active = row.original.is_active;
        const canManage = isSuperAdmin;
        return (
          <button
            type="button"
            role="switch"
            aria-checked={active}
            disabled={!canManage}
            onClick={() => canManage && handleToggleActive(row.original)}
            title={
              canManage
                ? "Toggle Event Active"
                : "Only Super Admin can toggle Event Active"
            }
            className={`inline-flex items-center gap-1.5 ${
              canManage ? "cursor-pointer" : "cursor-not-allowed opacity-50"
            }`}
          >
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                active ? "bg-emerald-600" : "bg-slate-300"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  active ? "translate-x-4" : "translate-x-0.5"
                }`}
              />
            </span>
            <span className="text-xs font-semibold text-slate-700">
              {active ? "Y" : "N"}
            </span>
          </button>
        );
      },
    },
    {
      id: "actions",
      header: "Actions",
      enableColumnFilter: false,
      enableSorting: false,
      cell: ({ row }) => {
        const isSherullah = row.original.event_type === "sherullah";
        const canDisplay = isSuperAdmin || isSherullah;
        const canEditOrDelete = isSuperAdmin;
        return (
          <div className="flex items-center gap-1">
            {canDisplay ? (
              <button
                type="button"
                onClick={() => setViewingEvent(row.original)}
                title="Display Event"
                className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
              >
                <Eye className="w-4 h-4" />
              </button>
            ) : (
              <span className="text-[11px] text-slate-400 italic px-1">
                Super Admin only
              </span>
            )}
            {canEditOrDelete && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setEditingEvent({
                      ...row.original,
                      regStartPst: utcIsoToPstLocal(
                        row.original.registration_start_at
                      ),
                      regEndPst: utcIsoToPstLocal(
                        row.original.registration_end_at || null
                      ),
                      phase2Pst: utcIsoToPstLocal(
                        row.original.phase2_start_at || null
                      ),
                      phase3Pst: utcIsoToPstLocal(
                        row.original.phase3_start_at || null
                      ),
                      editSlots: (row.original.slots || []).map((s) => ({
                        id: s.id,
                        sub_event_name: s.sub_event_name || "",
                        event_date: s.event_date,
                        time_slot_label: s.start_time
                          ? s.start_time.slice(0, 5)
                          : "18:00",
                        attendee_signup_needed:
                          s.attendee_signup_needed !== false,
                        seat_master_enabled: Boolean(s.seat_master_enabled),
                        seat_master_version_id: s.seat_master_version_id || "",
                        seat_master_collection_id: s.seat_master_collection_id || "",
                        is_lailat_ul_qadr: Boolean(s.is_lailat_ul_qadr),
                        assigned_rule_ids: s.assigned_rule_ids || [],
                        assigned_rule_set_ids: s.assigned_rule_set_ids || [],
                      })),
                    })
                  }
                  title="Change Event"
                  className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
                >
                  <Edit className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(row.original.id, row.original.title)}
                  title="Delete Event"
                  className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <PortalShell
      onContextLoaded={(ctx) => {
        setRole(ctx.role);
        if (ctx.role !== "super_admin") {
          setEventType("sherullah");
        }
      }}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin: Event Master</h1>
          <p className="text-sm text-slate-600">
            Configure standard &amp; Sherullah events, Gregorian/Hijri slots, locations,
            and JotForm Raza rules.
          </p>
        </div>

        {isSuperAdmin && (
          <form
            onSubmit={handleCreateEvent}
            className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
          >
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <CalendarPlus className="w-5 h-5 text-emerald-700" />
            Create New Event
          </h2>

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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Event Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Sherullah 1448H"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Event Type
              </label>
              <select
                value={isSuperAdmin ? eventType : eventType === "standard" ? "sherullah" : eventType}
                onChange={(e) => {
                  const val = e.target.value as EventType;
                  setEventType(val);
                  if (val === "sherullah") {
                    setMaxCoHosts(0);
                    setAllowOtherLocation(false);
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {isSuperAdmin && (
                  <option value="standard">Standard Event</option>
                )}
                <option value="sherullah">
                  Sherullah (Multi Sub-Event + Seat Master)
                </option>
                <option value="jaman_serving">Jaman Serving</option>
                <option value="masjid_cleaning">Masjid Cleaning</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fixed / Default Location
              </label>
              <AddressAutocomplete
                value={defaultLocation}
                onChange={(val) => {
                  setDefaultLocation(val);
                  setLocationCoords(null);
                }}
                onSelect={(item) =>
                  setLocationCoords({
                    latitude: item.latitude,
                    longitude: item.longitude,
                  })
                }
                placeholder="Masjid or address..."
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={allowMultiDay}
                onChange={(e) => setAllowMultiDay(e.target.checked)}
              />
              <span>Allow Multi-Day Sign-Up</span>
            </label>
            {eventType !== "sherullah" && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={allowOtherLocation}
                  onChange={(e) => setAllowOtherLocation(e.target.checked)}
                />
                <span>Allow Hosting at Other Location</span>
              </label>
            )}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isSlotExclusive}
                onChange={(e) => setIsSlotExclusive(e.target.checked)}
              />
              <span>Exclusive Slot (Lock after 1 sign-up)</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={requiresRaza}
                onChange={(e) => setRequiresRaza(e.target.checked)}
              />
              <span>Requires Raza (Auto-submit JotForm)</span>
            </label>
          </div>

          <div className="flex flex-wrap items-start gap-6 pt-2 border-t border-slate-100">
            <div className="w-full sm:w-72">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Registration Start Date &amp; Time (PST)
              </label>
              <DatePicker
                value={registrationStartPst}
                onChange={setRegistrationStartPst}
                withTime
                placeholder="Select Year, Month, Date & Time (PST)"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Event stays inactive until this PST date &amp; time, then turns active automatically.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Number of Co-host permitted
              </label>
              <input
                type="number"
                min={0}
                disabled={eventType === "sherullah"}
                value={eventType === "sherullah" ? 0 : maxCoHosts}
                onChange={(e) => setMaxCoHosts(Math.max(0, Number(e.target.value) || 0))}
                className="w-28 px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500"
              />
              {eventType === "sherullah" && (
                <p className="text-[11px] text-slate-500 mt-1">
                  No Host or Co-host for Sherullah.
                </p>
              )}
            </div>
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Event Active
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                onClick={() => setIsActive(!isActive)}
                className="inline-flex items-center gap-2 cursor-pointer"
              >
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    isActive ? "bg-emerald-600" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      isActive ? "translate-x-4" : "translate-x-0.5"
                    }`}
                  />
                </span>
                <span className="text-xs font-semibold text-slate-700">
                  {isActive ? "Y (Active)" : "N (Inactive)"}
                </span>
              </button>
            </div>
          </div>

          {eventType === "sherullah" && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold text-emerald-900">
                Sherullah 3-Phase Registration Settings
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Active Sherullah Phase
                  </label>
                  <select
                    value={sherullahPhase}
                    onChange={(e) => setSherullahPhase(e.target.value as SherullahPhase)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="phase_1">Phase 1 — Profile &amp; Attendance</option>
                    <option value="phase_2">Phase 2 — Jaali Self-Allocation</option>
                    <option value="phase_3">Phase 3 — Lailat-ul Qadr Seating</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phase 1 End Date &amp; Time (PST)
                  </label>
                  <DatePicker
                    value={registrationEndPst}
                    onChange={setRegistrationEndPst}
                    withTime
                    placeholder="Select Phase 1 End (PST)"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phase 2 Start Date &amp; Time (PST)
                  </label>
                  <DatePicker
                    value={phase2StartPst}
                    onChange={setPhase2StartPst}
                    withTime
                    placeholder="Select Phase 2 Start (PST)"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phase 3 Start Date &amp; Time (PST)
                  </label>
                  <DatePicker
                    value={phase3StartPst}
                    onChange={setPhase3StartPst}
                    withTime
                    placeholder="Select Phase 3 Start (PST)"
                  />
                </div>
              </div>
            </div>
          )}

          {requiresRaza && (
            <div className="max-w-xs">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                JotForm Form ID
              </label>
              <input
                type="text"
                value={jotformId}
                onChange={(e) => setJotformId(e.target.value)}
                placeholder="e.g. 241234567890123"
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          )}

          {/* Day & Time Slot Builder */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Event Days, Time Slots &amp; Sub-Events
              </span>
              <div className="flex items-center gap-3">
                {eventType === "sherullah" && slots[0]?.event_date && (
                  <button
                    type="button"
                    onClick={() => generateSherullahSlots(slots[0].event_date)}
                    className="text-xs font-semibold text-purple-700 hover:underline flex items-center gap-1"
                  >
                    Auto-Fill 31 Days (Sunset)
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddSlotRow}
                  className="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Day / Slot
                </button>
              </div>
            </div>
            {slots.map((slot, idx) => {
              const hijriPreview = slot.event_date
                ? formatDualDate(slot.event_date).hijri
                : "";
              return (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center"
                >
                  <input
                    type="text"
                    placeholder="Sub-event (e.g. Fajr, Majlis)"
                    value={slot.sub_event_name}
                    onChange={(e) => {
                      const next = [...slots];
                      next[idx].sub_event_name = e.target.value;
                      setSlots(next);
                    }}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <DatePicker
                    required
                    value={slot.event_date}
                    onChange={(val) => {
                      if (eventType === "sherullah" && idx === 0 && slots.length === 1 && val) {
                        generateSherullahSlots(val);
                        return;
                      }
                      const next = [...slots];
                      next[idx].event_date = val;
                      setSlots(next);
                    }}
                    placeholder="Select Year, Month & Date"
                  />
                  <input
                    type="time"
                    required
                    value={slot.time_slot_label}
                    onChange={(e) => {
                      const next = [...slots];
                      next[idx].time_slot_label = e.target.value;
                      setSlots(next);
                    }}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={slot.attendee_signup_needed}
                        onChange={(e) => {
                          const next = [...slots];
                          next[idx].attendee_signup_needed = e.target.checked;
                          if (!e.target.checked) {
                            next[idx].seat_master_enabled = false;
                            next[idx].seat_master_version_id = "";
                          }
                          setSlots(next);
                        }}
                      />
                      <span>Attendee signup</span>
                    </label>
                    {slot.attendee_signup_needed && (
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={slot.seat_master_enabled}
                          onChange={(e) => {
                            const next = [...slots];
                            next[idx].seat_master_enabled = e.target.checked;
                            if (!e.target.checked) {
                              next[idx].seat_master_version_id = "";
                            }
                            setSlots(next);
                          }}
                        />
                        <span>Seat Master</span>
                      </label>
                    )}
                    {eventType === "sherullah" && (
                      <label className="flex items-center gap-1.5 text-[11px] text-purple-800 font-semibold cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={slot.is_lailat_ul_qadr}
                          onChange={(e) => {
                            const next = [...slots];
                            next[idx].is_lailat_ul_qadr = e.target.checked;
                            setSlots(next);
                          }}
                        />
                        <span>Lailat-ul Qadr</span>
                      </label>
                    )}
                    {slot.attendee_signup_needed && slot.seat_master_enabled && (
                      <select
                        value={
                          slot.seat_master_collection_id
                            ? `collection:${slot.seat_master_collection_id}`
                            : slot.seat_master_version_id
                            ? `version:${slot.seat_master_version_id}`
                            : ""
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          const next = [...slots];
                          if (val.startsWith("collection:")) {
                            next[idx].seat_master_collection_id = val.slice(11);
                            next[idx].seat_master_version_id = "";
                          } else if (val.startsWith("version:")) {
                            next[idx].seat_master_version_id = val.slice(8);
                            next[idx].seat_master_collection_id = "";
                          } else {
                            next[idx].seat_master_version_id = "";
                            next[idx].seat_master_collection_id = "";
                          }
                          setSlots(next);
                        }}
                        className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white"
                      >
                        <option value="">Select Seat Master...</option>
                        {seatCollections.filter((c) => c.is_active).length > 0 && (
                          <optgroup label="Seat Master Collections">
                            {seatCollections
                              .filter((c) => c.is_active)
                              .map((c) => (
                                <option key={c.id} value={`collection:${c.id}`}>
                                  {c.collection_name} ({(c.items || []).length} layouts)
                                </option>
                              ))}
                          </optgroup>
                        )}
                        <optgroup label="Individual Layouts / Versions">
                          {seatVersions
                            .filter((v) => v.is_active)
                            .map((v) => (
                              <option key={v.id} value={`version:${v.id}`}>
                                {v.version_name}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    )}
                    {idx === 0 &&
                      slots.length > 1 &&
                      slot.attendee_signup_needed &&
                      slot.seat_master_enabled &&
                      (slot.seat_master_collection_id ||
                        slot.seat_master_version_id) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSlots((prev) =>
                              prev.map((s) =>
                                s.is_lailat_ul_qadr
                                  ? s
                                  : {
                                      ...s,
                                      seat_master_enabled: true,
                                      seat_master_collection_id:
                                        slot.seat_master_collection_id,
                                      seat_master_version_id:
                                        slot.seat_master_version_id,
                                    }
                              )
                            );
                          }}
                          className="px-2 py-1 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                        >
                          Apply to All Non-LQ Days
                        </button>
                      )}
                    <span className="text-xs text-amber-700 font-medium truncate">
                      {hijriPreview || "Select date for Hijri"}
                    </span>
                    <button
                      type="button"
                      disabled={slots.length <= 1}
                      onClick={() =>
                        setSlots((prev) => prev.filter((_, i) => i !== idx))
                      }
                      title="Delete Day / Slot"
                      className="p-1.5 rounded text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {(ruleSets.filter((rs) => rs.is_active).length > 0 ||
                    seatingRules.filter((r) => r.is_active).length > 0) && (
                    <div className="sm:col-span-4 flex flex-wrap items-center gap-2 pl-1 pb-1 text-[11px] text-slate-600 border-b border-slate-100">
                      {ruleSets.filter((rs) => rs.is_active).length > 0 && (
                        <>
                          <span className="font-semibold text-emerald-800">
                            Rule Sets:
                          </span>
                          {ruleSets
                            .filter((rs) => rs.is_active)
                            .map((rs) => (
                              <label
                                key={rs.id}
                                className="flex items-center gap-1 cursor-pointer bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-emerald-900"
                              >
                                <input
                                  type="checkbox"
                                  checked={slot.assigned_rule_set_ids.includes(
                                    rs.id
                                  )}
                                  onChange={(e) => {
                                    const next = [...slots];
                                    const cur =
                                      next[idx].assigned_rule_set_ids || [];
                                    next[idx].assigned_rule_set_ids = e.target
                                      .checked
                                      ? [...cur, rs.id]
                                      : cur.filter((id) => id !== rs.id);
                                    setSlots(next);
                                  }}
                                />
                                <span>{rs.rule_set_name}</span>
                              </label>
                            ))}
                        </>
                      )}
                      {seatingRules.filter((r) => r.is_active).length > 0 && (
                        <>
                          <span className="font-semibold text-slate-700 ml-1">
                            Rules:
                          </span>
                          {seatingRules
                            .filter((r) => r.is_active)
                            .map((r) => (
                              <label
                                key={r.id}
                                className="flex items-center gap-1 cursor-pointer bg-slate-50 px-2 py-0.5 rounded border border-slate-200"
                              >
                                <input
                                  type="checkbox"
                                  checked={slot.assigned_rule_ids.includes(r.id)}
                                  onChange={(e) => {
                                    const next = [...slots];
                                    const cur = next[idx].assigned_rule_ids || [];
                                    next[idx].assigned_rule_ids = e.target.checked
                                      ? [...cur, r.id]
                                      : cur.filter((id) => id !== r.id);
                                    setSlots(next);
                                  }}
                                />
                                <span>{r.rule_name}</span>
                              </label>
                            ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {emailTemplates.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-800">
                Email Template Overrides (Optional — defaults used if left blank)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {(
                  [
                    ["signup_confirmation", "Sign-Up Confirmation"],
                    ["cohost_joined", "Co-host Joined"],
                    ["cohost_cancelled", "Co-host Cancelled"],
                    ["event_created_announcement", "Event Created (BCC)"],
                  ] as Array<[EmailTriggerType, string]>
                ).map(([trig, label]) => (
                  <div key={trig}>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {label}
                    </label>
                    <select
                      value={templateOverrides[trig] || ""}
                      onChange={(e) =>
                        setTemplateOverrides((prev) => ({
                          ...prev,
                          [trig]: e.target.value,
                        }))
                      }
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Use Default Template</option>
                      {emailTemplates
                        .filter((t) => t.trigger_type === trig && t.is_active)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.template_name}
                          </option>
                        ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
          >
            {saving ? "Saving..." : "Create Event"}
          </button>
        </form>
        )}

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="font-bold text-slate-900 mb-3">All Events</h2>
          <DataTable
            columns={columns}
            data={
              isSuperAdmin
                ? events
                : role
                ? events.filter((ev) => ev.event_type === "sherullah")
                : []
            }
            searchPlaceholder="Search events..."
          />
        </div>
      </div>

      {/* Display Event Modal */}
      {viewingEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">{viewingEvent.title}</h2>
              <button
                type="button"
                onClick={() => setViewingEvent(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-xs text-slate-500 block">Type</span>
                <span className="font-semibold">{formatEventType(viewingEvent.event_type)}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Status</span>
                <span className="font-semibold">
                  {viewingEvent.is_active ? "Active" : "Inactive for Registration"}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Default Location</span>
                <span className="font-semibold">
                  {viewingEvent.default_location || "—"}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">
                  Co-hosts Permitted
                </span>
                <span className="font-semibold">
                  {viewingEvent.max_co_hosts ?? 0}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">
                  Registration Start (PST)
                </span>
                <span className="font-semibold">
                  {formatUtcToPst(viewingEvent.registration_start_at)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Multi-Day / Other Loc</span>
                <span className="font-semibold">
                  {viewingEvent.allow_multi_day ? "Yes" : "No"} /{" "}
                  {viewingEvent.allow_other_location ? "Yes" : "No"}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Exclusive / Raza</span>
                <span className="font-semibold">
                  {viewingEvent.is_slot_exclusive ? "Yes" : "No"} /{" "}
                  {viewingEvent.requires_raza
                    ? `Yes (${viewingEvent.jotform_id || "—"})`
                    : "No"}
                </span>
              </div>
            </div>
            {viewingEvent.description && (
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                {viewingEvent.description}
              </div>
            )}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700">
                Days &amp; Slots ({viewingEvent.slots?.length || 0})
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1 text-xs">
                {(viewingEvent.slots || []).map((s) => {
                  const dual = formatDualDate(s.event_date);
                  return (
                    <div
                      key={s.id}
                      className="px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2">
                        <span>
                          {s.sub_event_name ? `${s.sub_event_name} — ` : ""}
                          {s.time_slot_label}
                        </span>
                        {s.is_lailat_ul_qadr && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-800">
                            Lailat-ul Qadr
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            s.attendee_signup_needed === false
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {s.attendee_signup_needed === false
                            ? "Host Only"
                            : "Attendee Signup Needed"}
                        </span>
                        {s.seat_master_enabled && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-100 text-sky-800">
                            Seat Master:{" "}
                            {s.seat_master_collection_id
                              ? seatCollections.find(
                                  (c) => c.id === s.seat_master_collection_id
                                )?.collection_name || "Collection"
                              : seatVersions.find(
                                  (v) => v.id === s.seat_master_version_id
                                )?.version_name || "Enabled"}
                          </span>
                        )}
                        {(s.assigned_rule_set_ids || []).map((rsid) => {
                          const rsName = ruleSets.find(
                            (rs) => rs.id === rsid
                          )?.rule_set_name;
                          return rsName ? (
                            <span
                              key={rsid}
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-900"
                            >
                              Rule Set: {rsName}
                            </span>
                          ) : null;
                        })}
                        {(s.assigned_rule_ids || []).map((rid) => {
                          const rName = seatingRules.find(
                            (r) => r.id === rid
                          )?.rule_name;
                          return rName ? (
                            <span
                              key={rid}
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-800"
                            >
                              Rule: {rName}
                            </span>
                          ) : null;
                        })}
                      </div>
                      <span className="text-slate-600">
                        {dual.gregorian} ({dual.hijri})
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewingEvent(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change / Edit Event Modal */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">Change Event</h2>
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Event Title
                </label>
                <input
                  type="text"
                  required
                  value={editingEvent.title}
                  onChange={(e) =>
                    setEditingEvent({ ...editingEvent, title: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Event Type
                </label>
                <select
                  value={editingEvent.event_type}
                  onChange={(e) =>
                    setEditingEvent({
                      ...editingEvent,
                      event_type: e.target.value as EventType,
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  {isSuperAdmin && (
                    <option value="standard">Standard Event</option>
                  )}
                  <option value="sherullah">Sherullah</option>
                  <option value="jaman_serving">Jaman Serving</option>
                  <option value="masjid_cleaning">Masjid Cleaning</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Default Location
              </label>
              <AddressAutocomplete
                value={editingEvent.default_location || ""}
                onChange={(val) =>
                  setEditingEvent({ ...editingEvent, default_location: val })
                }
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={editingEvent.description || ""}
                onChange={(e) =>
                  setEditingEvent({ ...editingEvent, description: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-start gap-5">
              <div className="w-full sm:w-56">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Registration Start (PST)
                </label>
                <DatePicker
                  value={editingEvent.regStartPst}
                  onChange={(val) =>
                    setEditingEvent({ ...editingEvent, regStartPst: val })
                  }
                  withTime
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Number of Co-host permitted
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingEvent.max_co_hosts ?? 0}
                  onChange={(e) =>
                    setEditingEvent({
                      ...editingEvent,
                      max_co_hosts: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-24 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Event Active
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={editingEvent.is_active}
                  onClick={() =>
                    setEditingEvent({
                      ...editingEvent,
                      is_active: !editingEvent.is_active,
                    })
                  }
                  className="inline-flex items-center gap-2 cursor-pointer"
                >
                  <span
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      editingEvent.is_active ? "bg-emerald-600" : "bg-slate-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        editingEvent.is_active ? "translate-x-4" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    {editingEvent.is_active ? "Y (Active)" : "N (Inactive)"}
                  </span>
                </button>
              </div>
            </div>

            {editingEvent.event_type === "sherullah" && (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-emerald-900">
                      Sherullah 3-Phase Settings
                    </span>
                    {editingEvent.quotas_calculated_at ? (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300">
                        Quotas Calculated:{" "}
                        {formatUtcToPst(editingEvent.quotas_calculated_at)}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-300">
                        Quotas Not Calculated Yet
                      </span>
                    )}
                  </div>
                  {isSuperAdmin && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={sherullahBusy !== null}
                        onClick={() =>
                          handleSherullahAction(editingEvent.id, "send_phase1_reminder")
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        {sherullahBusy === "send_phase1_reminder"
                          ? "Sending..."
                          : "Send 3-Day Reminder"}
                      </button>
                      <button
                        type="button"
                        disabled={sherullahBusy !== null}
                        onClick={() =>
                          handleSherullahAction(editingEvent.id, "calculate_quotas")
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        {sherullahBusy === "calculate_quotas"
                          ? "Calculating..."
                          : "Calculate Jaali Quotas & Notify"}
                      </button>
                      <button
                        type="button"
                        disabled={sherullahBusy !== null}
                        onClick={() =>
                          handleSherullahAction(editingEvent.id, "reset_jaali_quotas")
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {sherullahBusy === "reset_jaali_quotas"
                          ? "Resetting..."
                          : "Reset Jaali Quotas"}
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-emerald-900/80">
                  <strong>Quota Formula:</strong> Each Jaali-eligible member&apos;s
                  quota is calculated proportionally from their{" "}
                  <strong>actual confirmed non-Lailat-ul-Qadr sign-up days</strong>{" "}
                  (<code>floor(Fair Share Rate &times; Signed-Up Days)</code>,
                  min 1 day when seats allow). Weekenders who add extra weekdays
                  and Layali Fadhela signers receive proportionally higher quota.
                </p>
                {sherullahActionMsg && (
                  <div
                    className={`text-xs px-2.5 py-1.5 rounded-lg border ${
                      sherullahActionMsg.type === "error"
                        ? "bg-rose-50 border-rose-200 text-rose-800"
                        : "bg-emerald-100 border-emerald-300 text-emerald-900"
                    }`}
                  >
                    {sherullahActionMsg.text}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Active Sherullah Phase
                    </label>
                    <select
                      value={editingEvent.sherullah_phase || "phase_1"}
                      onChange={(e) =>
                        setEditingEvent({
                          ...editingEvent,
                          sherullah_phase: e.target.value as SherullahPhase,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="phase_1">Phase 1 — Profile &amp; Attendance</option>
                      <option value="phase_2">Phase 2 — Jaali Self-Allocation</option>
                      <option value="phase_3">Phase 3 — Lailat-ul Qadr Seating</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Phase 1 End (PST)
                    </label>
                    <DatePicker
                      value={editingEvent.regEndPst}
                      onChange={(val) =>
                        setEditingEvent({ ...editingEvent, regEndPst: val })
                      }
                      withTime
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Phase 2 Start (PST)
                    </label>
                    <DatePicker
                      value={editingEvent.phase2Pst}
                      onChange={(val) =>
                        setEditingEvent({ ...editingEvent, phase2Pst: val })
                      }
                      withTime
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Phase 3 Start (PST)
                    </label>
                    <DatePicker
                      value={editingEvent.phase3Pst}
                      onChange={(val) =>
                        setEditingEvent({ ...editingEvent, phase3Pst: val })
                      }
                      withTime
                    />
                  </div>
                </div>
              </div>
            )}

            {emailTemplates.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-bold text-slate-800">
                  Email Template Overrides (Optional)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      ["signup_confirmation", "Sign-Up Confirmation"],
                      ["cohost_joined", "Co-host Joined"],
                      ["cohost_cancelled", "Co-host Cancelled"],
                      ["event_created_announcement", "Event Created (BCC)"],
                    ] as Array<[EmailTriggerType, string]>
                  ).map(([trig, label]) => (
                    <div key={trig}>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {label}
                      </label>
                      <select
                        value={editingEvent.template_overrides?.[trig] || ""}
                        onChange={(e) =>
                          setEditingEvent({
                            ...editingEvent,
                            template_overrides: {
                              ...(editingEvent.template_overrides || {}),
                              [trig]: e.target.value,
                            },
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Use Default Template</option>
                        {emailTemplates
                          .filter((t) => t.trigger_type === trig && t.is_active)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.template_name}
                            </option>
                          ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-xs text-slate-700">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editingEvent.allow_multi_day}
                  onChange={(e) =>
                    setEditingEvent({
                      ...editingEvent,
                      allow_multi_day: e.target.checked,
                    })
                  }
                />
                <span>Multi-Day</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editingEvent.allow_other_location}
                  onChange={(e) =>
                    setEditingEvent({
                      ...editingEvent,
                      allow_other_location: e.target.checked,
                    })
                  }
                />
                <span>Other Location</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editingEvent.is_slot_exclusive}
                  onChange={(e) =>
                    setEditingEvent({
                      ...editingEvent,
                      is_slot_exclusive: e.target.checked,
                    })
                  }
                />
                <span>Exclusive Slot</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editingEvent.requires_raza}
                  onChange={(e) =>
                    setEditingEvent({
                      ...editingEvent,
                      requires_raza: e.target.checked,
                    })
                  }
                />
                <span>Requires Raza</span>
              </label>
            </div>

            {editingEvent.requires_raza && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  JotForm Form ID
                </label>
                <input
                  type="text"
                  value={editingEvent.jotform_id || ""}
                  onChange={(e) =>
                    setEditingEvent({ ...editingEvent, jotform_id: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}

            {/* Edit Event Days & Slots */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  Days &amp; Slots
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const prev = editingEvent.editSlots;
                    const last = prev[prev.length - 1];
                    let nextDate = "";
                    if (last?.event_date) {
                      const [y, m, d] = last.event_date.split("-").map(Number);
                      if (y && m && d) {
                        const next = new Date(y, m - 1, d + 1);
                        nextDate = `${next.getFullYear()}-${String(
                          next.getMonth() + 1
                        ).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
                      }
                    }
                    setEditingEvent({
                      ...editingEvent,
                      editSlots: [
                        ...prev,
                        {
                          sub_event_name: "",
                          event_date: nextDate,
                          time_slot_label: last?.time_slot_label || "18:00",
                          attendee_signup_needed: last?.attendee_signup_needed ?? true,
                          seat_master_enabled: last?.seat_master_enabled ?? false,
                          seat_master_version_id: last?.seat_master_version_id || "",
                          seat_master_collection_id: last?.seat_master_collection_id || "",
                          is_lailat_ul_qadr: false,
                          assigned_rule_ids: last?.assigned_rule_ids || [],
                          assigned_rule_set_ids:
                            last?.assigned_rule_set_ids || [],
                        },
                      ],
                    });
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Day / Slot
                </button>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-2">
                {editingEvent.editSlots.map((slot, idx) => (
                  <div
                    key={slot.id || idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center"
                  >
                    <input
                      type="text"
                      placeholder="Sub-event"
                      value={slot.sub_event_name}
                      onChange={(e) => {
                        const next = [...editingEvent.editSlots];
                        next[idx].sub_event_name = e.target.value;
                        setEditingEvent({ ...editingEvent, editSlots: next });
                      }}
                      className="sm:col-span-3 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <div className="sm:col-span-4">
                      <DatePicker
                        required
                        value={slot.event_date}
                        onChange={(val) => {
                          const next = [...editingEvent.editSlots];
                          next[idx].event_date = val;
                          setEditingEvent({ ...editingEvent, editSlots: next });
                        }}
                      />
                    </div>
                    <input
                      type="time"
                      required
                      value={slot.time_slot_label}
                      onChange={(e) => {
                        const next = [...editingEvent.editSlots];
                        next[idx].time_slot_label = e.target.value;
                        setEditingEvent({ ...editingEvent, editSlots: next });
                      }}
                      className="sm:col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <label className="sm:col-span-2 flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={slot.attendee_signup_needed}
                        onChange={(e) => {
                          const next = [...editingEvent.editSlots];
                          next[idx].attendee_signup_needed = e.target.checked;
                          if (!e.target.checked) {
                            next[idx].seat_master_enabled = false;
                            next[idx].seat_master_version_id = "";
                          }
                          setEditingEvent({ ...editingEvent, editSlots: next });
                        }}
                      />
                      <span className="truncate">Attendee</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingEvent({
                          ...editingEvent,
                          editSlots: editingEvent.editSlots.filter((_, i) => i !== idx),
                        })
                      }
                      title="Delete Day / Slot"
                      className="sm:col-span-1 p-1.5 rounded text-rose-600 hover:bg-rose-50 justify-self-end"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {slot.attendee_signup_needed && (
                      <div className="sm:col-span-12 flex flex-wrap items-center gap-2 pl-1 pb-1">
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={slot.seat_master_enabled}
                            onChange={(e) => {
                              const next = [...editingEvent.editSlots];
                              next[idx].seat_master_enabled = e.target.checked;
                              if (!e.target.checked) {
                                next[idx].seat_master_version_id = "";
                              }
                              setEditingEvent({ ...editingEvent, editSlots: next });
                            }}
                          />
                          <span>Seat Master enabled</span>
                        </label>
                        {slot.seat_master_enabled && (
                          <select
                            value={
                              slot.seat_master_collection_id
                                ? `collection:${slot.seat_master_collection_id}`
                                : slot.seat_master_version_id
                                ? `version:${slot.seat_master_version_id}`
                                : ""
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              const next = [...editingEvent.editSlots];
                              if (val.startsWith("collection:")) {
                                next[idx].seat_master_collection_id = val.slice(11);
                                next[idx].seat_master_version_id = "";
                              } else if (val.startsWith("version:")) {
                                next[idx].seat_master_version_id = val.slice(8);
                                next[idx].seat_master_collection_id = "";
                              } else {
                                next[idx].seat_master_version_id = "";
                                next[idx].seat_master_collection_id = "";
                              }
                              setEditingEvent({ ...editingEvent, editSlots: next });
                            }}
                            className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white"
                          >
                            <option value="">Select Seat Master...</option>
                            {seatCollections.filter((c) => c.is_active).length > 0 && (
                              <optgroup label="Seat Master Collections">
                                {seatCollections
                                  .filter((c) => c.is_active)
                                  .map((c) => (
                                    <option key={c.id} value={`collection:${c.id}`}>
                                      {c.collection_name} ({(c.items || []).length} layouts)
                                    </option>
                                  ))}
                              </optgroup>
                            )}
                            <optgroup label="Individual Layouts / Versions">
                              {seatVersions
                                .filter((v) => v.is_active)
                                .map((v) => (
                                  <option key={v.id} value={`version:${v.id}`}>
                                    {v.version_name}
                                  </option>
                                ))}
                            </optgroup>
                          </select>
                        )}
                        {idx === 0 &&
                          editingEvent.editSlots.length > 1 &&
                          slot.attendee_signup_needed &&
                          slot.seat_master_enabled &&
                          (slot.seat_master_collection_id ||
                            slot.seat_master_version_id) && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEvent({
                                  ...editingEvent,
                                  editSlots: editingEvent.editSlots.map((s) =>
                                    s.is_lailat_ul_qadr
                                      ? s
                                      : {
                                          ...s,
                                          seat_master_enabled: true,
                                          seat_master_collection_id:
                                            slot.seat_master_collection_id,
                                          seat_master_version_id:
                                            slot.seat_master_version_id,
                                        }
                                  ),
                                });
                              }}
                              className="px-2 py-1 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                            >
                              Apply to All Non-LQ Days
                            </button>
                          )}
                        {editingEvent.event_type === "sherullah" && (
                          <label className="flex items-center gap-1.5 text-[11px] text-purple-800 font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={slot.is_lailat_ul_qadr}
                              onChange={(e) => {
                                const next = [...editingEvent.editSlots];
                                next[idx].is_lailat_ul_qadr = e.target.checked;
                                setEditingEvent({ ...editingEvent, editSlots: next });
                              }}
                            />
                            <span>Lailat-ul Qadr</span>
                          </label>
                        )}
                      </div>
                    )}
                    {(ruleSets.filter((rs) => rs.is_active).length > 0 ||
                      seatingRules.filter((r) => r.is_active).length > 0) && (
                      <div className="sm:col-span-12 flex flex-wrap items-center gap-1.5 pl-1 pb-1 text-[11px] text-slate-600 border-b border-slate-100">
                        {ruleSets.filter((rs) => rs.is_active).length > 0 && (
                          <>
                            <span className="font-semibold text-emerald-800">
                              Rule Sets:
                            </span>
                            {ruleSets
                              .filter((rs) => rs.is_active)
                              .map((rs) => (
                                <label
                                  key={rs.id}
                                  className="flex items-center gap-1 cursor-pointer bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-emerald-900"
                                >
                                  <input
                                    type="checkbox"
                                    checked={(
                                      slot.assigned_rule_set_ids || []
                                    ).includes(rs.id)}
                                    onChange={(e) => {
                                      const next = [...editingEvent.editSlots];
                                      const cur =
                                        next[idx].assigned_rule_set_ids || [];
                                      next[idx].assigned_rule_set_ids = e.target
                                        .checked
                                        ? [...cur, rs.id]
                                        : cur.filter((id) => id !== rs.id);
                                      setEditingEvent({
                                        ...editingEvent,
                                        editSlots: next,
                                      });
                                    }}
                                  />
                                  <span>{rs.rule_set_name}</span>
                                </label>
                              ))}
                          </>
                        )}
                        {seatingRules.filter((r) => r.is_active).length > 0 && (
                          <>
                            <span className="font-semibold text-slate-700 ml-1">
                              Rules:
                            </span>
                            {seatingRules
                              .filter((r) => r.is_active)
                              .map((r) => (
                                <label
                                  key={r.id}
                                  className="flex items-center gap-1 cursor-pointer bg-slate-50 px-2 py-0.5 rounded border border-slate-200"
                                >
                                  <input
                                    type="checkbox"
                                    checked={(slot.assigned_rule_ids || []).includes(
                                      r.id
                                    )}
                                    onChange={(e) => {
                                      const next = [...editingEvent.editSlots];
                                      const cur = next[idx].assigned_rule_ids || [];
                                      next[idx].assigned_rule_ids = e.target.checked
                                        ? [...cur, r.id]
                                        : cur.filter((id) => id !== r.id);
                                      setEditingEvent({
                                        ...editingEvent,
                                        editSlots: next,
                                      });
                                    }}
                                  />
                                  <span>{r.rule_name}</span>
                                </label>
                              ))}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" /> Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </PortalShell>
  );
}
