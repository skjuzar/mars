"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import type { UserRole } from "@/types/database";

interface AuditLogRow {
  id: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string | null;
  event_id?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export default function SuperAdminAuditLogsPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [retentionDays, setRetentionDays] = useState(30);
  const [expiredDeletedEventCount, setExpiredDeletedEventCount] = useState(0);
  const [expiredLogCount, setExpiredLogCount] = useState(0);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );
  const [inspecting, setInspecting] = useState<AuditLogRow | null>(null);
  const [initialPurgeOpen, setInitialPurgeOpen] = useState(false);
  const [initialPurgeConfirm, setInitialPurgeConfirm] = useState("");

  const loadLogs = () => {
    fetch("/api/super-admin/audit-logs")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setLogs(d.logs || []);
        if (typeof d.retentionDays === "number") setRetentionDays(d.retentionDays);
        setExpiredDeletedEventCount(d.expiredDeletedEventCount || 0);
        setExpiredLogCount(d.expiredLogCount || 0);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const distinctActions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action))).sort(),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== "all" && l.action !== actionFilter) return false;
      if (!q) return true;
      return (
        l.actor_email.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.target_type.toLowerCase().includes(q) ||
        (l.target_id || "").toLowerCase().includes(q) ||
        (l.event_id || "").toLowerCase().includes(q) ||
        JSON.stringify(l.details || {}).toLowerCase().includes(q)
      );
    });
  }, [logs, search, actionFilter]);

  const handlePurgeExpired = async () => {
    const confirmed = await requestConfirm({
      title: "Purge Expired Audit Logs?",
      message: `Purge ${expiredLogCount} audit log(s) across ${expiredDeletedEventCount} event(s) deleted more than ${retentionDays} day(s) ago?`,
      confirmLabel: "Purge Logs",
      variant: "danger",
    });
    if (!confirmed) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/super-admin/audit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "purge_expired" }),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg({ type: "error", text: d.error || "Purge failed." });
      } else {
        setMsg({
          type: "success",
          text: `Purged ${d.purgedRowCount ?? 0} expired log(s) from ${d.purgedEventCount ?? 0} deleted event(s).`,
        });
        loadLogs();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleInitialPurge = async () => {
    if (initialPurgeConfirm.trim() !== "PURGE") return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/super-admin/audit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "initial_purge",
          confirmation: initialPurgeConfirm.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg({ type: "error", text: d.error || "Initial purge failed." });
      } else {
        setMsg({
          type: "success",
          text: "Pre-go-live Initial Audit Log Purge completed. Database audit logs reset cleanly.",
        });
        setInitialPurgeOpen(false);
        setInitialPurgeConfirm("");
        loadLogs();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <PortalShell wide onContextLoaded={(ctx) => setRole(ctx.role)}>
      {role && role !== "super_admin" ? (
        <div className="bg-white rounded-xl border border-rose-200 p-6 text-sm text-rose-700">
          Access Denied: Super Admin role required.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-6 h-6 text-emerald-700" />
              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  Super Admin: Audit Logs
                </h1>
                <p className="text-sm text-slate-600">
                  Review administrative actions. Deleted-event logs are retained for{" "}
                  <strong>{retentionDays}</strong> day(s) after event deletion.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={loadLogs}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                disabled={busy || expiredLogCount === 0}
                onClick={handlePurgeExpired}
                className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  Purge Expired Deleted-Event Logs ({expiredLogCount})
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setInitialPurgeConfirm("");
                  setInitialPurgeOpen(true);
                }}
                className="px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Initial Purge All Audit Logs</span>
              </button>
            </div>
          </div>

          {msg && (
            <div
              role="alert"
              className={`p-3 rounded-xl text-xs font-medium border ${
                msg.type === "error"
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              {msg.text}
            </div>
          )}

          {/* Filters */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search actor email, action, target ID, event ID, details..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Actions ({logs.length})</option>
              {distinctActions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          {/* Audit Logs Table */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-2">Timestamp</th>
                  <th className="py-2 px-2">Actor</th>
                  <th className="py-2 px-2">Action</th>
                  <th className="py-2 px-2">Target</th>
                  <th className="py-2 px-2">Event ID</th>
                  <th className="py-2 px-2 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/80">
                    <td className="py-2 px-2 text-slate-600 whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="py-2 px-2 font-medium text-slate-900">
                      {l.actor_email}
                    </td>
                    <td className="py-2 px-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px] font-semibold">
                        {l.action}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-slate-700">
                      <span>{l.target_type}</span>
                      {l.target_id ? (
                        <span className="text-slate-500 ml-1 font-mono text-[11px]">
                          ({l.target_id})
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 px-2 font-mono text-[11px] text-slate-500">
                      {l.event_id ? l.event_id.slice(0, 8) + "…" : "—"}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <button
                        type="button"
                        onClick={() => setInspecting(l)}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredLogs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No audit logs found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {inspecting && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900 text-sm">
                Audit Log Details ({inspecting.action})
              </h2>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-1 text-slate-700">
              <div>
                <strong>Timestamp:</strong>{" "}
                {new Date(inspecting.created_at).toLocaleString()}
              </div>
              <div>
                <strong>Actor:</strong> {inspecting.actor_email}
              </div>
              <div>
                <strong>Target:</strong> {inspecting.target_type}{" "}
                {inspecting.target_id ? `(${inspecting.target_id})` : ""}
              </div>
              {inspecting.event_id && (
                <div>
                  <strong>Event ID:</strong>{" "}
                  <span className="font-mono">{inspecting.event_id}</span>
                </div>
              )}
            </div>
            <pre className="text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-80 overflow-y-auto whitespace-pre-wrap">
              {JSON.stringify(inspecting.details || {}, null, 2)}
            </pre>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Go-Live Initial Purge Confirmation Modal */}
      {initialPurgeOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-rose-800 text-sm">
                Initial Purge All Audit Logs (Pre-Go-Live)
              </h2>
              <button
                type="button"
                onClick={() => setInitialPurgeOpen(false)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-700">
              This will permanently delete <strong>all existing audit log entries</strong>{" "}
              so you can go live with a fresh audit trail. Members, Events, Seat
              Masters, Rules, Email Templates, and API Keys are <strong>not</strong>{" "}
              affected.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Type <code>PURGE</code> to confirm:
              </label>
              <input
                type="text"
                value={initialPurgeConfirm}
                onChange={(e) => setInitialPurgeConfirm(e.target.value)}
                placeholder="PURGE"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInitialPurgeOpen(false)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || initialPurgeConfirm.trim() !== "PURGE"}
                onClick={handleInitialPurge}
                className="px-4 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-sm font-semibold disabled:opacity-40"
              >
                {busy ? "Purging..." : "Confirm Initial Purge"}
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
