"use client";

import { useEffect, useState } from "react";
import { ColumnDef } from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronRight,
  Edit,
  Eye,
  FolderTree,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import { DataTable } from "@/components/DataTable";
import type { RuleSet, SeatingRule, UserRole } from "@/types/database";

const PROFILE_FIELDS = [
  { value: "riba", label: "Riba (Y/N)" },
  { value: "chair", label: "Requires Chair (Y/N)" },
  { value: "is_vip", label: "VIP (Y/N)" },
  { value: "guest", label: "Guest (Y/N)" },
  { value: "age", label: "Age (Years)" },
  { value: "muntasebaat", label: "Muntasebaat" },
  { value: "haafiz", label: "Haafiz" },
  { value: "moallima", label: "Moallima" },
  { value: "roti_comm", label: "Roti Comm" },
  { value: "prime", label: "Prime" },
];

const SEAT_TYPES = [
  { value: "general", label: "General" },
  { value: "jaali", label: "Jaali" },
  { value: "chair", label: "Chair" },
  { value: "plus_child", label: "+Child" },
  { value: "child", label: "Child" },
  { value: "vip", label: "VIP" },
];

const OPERATOR_LABELS: Record<string, string> = {
  eq: "=",
  neq: "!=",
  lte: "<=",
  gte: ">=",
  lt: "<",
  gt: ">",
};

export default function SuperAdminRulesPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [rules, setRules] = useState<SeatingRule[]>([]);
  const [ruleSets, setRuleSets] = useState<RuleSet[]>([]);
  const [expandedSetIds, setExpandedSetIds] = useState<Record<string, boolean>>({});
  const [newSetName, setNewSetName] = useState("");
  const [newSetDesc, setNewSetDesc] = useState("");
  const [newSetItems, setNewSetItems] = useState<
    Array<{ rule_id: string; sequence_no: number }>
  >([]);
  const [editingSet, setEditingSet] = useState<{
    id: string;
    rule_set_name: string;
    description: string;
    is_active: boolean;
    items: Array<{ rule_id: string; sequence_no: number }>;
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Create form
  const [ruleName, setRuleName] = useState("");
  const [description, setDescription] = useState("");
  const [scope, setScope] = useState<"member" | "hof_family">("member");
  const [profileField, setProfileField] = useState("riba");
  const [operator, setOperator] = useState<"eq" | "neq" | "lte" | "gte" | "lt" | "gt">("eq");
  const [compareValue, setCompareValue] = useState("Y");
  const [action, setAction] = useState<"allow_only" | "block">("block");
  const [targetSeatTypes, setTargetSeatTypes] = useState<string[]>(["jaali"]);
  const [sequenceNo, setSequenceNo] = useState(100);
  const [stopOnMatch, setStopOnMatch] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const [viewing, setViewing] = useState<SeatingRule | null>(null);
  const [editing, setEditing] = useState<SeatingRule | null>(null);

  const loadRules = () => {
    fetch("/api/super-admin/rules")
      .then((r) => (r.ok ? r.json() : { rules: [] }))
      .then((d) => setRules(d.rules || []))
      .catch(() => {});
  };

  const loadRuleSets = () => {
    fetch("/api/super-admin/rule-sets")
      .then((r) => (r.ok ? r.json() : { ruleSets: [] }))
      .then((d) => setRuleSets(d.ruleSets || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadRules();
    loadRuleSets();
  }, []);

  const handleCreateRuleSet = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/super-admin/rule-sets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rule_set_name: newSetName,
        description: newSetDesc,
        items: newSetItems,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || "Failed to create Rule Set");
      return;
    }
    setNewSetName("");
    setNewSetDesc("");
    setNewSetItems([]);
    setMsg("Rule Set created.");
    loadRuleSets();
  };

  const handleToggleRuleSetActive = async (rs: RuleSet) => {
    await fetch("/api/super-admin/rule-sets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: rs.id, is_active: !rs.is_active }),
    });
    loadRuleSets();
  };

  const handleSaveRuleSetEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSet) return;
    const res = await fetch("/api/super-admin/rule-sets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editingSet),
    });
    if (res.ok) {
      setEditingSet(null);
      setMsg("Rule Set updated.");
      loadRuleSets();
    }
  };

  const handleDeleteRuleSet = async (id: string) => {
    const confirmed = await requestConfirm({
      title: "Delete Rule Set?",
      message: "Are you sure you want to delete this Rule Set?",
      confirmLabel: "Delete Rule Set",
      variant: "danger",
    });
    if (!confirmed) return;
    await fetch(`/api/super-admin/rule-sets?id=${id}`, { method: "DELETE" });
    showToast("Rule Set deleted.", "success");
    loadRuleSets();
  };

  const toggleSeatType = (
    list: string[],
    val: string,
    setter: (next: string[]) => void
  ) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/super-admin/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rule_name: ruleName,
        description,
        rule_kind: "custom",
        scope,
        profile_field: profileField,
        operator,
        compare_value: compareValue,
        action,
        target_seat_types: targetSeatTypes,
        sequence_no: sequenceNo,
        stop_on_match: stopOnMatch,
        is_active: isActive,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || "Failed to create rule");
      return;
    }
    setRuleName("");
    setDescription("");
    setSequenceNo(100);
    setStopOnMatch(false);
    setMsg("Rule created.");
    loadRules();
  };

  const handleToggleActive = async (rule: SeatingRule) => {
    await fetch("/api/super-admin/rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: rule.id, is_active: !rule.is_active }),
    });
    loadRules();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const res = await fetch("/api/super-admin/rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing),
    });
    if (res.ok) {
      setEditing(null);
      setMsg("Rule updated.");
      loadRules();
    }
  };

  const handleDelete = async (id: string) => {
    const confirmed = await requestConfirm({
      title: "Delete Rule?",
      message: "Are you sure you want to delete this rule?",
      confirmLabel: "Delete Rule",
      variant: "danger",
    });
    if (!confirmed) return;
    await fetch(`/api/super-admin/rules?id=${id}`, { method: "DELETE" });
    showToast("Rule deleted.", "success");
    loadRules();
  };

  const columns: ColumnDef<SeatingRule>[] = [
    {
      header: "Seq #",
      accessorFn: (row) => String(row.sequence_no ?? 100),
    },
    { header: "Rule Name", accessorKey: "rule_name" },
    {
      header: "Type",
      accessorFn: (row) =>
        row.rule_kind === "jaali_eligibility_by_age"
          ? "Jaali by Age Formula"
          : row.rule_kind === "jaali_eligibility_by_profile"
          ? "Jaali by Profile Formula"
          : row.rule_kind === "jaali_eligibility_by_attendance"
          ? "Jaali by Attendance Formula"
          : "Custom Rule",
    },
    {
      header: "Condition",
      accessorFn: (row) =>
        row.rule_kind === "jaali_eligibility_by_age"
          ? "HOF Child <= Config & Oldest Adult (Min–Max)"
          : row.rule_kind === "jaali_eligibility_by_profile"
          ? "HOF Riba=Y OR Guest=Y OR Chair=Y OR Age <= Config"
          : row.rule_kind === "jaali_eligibility_by_attendance"
          ? "Daily = N AND Weekend Only = N"
          : `${row.scope === "hof_family" ? "HOF Family" : "Member"}: ${
              row.profile_field
            } ${OPERATOR_LABELS[row.operator] || row.operator} ${row.compare_value}`,
    },
    {
      header: "Effect",
      accessorFn: (row) =>
        `${row.action === "allow_only" ? "Allow ONLY" : "Block"}: ${(
          row.target_seat_types || []
        ).join(", ")}`,
    },
    {
      header: "Stop on Match",
      accessorFn: (row) => (row.stop_on_match ? "Y" : "N"),
    },
    {
      id: "is_active",
      header: "Active",
      accessorFn: (row) => (row.is_active ? "Y" : "N"),
      cell: ({ row }) => {
        const active = row.original.is_active;
        return (
          <button
            type="button"
            role="switch"
            aria-checked={active}
            onClick={() => handleToggleActive(row.original)}
            className="inline-flex items-center gap-1.5 cursor-pointer"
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
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewing(row.original)}
            title="Display Rule"
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setEditing(row.original)}
            title="Edit Rule"
            className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
          >
            <Edit className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(row.original.id)}
            title="Delete Rule"
            className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <PortalShell onContextLoaded={(ctx) => setRole(ctx.role)}>
      {role && role !== "super_admin" ? (
        <div className="bg-white rounded-xl border border-rose-200 p-6 text-sm text-rose-700">
          Access Denied: Rule Engine is accessible to Super Admin only.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <Scale className="w-6 h-6 text-emerald-700" />
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Super Admin: Rule Engine
              </h1>
              <p className="text-sm text-slate-600">
                Define seating &amp; eligibility rules assignable to any Event Day/Slot.
              </p>
            </div>
          </div>

          {msg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
              {msg}
            </div>
          )}

          {/* Top Hierarchy: Rule Sets */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h2 className="font-bold text-slate-900 flex items-center gap-2">
                  <FolderTree className="w-4 h-4 text-emerald-700" />
                  Rule Sets (Top Hierarchy)
                </h2>
                <p className="text-xs text-slate-500">
                  Group rules into a reusable Rule Set with execution sequence, then
                  assign the Rule Set to any Event Day/Slot.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleCreateRuleSet}
              className="bg-slate-50 rounded-lg border border-slate-200 p-3 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={newSetName}
                  onChange={(e) => setNewSetName(e.target.value)}
                  placeholder="New Rule Set name (e.g. Lailat-ul Qadr Rules)"
                  className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                />
                <input
                  type="text"
                  value={newSetDesc}
                  onChange={(e) => setNewSetDesc(e.target.value)}
                  placeholder="Description (optional)"
                  className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              {rules.length > 0 && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {rules.map((r) => {
                    const picked = newSetItems.find((it) => it.rule_id === r.id);
                    return (
                      <div
                        key={r.id}
                        className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded border border-slate-200"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(picked)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewSetItems((prev) => [
                                ...prev,
                                {
                                  rule_id: r.id,
                                  sequence_no: r.sequence_no ?? 100,
                                },
                              ]);
                            } else {
                              setNewSetItems((prev) =>
                                prev.filter((it) => it.rule_id !== r.id)
                              );
                            }
                          }}
                        />
                        <span>{r.rule_name}</span>
                        {picked && (
                          <input
                            type="number"
                            min={1}
                            value={picked.sequence_no}
                            onChange={(e) =>
                              setNewSetItems((prev) =>
                                prev.map((it) =>
                                  it.rule_id === r.id
                                    ? {
                                        ...it,
                                        sequence_no: Math.max(
                                          1,
                                          Number(e.target.value) || 1
                                        ),
                                      }
                                    : it
                                )
                              )
                            }
                            title="Sequence # inside Rule Set"
                            className="w-14 px-1.5 py-0.5 text-[11px] border border-slate-300 rounded"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                Create Rule Set
              </button>
            </form>

            {/* Existing Rule Sets Tree */}
            <div className="space-y-2">
              {ruleSets.map((rs) => {
                const expanded = Boolean(expandedSetIds[rs.id]);
                return (
                  <div
                    key={rs.id}
                    className="rounded-lg border border-slate-200 overflow-hidden"
                  >
                    <div className="px-3 py-2.5 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSetIds((prev) => ({
                            ...prev,
                            [rs.id]: !prev[rs.id],
                          }))
                        }
                        className="flex items-center gap-2 text-left"
                      >
                        {expanded ? (
                          <ChevronDown className="w-4 h-4 text-slate-500" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-500" />
                        )}
                        <span className="font-bold text-sm text-slate-900">
                          {rs.rule_set_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                          {rs.items?.length || 0} rule(s)
                        </span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={rs.is_active}
                          onClick={() => handleToggleRuleSetActive(rs)}
                          className="inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                              rs.is_active ? "bg-emerald-600" : "bg-slate-300"
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                rs.is_active ? "translate-x-4" : "translate-x-0.5"
                              }`}
                            />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingSet({
                              id: rs.id,
                              rule_set_name: rs.rule_set_name,
                              description: rs.description || "",
                              is_active: rs.is_active,
                              items: (rs.items || []).map((it) => ({
                                rule_id: it.rule_id,
                                sequence_no: it.sequence_no,
                              })),
                            })
                          }
                          title="Edit Rule Set"
                          className="p-1 rounded text-emerald-700 hover:bg-emerald-100"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRuleSet(rs.id)}
                          title="Delete Rule Set"
                          className="p-1 rounded text-rose-600 hover:bg-rose-100"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="px-4 py-2.5 bg-white border-t border-slate-200 space-y-1.5 text-xs">
                        {rs.description && (
                          <p className="text-slate-500 pb-1">{rs.description}</p>
                        )}
                        {(rs.items || []).length === 0 ? (
                          <p className="text-slate-400">
                            No rules in this Rule Set yet.
                          </p>
                        ) : (
                          (rs.items || []).map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200"
                            >
                              <span>
                                <strong className="text-emerald-800 mr-2">
                                  Seq {it.sequence_no}:
                                </strong>
                                {it.rule?.rule_name || it.rule_id}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  it.rule?.is_active
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-slate-200 text-slate-600"
                                }`}
                              >
                                {it.rule?.is_active ? "Active" : "Inactive"}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Create Rule Form */}
          <form
            onSubmit={handleCreate}
            className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
          >
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-700" />
              Create New Rule
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rule Name
                </label>
                <input
                  type="text"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="e.g. Riba Zone Restriction"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short explanation of what this rule enforces..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  1. Scope
                </label>
                <select
                  value={scope}
                  onChange={(e) =>
                    setScope(e.target.value as "member" | "hof_family")
                  }
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="member">This Member</option>
                  <option value="hof_family">Family (HOF ID)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  2. Profile Field
                </label>
                <select
                  value={profileField}
                  onChange={(e) => setProfileField(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {PROFILE_FIELDS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Operator
                </label>
                <select
                  value={operator}
                  onChange={(e) =>
                    setOperator(
                      e.target.value as "eq" | "neq" | "lte" | "gte" | "lt" | "gt"
                    )
                  }
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="eq">equals (=)</option>
                  <option value="neq">not equals (!=)</option>
                  <option value="lte">&lt;=</option>
                  <option value="gte">&gt;=</option>
                  <option value="lt">&lt;</option>
                  <option value="gt">&gt;</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Value
                </label>
                <input
                  type="text"
                  required
                  value={compareValue}
                  onChange={(e) => setCompareValue(e.target.value)}
                  placeholder="Y / N / 8"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  3. Action
                </label>
                <select
                  value={action}
                  onChange={(e) =>
                    setAction(e.target.value as "allow_only" | "block")
                  }
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="block">Block Seat Types</option>
                  <option value="allow_only">Allow ONLY Seat Types</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-slate-700">
                  4. Target Seat Types:
                </span>
                {SEAT_TYPES.map((st) => (
                  <label
                    key={st.value}
                    className="flex items-center gap-1.5 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={targetSeatTypes.includes(st.value)}
                      onChange={() =>
                        toggleSeatType(targetSeatTypes, st.value, setTargetSeatTypes)
                      }
                    />
                    <span>{st.label}</span>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-700">Seq #:</span>
                  <input
                    type="number"
                    min={1}
                    value={sequenceNo}
                    onChange={(e) =>
                      setSequenceNo(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-20 px-2 py-1 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stopOnMatch}
                    onChange={(e) => setStopOnMatch(e.target.checked)}
                  />
                  <span className="font-semibold text-slate-700">
                    Stop Further Rules if Matched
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
            </div>

            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
            >
              Create Rule
            </button>
          </form>

          {/* Searchable Rules Table */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h2 className="font-bold text-slate-900 mb-3">All Rules</h2>
            <DataTable
              columns={columns}
              data={rules}
              searchPlaceholder="Search rules by name, condition, or seat type..."
            />
          </div>
        </div>
      )}

      {/* Edit Rule Set Modal */}
      {editingSet && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveRuleSetEdit}
            className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">Edit Rule Set</h2>
              <button
                type="button"
                onClick={() => setEditingSet(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rule Set Name
              </label>
              <input
                type="text"
                required
                value={editingSet.rule_set_name}
                onChange={(e) =>
                  setEditingSet({ ...editingSet, rule_set_name: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={editingSet.description}
                onChange={(e) =>
                  setEditingSet({ ...editingSet, description: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Included Rules &amp; Execution Sequence #
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
                {rules.map((r) => {
                  const picked = editingSet.items.find((it) => it.rule_id === r.id);
                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200"
                    >
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(picked)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setEditingSet({
                                ...editingSet,
                                items: [
                                  ...editingSet.items,
                                  {
                                    rule_id: r.id,
                                    sequence_no: r.sequence_no ?? 100,
                                  },
                                ],
                              });
                            } else {
                              setEditingSet({
                                ...editingSet,
                                items: editingSet.items.filter(
                                  (it) => it.rule_id !== r.id
                                ),
                              });
                            }
                          }}
                        />
                        <span>{r.rule_name}</span>
                      </label>
                      {picked && (
                        <input
                          type="number"
                          min={1}
                          value={picked.sequence_no}
                          onChange={(e) =>
                            setEditingSet({
                              ...editingSet,
                              items: editingSet.items.map((it) =>
                                it.rule_id === r.id
                                  ? {
                                      ...it,
                                      sequence_no: Math.max(
                                        1,
                                        Number(e.target.value) || 1
                                      ),
                                    }
                                  : it
                              ),
                            })
                          }
                          className="w-16 px-2 py-0.5 border border-slate-300 rounded bg-white"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingSet(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold"
              >
                Save Rule Set
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Display Rule Modal */}
      {viewing && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">{viewing.rule_name}</h2>
              <button
                type="button"
                onClick={() => setViewing(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex gap-6">
                <div>
                  <span className="text-slate-500 block">Status</span>
                  <span className="font-semibold">
                    {viewing.is_active ? "Active (Y)" : "Inactive (N)"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Sequence #</span>
                  <span className="font-semibold">{viewing.sequence_no ?? 100}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Stop on Match</span>
                  <span className="font-semibold">
                    {viewing.stop_on_match ? "Yes" : "No"}
                  </span>
                </div>
              </div>
              {viewing.description && (
                <div>
                  <span className="text-slate-500 block">Description</span>
                  <span className="text-slate-800">{viewing.description}</span>
                </div>
              )}
              <div>
                <span className="text-slate-500 block">Rule Type</span>
                <span className="font-semibold">
                  {viewing.rule_kind === "jaali_eligibility_by_age"
                    ? "Jaali Eligibility by Age (Configurable Formula)"
                    : viewing.rule_kind === "jaali_eligibility_by_profile"
                    ? "Jaali Eligibility by Profile Parameters (Configurable Formula)"
                    : viewing.rule_kind === "jaali_eligibility_by_attendance"
                    ? "Jaali Eligibility by Attendance (Daily / Weekend / Layali Fadhela / Lailat-ul Qadr)"
                    : "Custom Rule"}
                </span>
              </div>
              {viewing.rule_kind === "custom" && (
                <div>
                  <span className="text-slate-500 block">Condition</span>
                  <span className="font-semibold">
                    {viewing.scope === "hof_family" ? "Family (HOF ID)" : "Member"}:{" "}
                    {viewing.profile_field}{" "}
                    {OPERATOR_LABELS[viewing.operator] || viewing.operator}{" "}
                    {viewing.compare_value}
                  </span>
                </div>
              )}
              <div>
                <span className="text-slate-500 block">Action &amp; Target Seats</span>
                <span className="font-semibold">
                  {viewing.action === "allow_only" ? "Allow ONLY" : "Block"}:{" "}
                  {(viewing.target_seat_types || []).join(", ")}
                </span>
              </div>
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

      {/* Edit Rule Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900">Edit Rule</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rule Name
              </label>
              <input
                type="text"
                required
                value={editing.rule_name}
                onChange={(e) =>
                  setEditing({ ...editing, rule_name: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={editing.description || ""}
                onChange={(e) =>
                  setEditing({ ...editing, description: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            {editing.rule_kind === "custom" && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Scope
                    </label>
                    <select
                      value={editing.scope}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          scope: e.target.value as "member" | "hof_family",
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="member">This Member</option>
                      <option value="hof_family">Family (HOF ID)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Field
                    </label>
                    <select
                      value={editing.profile_field}
                      onChange={(e) =>
                        setEditing({ ...editing, profile_field: e.target.value })
                      }
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {PROFILE_FIELDS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Operator
                    </label>
                    <select
                      value={editing.operator}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          operator: e.target.value as SeatingRule["operator"],
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="eq">=</option>
                      <option value="neq">!=</option>
                      <option value="lte">&lt;=</option>
                      <option value="gte">&gt;=</option>
                      <option value="lt">&lt;</option>
                      <option value="gt">&gt;</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Value
                    </label>
                    <input
                      type="text"
                      value={editing.compare_value}
                      onChange={(e) =>
                        setEditing({ ...editing, compare_value: e.target.value })
                      }
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Action
                  </label>
                  <select
                    value={editing.action}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        action: e.target.value as "allow_only" | "block",
                      })
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="block">Block Seat Types</option>
                    <option value="allow_only">Allow ONLY Seat Types</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-3 text-xs">
                  {SEAT_TYPES.map((st) => (
                    <label key={st.value} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={(editing.target_seat_types || []).includes(
                          st.value
                        )}
                        onChange={() =>
                          toggleSeatType(
                            editing.target_seat_types || [],
                            st.value,
                            (next) =>
                              setEditing({ ...editing, target_seat_types: next })
                          )
                        }
                      />
                      <span>{st.label}</span>
                    </label>
                  ))}
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-700">Seq #:</span>
                <input
                  type="number"
                  min={1}
                  value={editing.sequence_no ?? 100}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      sequence_no: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-20 px-2 py-1 border border-slate-300 rounded-lg"
                />
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editing.stop_on_match)}
                  onChange={(e) =>
                    setEditing({ ...editing, stop_on_match: e.target.checked })
                  }
                />
                <span className="font-semibold text-slate-700">
                  Stop Further Rules if Matched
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
