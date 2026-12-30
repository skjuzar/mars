"use client";

import { useEffect, useState } from "react";
import { Edit, Eye, Inbox, Mail, Plus, RefreshCw, Save, Send, Trash2, X } from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import type { EmailTemplate, EmailTriggerType, UserRole } from "@/types/database";

interface EmailQueueRow {
  id: string;
  to_email: string | null;
  to_name: string | null;
  cc: Array<{ email: string; name?: string }>;
  bcc: Array<{ email: string; name?: string }>;
  subject: string;
  html_content: string;
  status: "queued" | "sent" | "failed";
  sent_to_override: string | null;
  error_message: string | null;
  created_at: string;
  sent_at: string | null;
}

const TRIGGER_LABELS: Record<EmailTriggerType, string> = {
  signup_confirmation: "Event Sign-Up Confirmation",
  cohost_joined: "Co-host Joined (To: Host, CC: Co-host)",
  cohost_cancelled: "Co-host Cancelled (To: Host, CC: Co-host)",
  event_created_announcement: "Event Created Announcement (BCC to Age > Threshold)",
  signup_email_verification: "Sign-Up Email Verification Link",
  signup_approved: "Pending Sign-Up Approved",
  signup_rejected: "Pending Sign-Up Rejected",
  sherullah_phase1_reminder: "Sherullah Phase 1 Reminder (3 Days Prior, BCC)",
  sherullah_phase1_confirmation: "Sherullah Phase 1 Registration Confirmation",
  sherullah_phase2_open: "Sherullah Phase 2 Jaali Allocation Open",
  sherullah_waitlist_seat_assigned: "Sherullah Waitlist / Hadiya Seat Assigned",
  sherullah_noshow_hadiya_thanks: "Sherullah No-Show Hadiya Thank You",
  sherullah_phase3_seat_published: "Sherullah Phase 3 (Lailat-ul Qadr) Seat Published",
};

const PLACEHOLDERS = [
  "{{event_title}}",
  "{{gregorian_date}}",
  "{{hijri_date}}",
  "{{time_slot}}",
  "{{location}}",
  "{{host_name}}",
  "{{cohost_name}}",
  "{{cohost_its}}",
  "{{cohost_email}}",
  "{{cohost_phone}}",
  "{{member_name}}",
  "{{its_number}}",
  "{{role}}",
  "{{registration_start_pst}}",
  "{{registration_end_pst}}",
  "{{phase2_start_pst}}",
  "{{jaali_quota_days}}",
  "{{chair_needed}}",
  "{{attendance_summary}}",
  "{{jaali_requested}}",
  "{{slots_summary}}",
  "{{extra_details}}",
  "{{verification_link}}",
  "{{login_url}}",
];

export default function SuperAdminEmailTemplatesPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  // Create form
  const [templateName, setTemplateName] = useState("");
  const [triggerType, setTriggerType] = useState<EmailTriggerType>("signup_confirmation");
  const [subjectTemplate, setSubjectTemplate] = useState("");
  const [bodyTemplate, setBodyTemplate] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const [viewing, setViewing] = useState<EmailTemplate | null>(null);
  const [editing, setEditing] = useState<EmailTemplate | null>(null);

  // Email Queue & Delivery Mode state
  const [activeTab, setActiveTab] = useState<"templates" | "queue">("templates");
  const [deliveryMode, setDeliveryMode] = useState<"send" | "queue">("send");
  const [redirectTo, setRedirectTo] = useState("");
  const [queueItems, setQueueItems] = useState<EmailQueueRow[]>([]);
  const [selectedQueueIds, setSelectedQueueIds] = useState<Set<string>>(new Set());
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueMigrationPending, setQueueMigrationPending] = useState(false);
  const [previewQueueItem, setPreviewQueueItem] = useState<EmailQueueRow | null>(null);

  const loadTemplates = () => {
    fetch("/api/super-admin/email-templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d) => setTemplates(d.templates || []))
      .catch(() => {});
  };

  const loadQueue = () => {
    fetch("/api/super-admin/email-queue")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        if (d.config) {
          setDeliveryMode(d.config.mode === "queue" ? "queue" : "send");
          setRedirectTo(d.config.redirectTo || "");
        }
        setQueueItems(d.items || []);
        setQueueMigrationPending(Boolean(d.migrationPending));
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadTemplates();
    loadQueue();
  }, []);

  const handleSaveDeliverySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setQueueBusy(true);
    try {
      const res = await fetch("/api/super-admin/email-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_settings",
          mode: deliveryMode,
          redirect_to: redirectTo.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg(d.error || "Failed to save email delivery settings");
        return;
      }
      setMsg(
        `Email delivery settings saved (Mode: ${d.mode === "queue" ? "Queue for Preview" : "Live Send"}).`
      );
      loadQueue();
    } finally {
      setQueueBusy(false);
    }
  };

  const handleQueueAction = async (
    action: "send_selected" | "send_all" | "delete_selected" | "delete_all"
  ) => {
    const ids = Array.from(selectedQueueIds);
    if ((action === "send_selected" || action === "delete_selected") && ids.length === 0) {
      setMsg("Please select at least one email in the queue.");
      showToast("Please select at least one email in the queue.", "info");
      return;
    }
    if (action === "delete_all") {
      const confirmed = await requestConfirm({
        title: "Delete All Queued Emails?",
        message: "This will permanently delete ALL emails from the queue.",
        confirmLabel: "Delete All",
        variant: "danger",
      });
      if (!confirmed) return;
    }
    if (action === "delete_selected") {
      const confirmed = await requestConfirm({
        title: `Delete ${ids.length} Selected Email(s)?`,
        message: `Remove ${ids.length} selected email(s) from the queue?`,
        confirmLabel: `Delete (${ids.length})`,
        variant: "danger",
      });
      if (!confirmed) return;
    }
    if (action === "send_all" || action === "send_selected") {
      const targetDesc =
        deliveryMode === "queue"
          ? `to the Default Redirect Email (${redirectTo || "NOT SET"})`
          : "to their ORIGINAL recipients (Live Send mode)";
      const countDesc = action === "send_all" ? "all queued/failed" : `${ids.length} selected`;
      const confirmed = await requestConfirm({
        title: "Send Queued Emails?",
        message: `Send ${countDesc} email(s) ${targetDesc}?`,
        confirmLabel: "Send Emails",
        variant: "primary",
      });
      if (!confirmed) return;
    }

    setMsg(null);
    setQueueBusy(true);
    try {
      const res = await fetch("/api/super-admin/email-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ids }),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg(d.error || "Queue action failed");
        return;
      }
      if (action === "send_selected" || action === "send_all") {
        setMsg(
          `Processed queue send: ${d.sentCount ?? 0} sent, ${d.failedCount ?? 0} failed.`
        );
      } else {
        setMsg(
          action === "delete_all"
            ? "Deleted all emails from the queue."
            : `Deleted ${d.deletedCount ?? ids.length} selected email(s) from the queue.`
        );
      }
      setSelectedQueueIds(new Set());
      loadQueue();
    } finally {
      setQueueBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/super-admin/email-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        template_name: templateName,
        trigger_type: triggerType,
        subject_template: subjectTemplate,
        body_template: bodyTemplate,
        is_default: isDefault,
        is_active: isActive,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || "Failed to create template");
      return;
    }
    setTemplateName("");
    setSubjectTemplate("");
    setBodyTemplate("");
    setIsDefault(false);
    setIsActive(true);
    setMsg("Email template created.");
    loadTemplates();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setMsg(null);
    const res = await fetch("/api/super-admin/email-templates", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || "Failed to update template");
      return;
    }
    setEditing(null);
    setMsg("Email template updated.");
    loadTemplates();
  };

  const handleDelete = async (id: string) => {
    const confirmed = await requestConfirm({
      title: "Delete Email Template?",
      message: "Are you sure you want to delete this email template?",
      confirmLabel: "Delete Template",
      variant: "danger",
    });
    if (!confirmed) return;
    await fetch(`/api/super-admin/email-templates?id=${id}`, { method: "DELETE" });
    showToast("Email template deleted.", "success");
    loadTemplates();
  };

  return (
    <PortalShell onContextLoaded={(ctx) => setRole(ctx.role)}>
      {role && role !== "super_admin" ? (
        <div className="bg-white rounded-xl border border-rose-200 p-6 text-sm text-rose-700">
          Access Denied: Email Templates are accessible to Super Admin only.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Mail className="w-6 h-6 text-emerald-700" />
              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  Super Admin: Email Templates &amp; Queue
                </h1>
                <p className="text-sm text-slate-600">
                  Maintain email templates, delivery mode (Live vs. Queue), and preview or send queued emails.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setActiveTab("templates")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "templates"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Templates ({templates.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("queue");
                  loadQueue();
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  activeTab === "queue"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Inbox className="w-3.5 h-3.5" />
                <span>
                  Email Queue ({queueItems.filter((q) => q.status === "queued").length})
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                    deliveryMode === "queue"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {deliveryMode}
                </span>
              </button>
            </div>
          </div>

          {msg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
              {msg}
            </div>
          )}

          {activeTab === "queue" ? (
            <div className="space-y-5">
              {queueMigrationPending && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-medium">
                  Database table <code>email_queue</code> not found yet. Please run migration{" "}
                  <code>supabase/migrations/030_email_queue.sql</code> in Supabase SQL Editor.
                </div>
              )}

              {/* Delivery Mode & Default Redirect Configuration */}
              <form
                onSubmit={handleSaveDeliverySettings}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
              >
                <h2 className="font-bold text-slate-900 text-sm">
                  Email Delivery Mode &amp; Queue Redirect Settings
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Email Delivery Mode
                    </label>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">
                        <input
                          type="radio"
                          name="deliveryMode"
                          checked={deliveryMode === "send"}
                          onChange={() => setDeliveryMode("send")}
                        />
                        <span>Live Send (send)</span>
                      </label>
                      <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50/50 text-xs font-semibold cursor-pointer">
                        <input
                          type="radio"
                          name="deliveryMode"
                          checked={deliveryMode === "queue"}
                          onChange={() => setDeliveryMode("queue")}
                        />
                        <span>Queue for Preview (queue)</span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Default Redirect Email (used when sending from queue in Queue mode)
                    </label>
                    <input
                      type="email"
                      value={redirectTo}
                      onChange={(e) => setRedirectTo(e.target.value)}
                      placeholder="admin-preview@example.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[11px] text-slate-500">
                    When mode is <strong>queue</strong>, all outgoing emails are held in the queue below.
                    If you choose to send after previewing, all To / CC / BCC recipients are redirected
                    exclusively to the Default Redirect Email above.
                  </p>
                  <button
                    type="submit"
                    disabled={queueBusy}
                    className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Delivery Settings</span>
                  </button>
                </div>
              </form>

              {/* Queued Emails Table */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-bold text-slate-900 text-sm">
                    Queued Emails ({queueItems.length})
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={queueBusy}
                      onClick={loadQueue}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                    <button
                      type="button"
                      disabled={queueBusy || selectedQueueIds.size === 0}
                      onClick={() => handleQueueAction("send_selected")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Selected ({selectedQueueIds.size})</span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        queueBusy ||
                        queueItems.filter((q) => q.status !== "sent").length === 0
                      }
                      onClick={() => handleQueueAction("send_all")}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send All Queued</span>
                    </button>
                    <button
                      type="button"
                      disabled={queueBusy || selectedQueueIds.size === 0}
                      onClick={() => handleQueueAction("delete_selected")}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Selected ({selectedQueueIds.size})</span>
                    </button>
                    <button
                      type="button"
                      disabled={queueBusy || queueItems.length === 0}
                      onClick={() => handleQueueAction("delete_all")}
                      className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-800 text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete All</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-2 w-8">
                          <input
                            type="checkbox"
                            aria-label="Select all queued emails"
                            checked={
                              queueItems.length > 0 &&
                              selectedQueueIds.size === queueItems.length
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedQueueIds(new Set(queueItems.map((q) => q.id)));
                              } else {
                                setSelectedQueueIds(new Set());
                              }
                            }}
                          />
                        </th>
                        <th className="py-2 px-2">Status</th>
                        <th className="py-2 px-2">Queued At</th>
                        <th className="py-2 px-2">To / CC / BCC</th>
                        <th className="py-2 px-2">Subject</th>
                        <th className="py-2 px-2 text-right">Preview</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {queueItems.map((q) => {
                        const checked = selectedQueueIds.has(q.id);
                        return (
                          <tr key={q.id} className="hover:bg-slate-50/80">
                            <td className="py-2 px-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = new Set(selectedQueueIds);
                                  if (e.target.checked) next.add(q.id);
                                  else next.delete(q.id);
                                  setSelectedQueueIds(next);
                                }}
                              />
                            </td>
                            <td className="py-2 px-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  q.status === "sent"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : q.status === "failed"
                                    ? "bg-rose-100 text-rose-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {q.status}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-slate-600 whitespace-nowrap">
                              {new Date(q.created_at).toLocaleString()}
                            </td>
                            <td className="py-2 px-2 text-slate-700 max-w-xs truncate">
                              <div>To: {q.to_email || "—"}</div>
                              {(q.cc?.length > 0 || q.bcc?.length > 0) && (
                                <div className="text-[10px] text-slate-500">
                                  {q.cc?.length > 0 ? `CC: ${q.cc.length} ` : ""}
                                  {q.bcc?.length > 0 ? `BCC: ${q.bcc.length}` : ""}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-2 font-semibold text-slate-900 max-w-sm truncate">
                              {q.subject}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <button
                                type="button"
                                onClick={() => setPreviewQueueItem(q)}
                                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Preview</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {queueItems.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-500">
                            No emails in the queue.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Create Template */}
          <form
            onSubmit={handleCreate}
            className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
          >
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-700" />
              Create Email Template
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Template Name
                </label>
                <input
                  type="text"
                  required
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g. Sherullah Sign-Up Confirmation"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Trigger Type
                </label>
                <select
                  value={triggerType}
                  onChange={(e) => setTriggerType(e.target.value as EmailTriggerType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(TRIGGER_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Subject Template
              </label>
              <input
                type="text"
                required
                value={subjectTemplate}
                onChange={(e) => setSubjectTemplate(e.target.value)}
                placeholder="e.g. Upcoming Miqaat: {{event_title}}"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Body Template
              </label>
              <textarea
                rows={5}
                required
                value={bodyTemplate}
                onChange={(e) => setBodyTemplate(e.target.value)}
                placeholder="Baad Salaam il jameel..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {PLACEHOLDERS.map((ph) => (
                  <span
                    key={ph}
                    className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono"
                  >
                    {ph}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                />
                <span className="font-semibold text-slate-700">
                  Set as Default for this Trigger
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span className="font-semibold text-slate-700">Active</span>
              </label>
            </div>

            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>Save Template</span>
            </button>
          </form>

          {/* Existing Templates */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h2 className="font-bold text-slate-900">Saved Email Templates</h2>
            <div className="divide-y divide-slate-100">
              {templates.map((t) => (
                <div
                  key={t.id}
                  className="py-3 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">
                        {t.template_name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        {TRIGGER_LABELS[t.trigger_type] || t.trigger_type}
                      </span>
                      {t.is_default && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                          Default
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          t.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {t.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 font-medium truncate">
                      Subject: {t.subject_template}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewing(t)}
                      title="Display Template"
                      className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(t)}
                      title="Edit Template"
                      className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(t.id)}
                      title="Delete Template"
                      className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {templates.length === 0 && (
                <p className="text-xs text-slate-500 py-4">
                  No email templates found. Run migration 007 or create one above.
                </p>
              )}
            </div>
          </div>
            </>
          )}
        </div>
      )}

      {/* Queued Email Preview Modal */}
      {previewQueueItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900 text-sm">
                Queued Email Preview
              </h2>
              <button
                type="button"
                onClick={() => setPreviewQueueItem(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>
                <span className="font-semibold text-slate-500">Subject:</span>{" "}
                <span className="font-bold text-slate-900">{previewQueueItem.subject}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-500">Original To:</span>{" "}
                <span className="text-slate-800">{previewQueueItem.to_email || "—"}</span>
              </div>
              {previewQueueItem.cc?.length > 0 && (
                <div>
                  <span className="font-semibold text-slate-500">Original CC:</span>{" "}
                  <span className="text-slate-800">
                    {previewQueueItem.cc.map((r) => r.email).join(", ")}
                  </span>
                </div>
              )}
              {previewQueueItem.bcc?.length > 0 && (
                <div>
                  <span className="font-semibold text-slate-500">Original BCC:</span>{" "}
                  <span className="text-slate-800">
                    {previewQueueItem.bcc.map((r) => r.email).join(", ")}
                  </span>
                </div>
              )}
              {previewQueueItem.sent_to_override && (
                <div className="text-emerald-800 font-semibold">
                  Sent via Queue Redirect to: {previewQueueItem.sent_to_override}
                </div>
              )}
              {previewQueueItem.error_message && (
                <div className="text-rose-700 font-semibold">
                  Error: {previewQueueItem.error_message}
                </div>
              )}
            </div>
            <iframe
              title="Queued email HTML preview"
              sandbox=""
              srcDoc={previewQueueItem.html_content}
              className="w-full h-96 rounded-lg border border-slate-200 bg-white"
            />
            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPreviewQueueItem(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Display Modal */}
      {viewing && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">{viewing.template_name}</h2>
              <button
                type="button"
                onClick={() => setViewing(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                {TRIGGER_LABELS[viewing.trigger_type] || viewing.trigger_type}
              </span>
              {viewing.is_default && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">
                  Default
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full font-semibold ${
                  viewing.is_active
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {viewing.is_active ? "Active" : "Inactive"}
              </span>
            </div>
            <div>
              <span className="block text-xs font-semibold text-slate-500 mb-1">
                Subject Template
              </span>
              <div className="text-sm font-medium text-slate-900 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
                {viewing.subject_template}
              </div>
            </div>
            <div>
              <span className="block text-xs font-semibold text-slate-500 mb-1">
                Body Template
              </span>
              <pre className="text-xs font-mono text-slate-800 bg-slate-50 p-3 rounded-lg border border-slate-200 whitespace-pre-wrap max-h-80 overflow-y-auto">
                {viewing.body_template}
              </pre>
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl shadow-xl max-w-xl w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">Edit Email Template</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Template Name
                </label>
                <input
                  type="text"
                  required
                  value={editing.template_name}
                  onChange={(e) =>
                    setEditing({ ...editing, template_name: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Trigger Type
                </label>
                <select
                  value={editing.trigger_type}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      trigger_type: e.target.value as EmailTriggerType,
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(TRIGGER_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Subject Template
              </label>
              <input
                type="text"
                required
                value={editing.subject_template}
                onChange={(e) =>
                  setEditing({ ...editing, subject_template: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Body Template
              </label>
              <textarea
                rows={7}
                required
                value={editing.body_template}
                onChange={(e) =>
                  setEditing({ ...editing, body_template: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap gap-6 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.is_default}
                  onChange={(e) =>
                    setEditing({ ...editing, is_default: e.target.checked })
                  }
                />
                <span className="font-semibold text-slate-700">
                  Default for Trigger
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.is_active}
                  onChange={(e) =>
                    setEditing({ ...editing, is_active: e.target.checked })
                  }
                />
                <span className="font-semibold text-slate-700">Active</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </PortalShell>
  );
}
