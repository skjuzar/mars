"use client";

import { useEffect, useState } from "react";
import { Edit, Eye, Mail, Plus, Save, Trash2, X } from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import type { EmailTemplate, EmailTriggerType, UserRole } from "@/types/database";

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

  const loadTemplates = () => {
    fetch("/api/super-admin/email-templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d) => setTemplates(d.templates || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadTemplates();
  }, []);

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
    if (!confirm("Delete this email template?")) return;
    await fetch(`/api/super-admin/email-templates?id=${id}`, { method: "DELETE" });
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
          <div className="flex items-center gap-2">
            <Mail className="w-6 h-6 text-emerald-700" />
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Super Admin: Email Templates
              </h1>
              <p className="text-sm text-slate-600">
                Maintain default and event-override email templates for the Miqaat
                Management Portal.
              </p>
            </div>
          </div>

          {msg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
              {msg}
            </div>
          )}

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
