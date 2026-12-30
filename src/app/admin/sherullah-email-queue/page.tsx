"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  Eye,
  Mail,
  RefreshCw,
  Save,
  Send,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { requestConfirm, showToast } from "@/lib/ui-feedback";

interface EmailRecipient {
  email: string;
  name?: string;
}

interface QueueItem {
  id: string;
  to_email: string | null;
  to_name: string | null;
  cc: EmailRecipient[];
  bcc: EmailRecipient[];
  subject: string;
  html_content: string;
  status: "queued" | "sent" | "failed";
  sent_to_override: string | null;
  error_message: string | null;
  created_at: string;
  sent_at: string | null;
}

export default function AdminSherullahEmailQueuePage() {
  const [mode, setMode] = useState<"send" | "queue">("send");
  const [adminRedirectTo, setAdminRedirectTo] = useState("");
  const [redirectInput, setRedirectInput] = useState("");
  const [globalRedirectTo, setGlobalRedirectTo] = useState("");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewItem, setPreviewItem] = useState<QueueItem | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/sherullah-email-queue");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load email queue");
      }
      setMode(data.mode === "queue" ? "queue" : "send");
      setAdminRedirectTo(data.adminRedirectTo || "");
      setRedirectInput(data.adminRedirectTo || "");
      setGlobalRedirectTo(data.globalRedirectTo || "");
      setItems(data.items || []);
      setMigrationPending(Boolean(data.migrationPending));
      if (data.migrationPending && data.error) {
        setError(data.error);
      }
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load email queue");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const sendableItems = useMemo(
    () => items.filter((i) => i.status === "queued" || i.status === "failed"),
    [items]
  );

  const allSelected =
    items.length > 0 && items.every((i) => selectedIds.has(i.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/sherullah-email-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_redirect",
          redirect_to: redirectInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save redirect email");
      setAdminRedirectTo(data.adminRedirectTo || "");
      const msg = data.adminRedirectTo
        ? `Saved your redirect email: ${data.adminRedirectTo}`
        : "Cleared your custom redirect email (will use global redirect if set).";
      setNotice(msg);
      showToast(msg, "success");
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Save failed";
      setError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (
    action: "send_selected" | "send_all" | "delete_selected" | "delete_all"
  ) => {
    if (action === "delete_all" || action === "delete_selected") {
      const confirmed = await requestConfirm({
        title:
          action === "delete_all"
            ? "Delete All Queued Emails?"
            : `Delete ${selectedIds.size} Selected Email(s)?`,
        message:
          action === "delete_all"
            ? "This will permanently remove all Sherullah emails in your queue."
            : "This will permanently remove the selected email(s) from your queue.",
        confirmLabel:
          action === "delete_all" ? "Delete All" : `Delete (${selectedIds.size})`,
        variant: "danger",
      });
      if (!confirmed) return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/sherullah-email-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ids: Array.from(selectedIds),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");

      if (action === "send_selected" || action === "send_all") {
        const msg = `Sent ${data.sentCount || 0} email(s)${
          data.failedCount ? `, ${data.failedCount} failed` : ""
        }.`;
        setNotice(msg);
        showToast(msg, data.failedCount ? "info" : "success");
      } else {
        setNotice("Deleted queued email(s).");
        showToast("Deleted queued email(s).", "success");
      }
      await loadQueue();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Action failed";
      setError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PortalShell>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Mail className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Sherullah Email Queue
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Preview, send, or delete Sherullah emails queued by your account.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                mode === "queue"
                  ? "bg-amber-50 text-amber-800 border-amber-300"
                  : "bg-emerald-50 text-emerald-800 border-emerald-300"
              }`}
              title="Global delivery mode is controlled by Super Admin"
            >
              Global Mode: {mode === "queue" ? "Queue (Preview)" : "Live Send"}
            </span>
            <button
              type="button"
              onClick={() => void loadQueue()}
              disabled={loading || busy}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {migrationPending && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-xs">
            Database migration <code>034_email_queue_event_and_creator.sql</code> has
            not been applied yet. Run it in Supabase SQL Editor to enable
            Admin-scoped Sherullah email queuing.
          </div>
        )}

        {/* Admin Redirect Email Setting */}
        <form
          onSubmit={handleSaveRedirect}
          className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <label
              htmlFor="admin-redirect-email"
              className="text-sm font-semibold text-slate-800"
            >
              My Queue Redirect Email (for Queue Mode)
            </label>
            <span className="text-xs text-slate-500">
              Global fallback: {globalRedirectTo || "Not set"} · Delivery mode is
              managed by Super Admin
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="admin-redirect-email"
              type="email"
              value={redirectInput}
              onChange={(e) => setRedirectInput(e.target.value)}
              placeholder={
                globalRedirectTo
                  ? `Optional override (defaults to ${globalRedirectTo})`
                  : "Enter redirect email for your queued sends"
              }
              className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <button
              type="submit"
              disabled={busy || redirectInput.trim() === adminRedirectTo}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Save className="w-4 h-4" />
              <span>Save Redirect</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm">
            {error}
          </div>
        )}
        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-sm">
            {notice}
          </div>
        )}

        {/* Toolbar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleSelectAll}
            disabled={items.length === 0}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {allSelected ? (
              <CheckSquare className="w-4 h-4 text-emerald-700" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
            <span>
              {allSelected ? "Deselect All" : "Select All"} ({items.length})
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || selectedIds.size === 0}
              onClick={() => void handleAction("send_selected")}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Selected ({selectedIds.size})</span>
            </button>
            <button
              type="button"
              disabled={busy || sendableItems.length === 0}
              onClick={() => void handleAction("send_all")}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-emerald-950 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send All ({sendableItems.length})</span>
            </button>
            <button
              type="button"
              disabled={busy || selectedIds.size === 0}
              onClick={() => void handleAction("delete_selected")}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Selected</span>
            </button>
            <button
              type="button"
              disabled={busy || items.length === 0}
              onClick={() => void handleAction("delete_all")}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete All</span>
            </button>
          </div>
        </div>

        {/* Queue Items */}
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Loading Sherullah email queue...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-1">
            <div className="text-sm font-semibold text-slate-700">
              No Sherullah emails in your queue
            </div>
            <p className="text-xs text-slate-500">
              When Global Delivery Mode is set to Queue and you trigger Sherullah
              emails, they will appear here for review.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const checked = selectedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className={`bg-white rounded-xl border p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    checked ? "border-emerald-500 ring-1 ring-emerald-500" : "border-slate-200"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleItem(item.id)}
                      aria-label={`Select email ${item.subject}`}
                      className="mt-0.5 p-1 text-slate-500 hover:text-emerald-700 shrink-0"
                    >
                      {checked ? (
                        <CheckSquare className="w-5 h-5 text-emerald-700" />
                      ) : (
                        <Square className="w-5 h-5" />
                      )}
                    </button>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase ${
                            item.status === "sent"
                              ? "bg-emerald-100 text-emerald-800"
                              : item.status === "failed"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {item.status}
                        </span>
                        <span className="text-xs text-slate-500">
                          {new Date(item.created_at).toLocaleString()}
                        </span>
                      </div>

                      <div className="font-semibold text-sm text-slate-900 break-words">
                        {item.subject}
                      </div>

                      <div className="text-xs text-slate-600 break-all">
                        <strong>To:</strong>{" "}
                        {item.to_email
                          ? item.to_name && item.to_name !== item.to_email
                            ? `${item.to_name} <${item.to_email}>`
                            : item.to_email
                          : `BCC (${item.bcc?.length || 0} recipient(s))`}
                        {item.sent_to_override && (
                          <span className="ml-2 text-emerald-700 font-medium">
                            → Redirected to {item.sent_to_override}
                          </span>
                        )}
                      </div>

                      {item.error_message && (
                        <div className="text-xs text-rose-700">
                          Error: {item.error_message}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview Modal */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-emerald-950 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-amber-300 font-semibold uppercase">
                  Email Preview
                </div>
                <div className="text-sm font-bold truncate">{previewItem.subject}</div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close Preview"
                className="p-1.5 rounded-lg hover:bg-emerald-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 text-xs text-slate-600 space-y-1 bg-slate-50">
              <div>
                <strong>To:</strong> {previewItem.to_email || "—"}
              </div>
              {previewItem.cc?.length > 0 && (
                <div>
                  <strong>CC:</strong>{" "}
                  {previewItem.cc.map((c) => c.email).join(", ")}
                </div>
              )}
              {previewItem.bcc?.length > 0 && (
                <div>
                  <strong>BCC:</strong>{" "}
                  {previewItem.bcc.map((b) => b.email).join(", ")}
                </div>
              )}
            </div>

            <iframe
              title="Email Preview"
              srcDoc={previewItem.html_content}
              sandbox=""
              className="w-full min-h-[380px] flex-1 border-0 bg-white"
            />
          </div>
        </div>
      )}
    </PortalShell>
  );
}
