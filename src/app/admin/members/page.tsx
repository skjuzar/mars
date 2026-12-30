"use client";

import { useEffect, useState } from "react";
import { ColumnDef } from "@tanstack/react-table";
import {
  AlertTriangle,
  Check,
  Edit,
  Eye,
  FileSpreadsheet,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { PortalShell, type FamilyContextState } from "@/components/PortalShell";
import { DataTable } from "@/components/DataTable";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import { ADMIN_PERMISSION_DEFS } from "@/lib/permissions";
import {
  MAX_IMPORT_FILE_MB,
  parseExcelFileClient,
  type ParsedExcelMember,
} from "@/lib/excel-member-import";
import type { MemberProfile, UserRole } from "@/types/database";

function getDefaultContact(member: MemberProfile, type: "email" | "phone"): string {
  const contacts = member.contacts || [];
  return (
    contacts.find((c) => c.contact_type === type && c.is_default)?.contact_value ||
    contacts.find((c) => c.contact_type === type)?.contact_value ||
    "—"
  );
}

export default function AdminMembersPage() {
  const [ctx, setCtx] = useState<FamilyContextState | null>(null);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [editing, setEditing] = useState<
    (MemberProfile & { default_email: string; default_phone: string }) | null
  >(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [originalHofId, setOriginalHofId] = useState<string>("");
  const [hofConfirmOpen, setHofConfirmOpen] = useState(false);
  const [viewing, setViewing] = useState<MemberProfile | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [parsedImportPayload, setParsedImportPayload] = useState<{
    rows: ParsedExcelMember[];
    skippedRows: number;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importMsg, setImportMsg] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);
  const [deltaPreview, setDeltaPreview] = useState<{
    totalRows: number;
    skippedRows: number;
    inserts: Array<{ its_number: string; name: string; hof_id: string }>;
    updates: Array<{
      its_number: string;
      name: string;
      changes: Array<{ field: string; oldVal: string; newVal: string }>;
    }>;
    unchangedCount: number;
    missingFromExcel: Array<{ its_number: string; name: string; role: string }>;
  } | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [avScanEnabled, setAvScanEnabled] = useState(false);
  const [purgeConfirmText, setPurgeConfirmText] = useState("");
  const [purgeBusy, setPurgeBusy] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);
  const [pendingSignups, setPendingSignups] = useState<
    Array<{
      id: string;
      email: string;
      its_number: string;
      created_at: string;
      is_guest?: boolean;
      first_name?: string | null;
      middle_name?: string | null;
      last_name?: string | null;
      hof_id?: string | null;
      phone?: string | null;
      yob?: number | null;
      chair?: boolean;
      member?: {
        first_name: string;
        middle_name?: string | null;
        last_name: string;
        hof_id: string;
      };
    }>
  >([]);

  const loadMembers = () => {
    fetch("/api/admin/members")
      .then((r) => r.json())
      .then((d) => setMembers(d.members || []))
      .catch(() => {});
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setAvScanEnabled(d.import_av_scan_enabled === true);
      })
      .catch(() => {});
  };

  const scanAndParseImportFile = async (file: File) => {
    if (avScanEnabled) {
      const scanFd = new FormData();
      scanFd.append("file", file);
      const scanRes = await fetch("/api/admin/members/scan-file", {
        method: "POST",
        body: scanFd,
      });
      const scanData = await scanRes.json();
      if (!scanRes.ok || scanData.clean !== true) {
        throw new Error(
          scanData.error || "File failed antivirus scan and cannot be parsed."
        );
      }
    }
    return parseExcelFileClient(file);
  };

  const loadPending = () => {
    fetch("/api/super-admin/pending-signups")
      .then((r) => (r.ok ? r.json() : { pending: [] }))
      .then((d) => setPendingSignups(d.pending || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadMembers();
    loadPending();
  }, []);

  const handlePendingAction = async (id: string, action: "approve" | "reject") => {
    await fetch("/api/super-admin/pending-signups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    loadPending();
    loadMembers();
  };

  const handleDelete = async (itsNumber: string) => {
    const confirmed = await requestConfirm({
      title: "Delete Member?",
      message: `Are you sure you want to permanently delete member ITS ${itsNumber}?`,
      confirmLabel: "Delete Member",
      variant: "danger",
    });
    if (!confirmed) return;
    await fetch(`/api/admin/members?itsNumber=${itsNumber}`, { method: "DELETE" });
    showToast(`Member ITS ${itsNumber} deleted.`, "success");
    loadMembers();
  };

  const performSaveEdit = async () => {
    if (!editing) return;
    setEditError(null);
    const res = await fetch("/api/admin/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing),
    });
    const d = await res.json();
    if (!res.ok) {
      setEditError(d.error || "Failed to update member");
      return;
    }
    setHofConfirmOpen(false);
    setEditing(null);
    loadMembers();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const newHof = editing.hof_id.trim();
    if (newHof !== originalHofId.trim()) {
      setHofConfirmOpen(true);
      return;
    }
    await performSaveEdit();
  };

  const columns: ColumnDef<MemberProfile>[] = [
    {
      id: "name",
      header: "Name",
      accessorFn: (r) =>
        [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(" "),
    },
    { id: "age", header: "Age", accessorKey: "age" },
    {
      id: "email",
      header: "Email",
      accessorFn: (r) => getDefaultContact(r, "email") || "—",
    },
    {
      id: "phone",
      header: "Phone",
      accessorFn: (r) => getDefaultContact(r, "phone") || "—",
      cell: ({ getValue }) => {
        const val = String(getValue() || "—");
        const digits = val.replace(/[^+\d]/g, "");
        if (!digits || val === "—") {
          return <span>—</span>;
        }
        return (
          <a
            href={`tel:${digits}`}
            className="text-emerald-700 hover:text-emerald-900 hover:underline font-medium"
          >
            {val}
          </a>
        );
      },
    },
    {
      id: "chair",
      header: "Chair",
      accessorFn: (r) => (r.chair ? "Yes" : "No"),
    },
    {
      id: "guest",
      header: "Guest",
      accessorFn: (r) => (r.guest ? "Yes" : "No"),
    },
    ...(ctx?.role === "super_admin"
      ? [
          {
            id: "role",
            header: "Role",
            accessorFn: (r: MemberProfile) =>
              r.role === "admin" && r.admin_access_mode === "custom"
                ? `admin (custom: ${(r.admin_permissions || []).length})`
                : r.role,
          },
        ]
      : []),
    { id: "its_number", header: "ITS #", accessorKey: "its_number" },
    { id: "hof_id", header: "HOF ID", accessorKey: "hof_id" },
    {
      id: "actions",
      header: "Actions",
      enableColumnFilter: false,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewing(row.original)}
            title="Display Member"
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
          >
            <Eye className="w-4 h-4" />
          </button>
          {ctx?.role === "super_admin" && (
            <>
              <button
                type="button"
                onClick={() => {
                  const em = getDefaultContact(row.original, "email");
                  const ph = getDefaultContact(row.original, "phone");
                  setEditError(null);
                  setOriginalHofId(row.original.hof_id);
                  setHofConfirmOpen(false);
                  setEditing({
                    ...row.original,
                    admin_access_mode: row.original.admin_access_mode || "full",
                    admin_permissions: row.original.admin_permissions || [],
                    default_email: em === "—" ? "" : em,
                    default_phone: ph === "—" ? "" : ph,
                  });
                }}
                title="Edit Member"
                className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
              >
                <Edit className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(row.original.its_number)}
                title="Delete Member"
                className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <PortalShell onContextLoaded={setCtx}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Admin: Member Directory
            </h1>
            <p className="text-sm text-slate-600">
              Multi-column filter &amp; sort with in-row Update and Delete actions.
            </p>
          </div>
          {ctx?.role === "super_admin" && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportOpen(true);
                  setImportFile(null);
                  setDeltaPreview(null);
                  setImportMsg(null);
                }}
                className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Import / Refresh Excel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPurgeOpen(true);
                  setPurgeConfirmText("");
                }}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <AlertTriangle className="w-4 h-4" />
                <span>Purge / Initialize</span>
              </button>
            </div>
          )}
        </div>

        {actionBanner && (
          <div
            role="alert"
            className={`p-3 rounded-xl text-xs font-medium border ${
              actionBanner.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-emerald-50 border-emerald-200 text-emerald-900"
            }`}
          >
            {actionBanner.text}
          </div>
        )}

        {ctx?.role === "super_admin" && pendingSignups.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
            <h2 className="font-bold text-amber-950 text-sm">
              Pending Sign-Up Approvals ({pendingSignups.length})
            </h2>
            <div className="space-y-2">
              {pendingSignups.map((p) => (
                <div
                  key={p.id}
                  className="bg-white rounded-lg border border-amber-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">
                        {p.member
                          ? [p.member.first_name, p.member.middle_name, p.member.last_name]
                              .filter(Boolean)
                              .join(" ")
                          : p.is_guest
                          ? [p.first_name, p.middle_name, p.last_name]
                              .filter(Boolean)
                              .join(" ")
                          : `ITS ${p.its_number}`}
                      </span>
                      {p.is_guest && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold uppercase">
                          Guest
                        </span>
                      )}
                      <span className="text-slate-500">
                        (ITS: {p.its_number}
                        {p.member?.hof_id || p.hof_id
                          ? ` • HOF: ${p.member?.hof_id || p.hof_id}`
                          : ""}
                        {p.is_guest && p.yob ? ` • YOB: ${p.yob}` : ""}
                        {p.is_guest ? ` • Chair: ${p.chair ? "Y" : "N"}` : ""})
                      </span>
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      Email: <span className="font-medium">{p.email}</span>
                      {p.phone ? (
                        <>
                          {" "}
                          &bull; Phone: <span className="font-medium">{p.phone}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePendingAction(p.id, "approve")}
                      className="px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-semibold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePendingAction(p.id, "reject")}
                      className="px-3 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <DataTable
          columns={columns}
          data={members}
          defaultPageSize={50}
          preferenceKey="admin_members"
          pinnedColumns={["actions"]}
          defaultHiddenColumns={["its_number", "hof_id"]}
          searchPlaceholder="Search by ITS, HOF ID, name, city..."
        />
      </div>

      {/* HOF ID Validation Confirmation Modal */}
      {editing && hofConfirmOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-slate-900 text-sm">
                Validate New HOF ID: {editing.hof_id.trim()}
              </h3>
              <button
                type="button"
                onClick={() => setHofConfirmOpen(false)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-700">
              You are changing <strong>{editing.first_name} {editing.last_name}</strong>&apos;s
              HOF ID from <strong>{originalHofId}</strong> to{" "}
              <strong>{editing.hof_id.trim()}</strong>. Existing members with HOF ID{" "}
              <strong>{editing.hof_id.trim()}</strong>:
            </p>
            {(() => {
              const newHof = editing.hof_id.trim();
              const matchingMembers = members.filter(
                (m) => m.hof_id === newHof && m.its_number !== editing.its_number
              );
              if (matchingMembers.length === 0) {
                return (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    No existing members currently have HOF ID <strong>{newHof}</strong>.
                    Saving will create/assign a new HOF group.
                  </div>
                );
              }
              return (
                <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {matchingMembers.map((m) => (
                    <div
                      key={m.its_number}
                      className="px-3 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">
                          {[m.first_name, m.middle_name, m.last_name]
                            .filter(Boolean)
                            .join(" ")}
                        </span>
                        <span className="text-slate-500 ml-2">
                          ITS: {m.its_number} &bull; YOB: {m.yob}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold uppercase">
                        {m.role}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setHofConfirmOpen(false)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={performSaveEdit}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
              >
                Confirm &amp; Save
              </button>
            </div>
          </div>
        </div>
      )}

      {viewing && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">
                Member Details (ITS: {viewing.its_number})
              </h2>
              <button
                type="button"
                onClick={() => setViewing(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2">
                <span className="text-xs text-slate-500 block">Name</span>
                <span className="font-semibold text-base text-slate-900">
                  {viewing.first_name} {viewing.middle_name ? `${viewing.middle_name} ` : ""}
                  {viewing.last_name}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">ITS ID</span>
                <span className="font-semibold">{viewing.its_number}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">HOF ID</span>
                <span className="font-semibold">{viewing.hof_id}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">YOB / Age</span>
                <span className="font-semibold">
                  {viewing.yob} ({viewing.age} yrs)
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Organization</span>
                <span className="font-semibold">{viewing.org || "—"}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">City</span>
                <span className="font-semibold">{viewing.city || "—"}</span>
              </div>
              {ctx?.role === "super_admin" && (
                <div>
                  <span className="text-xs text-slate-500 block">Role</span>
                  <span className="font-semibold">{viewing.role}</span>
                </div>
              )}
              <div>
                <span className="text-xs text-slate-500 block">Chair Seating</span>
                <span className="font-semibold">{viewing.chair ? "Yes" : "No"}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">VIP / Guest</span>
                <span className="font-semibold">
                  {viewing.is_vip ? "Yes" : "No"} / {viewing.guest ? "Yes" : "No"}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Default Email</span>
                <span className="font-semibold break-all">
                  {getDefaultContact(viewing, "email")}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Default Phone</span>
                <span className="font-semibold">
                  {getDefaultContact(viewing, "phone")}
                </span>
              </div>
            </div>
            <div className="flex justify-end pt-2">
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

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">
                Edit Member (ITS: {editing.its_number})
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {editError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs text-slate-600 mb-1">First Name</label>
                <input
                  type="text"
                  value={editing.first_name}
                  onChange={(e) =>
                    setEditing({ ...editing, first_name: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Last Name</label>
                <input
                  type="text"
                  value={editing.last_name}
                  onChange={(e) =>
                    setEditing({ ...editing, last_name: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <span className="block text-xs text-slate-500 mb-1">ITS ID</span>
                <span className="block px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-semibold text-xs">
                  {editing.its_number}
                </span>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">HOF ID</label>
                <input
                  type="text"
                  required
                  value={editing.hof_id}
                  onChange={(e) =>
                    setEditing({ ...editing, hof_id: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Title</label>
                <select
                  value={editing.title || ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      title: e.target.value ? e.target.value : null,
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">None</option>
                  <option value="s">s (Shaikh)</option>
                  <option value="m">m (Mulla)</option>
                  <option value="bn">bn</option>
                  {editing.title &&
                    !["s", "m", "bn"].includes(editing.title) && (
                      <option value={editing.title}>{editing.title}</option>
                    )}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">YOB</label>
                <input
                  type="number"
                  value={editing.yob}
                  onChange={(e) =>
                    setEditing({ ...editing, yob: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Role</label>
                <select
                  value={editing.role}
                  onChange={(e) =>
                    setEditing({ ...editing, role: e.target.value as UserRole })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              {editing.role === "admin" && (
                <div className="col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Admin Access Mode
                    </span>
                    <div className="flex items-center gap-3 text-xs">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="admin_access_mode"
                          checked={(editing.admin_access_mode || "full") === "full"}
                          onChange={() =>
                            setEditing({ ...editing, admin_access_mode: "full" })
                          }
                        />
                        <span className="font-medium">Full Admin</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="admin_access_mode"
                          checked={editing.admin_access_mode === "custom"}
                          onChange={() =>
                            setEditing({ ...editing, admin_access_mode: "custom" })
                          }
                        />
                        <span className="font-medium">Custom / Granular</span>
                      </label>
                    </div>
                  </div>

                  {editing.admin_access_mode === "custom" && (
                    <div className="space-y-2 pt-1 border-t border-slate-200">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          Select allowed functions &amp; KPIs (empty = Member-only):
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                admin_permissions: ADMIN_PERMISSION_DEFS.map(
                                  (p) => p.key
                                ),
                              })
                            }
                            className="text-emerald-700 hover:underline font-semibold"
                          >
                            Select All
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({ ...editing, admin_permissions: [] })
                            }
                            className="text-slate-600 hover:underline font-semibold"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                        {ADMIN_PERMISSION_DEFS.map((perm) => {
                          const currentPerms = editing.admin_permissions || [];
                          const checked = currentPerms.includes(perm.key);
                          return (
                            <label
                              key={perm.key}
                              className="flex items-center gap-2 text-xs text-slate-700 bg-white px-2 py-1.5 rounded border border-slate-200 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? currentPerms.filter((p) => p !== perm.key)
                                    : [...currentPerms, perm.key];
                                  setEditing({
                                    ...editing,
                                    admin_permissions: next,
                                  });
                                }}
                              />
                              <span className="truncate">{perm.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Default Email
                </label>
                <input
                  type="email"
                  value={editing.default_email}
                  onChange={(e) =>
                    setEditing({ ...editing, default_email: e.target.value })
                  }
                  placeholder="member@example.com"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Default Phone
                </label>
                <input
                  type="tel"
                  value={editing.default_phone}
                  onChange={(e) =>
                    setEditing({ ...editing, default_phone: e.target.value })
                  }
                  placeholder="(510) 555-1234"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>

            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editing.chair}
                  onChange={(e) => setEditing({ ...editing, chair: e.target.checked })}
                />
                <span>Chair Seating</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editing.is_vip}
                  onChange={(e) => setEditing({ ...editing, is_vip: e.target.checked })}
                />
                <span>VIP Member</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editing.guest}
                  onChange={(e) => setEditing({ ...editing, guest: e.target.checked })}
                />
                <span>Guest</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={String(editing.riba || "").trim().toUpperCase() === "Y"}
                  onChange={(e) =>
                    setEditing({ ...editing, riba: e.target.checked ? "Y" : null })
                  }
                />
                <span>Riba (Y)</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" /> Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Super Admin: 2-Step Delta Excel Import Modal */}
      {importOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="excel-import-title"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 id="excel-import-title" className="font-bold text-slate-900 text-base">
                Delta Excel Import (.xlsx)
              </h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Upload the full community Excel (.xlsx) sheet. The system compares rows
              against existing members and only inserts new members or updates
              changed fields (preserving existing Auth links and Roles).
            </p>

            {importMsg && (
              <div
                role="alert"
                className={`p-3 rounded-lg text-xs font-medium border ${
                  importMsg.type === "error"
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : "bg-emerald-50 border-emerald-200 text-emerald-900"
                }`}
              >
                {importMsg.text}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => {
                  setImportFile(e.target.files?.[0] || null);
                  setParsedImportPayload(null);
                  setDeltaPreview(null);
                  setImportMsg(null);
                }}
                className="text-xs text-slate-700"
              />
              <button
                type="button"
                disabled={!importFile || importBusy}
                onClick={async () => {
                  if (!importFile) return;
                  setImportBusy(true);
                  setImportMsg(null);
                  try {
                    const { parsed, skippedRows } = await scanAndParseImportFile(importFile);
                    setParsedImportPayload({ rows: parsed, skippedRows });
                    const res = await fetch("/api/admin/members/import-purge", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "excel_import",
                        mode: "preview",
                        rows: parsed,
                        skippedRows,
                      }),
                    });
                    const d = await res.json();
                    if (!res.ok) {
                      setImportMsg({
                        type: "error",
                        text: d.error || "Failed to preview Excel file.",
                      });
                    } else {
                      setDeltaPreview(d.preview);
                    }
                  } catch (err) {
                    setParsedImportPayload(null);
                    setDeltaPreview(null);
                    setImportMsg({
                      type: "error",
                      text:
                        err instanceof Error
                          ? err.message
                          : "Failed to validate or parse Excel file.",
                    });
                  } finally {
                    setImportBusy(false);
                  }
                }}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {importBusy
                    ? avScanEnabled
                      ? "Scanning & Analyzing..."
                      : "Analyzing..."
                    : "Preview Delta Diff"}
                </span>
              </button>
              <span className="text-[11px] text-slate-500">
                Max {MAX_IMPORT_FILE_MB} MB &bull; .xlsx / .xls only &bull; Macro-free &bull;{" "}
                {avScanEnabled
                  ? "Cloudmersive AV Scan Active"
                  : "Client-side validated"}
              </span>
            </div>

            {deltaPreview && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <span className="text-emerald-800 block">New Inserts</span>
                    <span className="text-base font-extrabold text-emerald-950">
                      {deltaPreview.inserts.length}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <span className="text-amber-800 block">Updates</span>
                    <span className="text-base font-extrabold text-amber-950">
                      {deltaPreview.updates.length}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-slate-600 block">Unchanged</span>
                    <span className="text-base font-extrabold text-slate-900">
                      {deltaPreview.unchangedCount}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
                    <span className="text-rose-800 block">Missing in Sheet</span>
                    <span className="text-base font-extrabold text-rose-950">
                      {deltaPreview.missingFromExcel.length}
                    </span>
                  </div>
                </div>

                {deltaPreview.updates.length > 0 && (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
                    <div className="font-bold text-slate-800">
                      Changed Records Preview:
                    </div>
                    {deltaPreview.updates.slice(0, 30).map((u) => (
                      <div
                        key={u.its_number}
                        className="p-2 rounded border border-amber-200 bg-amber-50/50"
                      >
                        <div className="font-semibold text-slate-900">
                          {u.name} (ITS: {u.its_number})
                        </div>
                        <div className="text-[11px] text-slate-700">
                          {u.changes
                            .map((c) => `${c.field}: ${c.oldVal} → ${c.newVal}`)
                            .join(" | ")}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {deltaPreview.missingFromExcel.length > 0 && (
                  <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <strong>Note:</strong> {deltaPreview.missingFromExcel.length}{" "}
                    existing member(s) are not in this sheet and will be kept
                    untouched (not auto-deleted).
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setImportOpen(false)}
                    className="px-4 py-1.5 rounded-lg border border-slate-300 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={
                      importBusy ||
                      (deltaPreview.inserts.length === 0 &&
                        deltaPreview.updates.length === 0)
                    }
                    onClick={async () => {
                      if (!importFile) return;
                      setImportBusy(true);
                      try {
                        let payload = parsedImportPayload;
                        if (!payload) {
                          const r = await scanAndParseImportFile(importFile);
                          payload = { rows: r.parsed, skippedRows: r.skippedRows };
                        }
                        const res = await fetch("/api/admin/members/import-purge", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            action: "excel_import",
                            mode: "apply",
                            rows: payload.rows,
                            skippedRows: payload.skippedRows,
                          }),
                        });
                        const d = await res.json();
                        if (!res.ok) {
                          setImportMsg({
                            type: "error",
                            text: d.error || "Import failed.",
                          });
                        } else {
                          setActionBanner({
                            type: "success",
                            text: `Delta import complete: ${d.appliedInserts} inserted, ${d.appliedUpdates} updated, ${d.unchangedCount} unchanged.`,
                          });
                          setImportOpen(false);
                          loadMembers();
                        }
                      } catch (err) {
                        setImportMsg({
                          type: "error",
                          text:
                            err instanceof Error
                              ? err.message
                              : "Failed to validate or apply Excel import.",
                        });
                      } finally {
                        setImportBusy(false);
                      }
                    }}
                    className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
                  >
                    {importBusy
                      ? "Applying..."
                      : `Confirm & Apply (${
                          deltaPreview.inserts.length + deltaPreview.updates.length
                        })`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Super Admin: Purge / Initialize Members Modal */}
      {purgeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="purge-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2
                id="purge-modal-title"
                className="font-bold text-rose-800 text-base flex items-center gap-2"
              >
                <AlertTriangle className="w-5 h-5" />
                <span>Purge / Initialize Members</span>
              </h2>
              <button
                type="button"
                onClick={() => setPurgeOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              This will permanently delete <strong>all members</strong> (including
              their Auth accounts, contacts, and event sign-ups){" "}
              <strong>except Super Admin</strong> accounts. Type{" "}
              <code className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 font-bold">
                PURGE
              </code>{" "}
              below to confirm.
            </p>
            <input
              type="text"
              value={purgeConfirmText}
              onChange={(e) => setPurgeConfirmText(e.target.value)}
              placeholder='Type "PURGE" to confirm'
              aria-label="Type PURGE to confirm"
              className="w-full px-3 py-2 text-sm border border-rose-300 rounded-lg"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPurgeOpen(false)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={purgeBusy || purgeConfirmText.trim() !== "PURGE"}
                onClick={async () => {
                  setPurgeBusy(true);
                  try {
                    const res = await fetch("/api/admin/members/import-purge", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "purge_initialize",
                        confirmation: purgeConfirmText.trim(),
                      }),
                    });
                    const d = await res.json();
                    if (!res.ok) {
                      setActionBanner({
                        type: "error",
                        text: d.error || "Purge failed.",
                      });
                    } else {
                      setActionBanner({
                        type: "success",
                        text: `Initialized members: purged ${d.purgedProfiles} member profile(s) and ${d.purgedAuthUsers} Auth user(s). Super Admin preserved.`,
                      });
                      setPurgeOpen(false);
                      loadMembers();
                    }
                  } finally {
                    setPurgeBusy(false);
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-45"
              >
                {purgeBusy ? "Purging..." : "Confirm Purge"}
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
