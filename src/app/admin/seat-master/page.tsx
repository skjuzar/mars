"use client";

import { useEffect, useState } from "react";
import {
  Armchair,
  Copy,
  Crown,
  Edit,
  FolderKanban,
  Layers,
  Paintbrush,
  Plus,
  Trash2,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { SeatPicker } from "@/components/SeatPicker";
import { requestConfirm, showToast } from "@/lib/ui-feedback";
import type {
  Seat,
  SeatMasterCollection,
  SeatMasterVersion,
  SeatType,
  SeatZone,
  UserRole,
} from "@/types/database";

type BrushMode = SeatType | "vip_assign";

const BRUSHES: Array<{ id: BrushMode; label: string; colorClass: string }> = [
  { id: "general", label: "General", colorClass: "bg-emerald-50 border-emerald-400 text-emerald-900" },
  { id: "jaali", label: "Jaali", colorClass: "bg-teal-100 border-teal-500 text-teal-950" },
  { id: "chair", label: "Chair", colorClass: "bg-sky-100 border-sky-500 text-sky-950" },
  { id: "plus_child", label: "+Child", colorClass: "bg-orange-100 border-orange-500 text-orange-950" },
  { id: "child", label: "Child", colorClass: "bg-yellow-100 border-yellow-500 text-yellow-950" },
  { id: "vip", label: "VIP", colorClass: "bg-amber-100 border-amber-500 text-amber-950" },
  { id: "aisle", label: "Open Space", colorClass: "bg-slate-50 border-dashed border-slate-400 text-slate-600" },
  { id: "blocked", label: "Blocked / Pillar", colorClass: "bg-slate-700 border-slate-800 text-white" },
  { id: "vip_assign", label: "Assign VIP ITS#", colorClass: "bg-amber-500 border-amber-600 text-white" },
];

export default function AdminSeatMasterPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [activeTab, setActiveTab] = useState<"versions" | "collections">("versions");
  const [versions, setVersions] = useState<SeatMasterVersion[]>([]);
  const [collections, setCollections] = useState<SeatMasterCollection[]>([]);
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [colName, setColName] = useState("");
  const [colDesc, setColDesc] = useState("");
  const [colVersionIds, setColVersionIds] = useState<string[]>([]);
  const [colSaving, setColSaving] = useState(false);
  const [colMsg, setColMsg] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );
  const [versionId, setVersionId] = useState("");
  const [newVersionName, setNewVersionName] = useState("");
  const [editingVersion, setEditingVersion] = useState(false);
  const [editVerName, setEditVerName] = useState("");
  const [editVerDesc, setEditVerDesc] = useState("");
  const [zones, setZones] = useState<SeatZone[]>([]);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [editZoneName, setEditZoneName] = useState("");
  const [editZoneFloor, setEditZoneFloor] = useState("Floor 1");
  const [editZoneBand, setEditZoneBand] = useState(1);
  const [editZonePos, setEditZonePos] = useState<"left" | "middle" | "right" | "full">("full");
  const [editZoneRows, setEditZoneRows] = useState(10);
  const [editZoneCols, setEditZoneCols] = useState(5);
  const [editZoneStartRow, setEditZoneStartRow] = useState(1);
  const [editRenumberDirection, setEditRenumberDirection] = useState<"" | "ltr" | "rtl">("");
  const [zoneMsg, setZoneMsg] = useState<string | null>(null);

  // Section builder fields
  const [floorName, setFloorName] = useState("Floor 1");
  const [zoneName, setZoneName] = useState("");
  const [rowBand, setRowBand] = useState(1);
  const [position, setPosition] = useState<"left" | "middle" | "right" | "full">("full");
  const [startRow, setStartRow] = useState(1);
  const [rows, setRows] = useState(10);
  const [cols, setCols] = useState(5);
  const [seatPrefix, setSeatPrefix] = useState("");
  const [numberingDirection, setNumberingDirection] = useState<"ltr" | "rtl">("ltr");
  const [walkwayGap, setWalkwayGap] = useState(true);

  // Brush & Range helpers
  const [brush, setBrush] = useState<BrushMode>("general");
  const [selectedSeat, setSelectedSeat] = useState<Seat | null>(null);
  const [vipIts, setVipIts] = useState("");

  const [rangeZoneId, setRangeZoneId] = useState("");
  const [rangeRowFrom, setRangeRowFrom] = useState(1);
  const [rangeRowTo, setRangeRowTo] = useState(1);
  const [rangeColFrom, setRangeColFrom] = useState(1);
  const [rangeColTo, setRangeColTo] = useState(1);

  const loadVersions = (selectId?: string) => {
    fetch("/api/seat-master/versions")
      .then((r) => (r.ok ? r.json() : { versions: [] }))
      .then((d) => {
        const list: SeatMasterVersion[] = d.versions || [];
        setVersions(list);
        if (selectId) {
          setVersionId(selectId);
        } else if (!versionId && list.length > 0) {
          setVersionId(list[0].id);
        }
      })
      .catch(() => {});
  };

  const loadCollections = () => {
    fetch("/api/seat-master/collections")
      .then((r) => (r.ok ? r.json() : { collections: [] }))
      .then((d) => setCollections(d.collections || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadVersions();
    loadCollections();
  }, []);

  const handleSaveCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colName.trim() || colVersionIds.length === 0) return;
    setColSaving(true);
    setColMsg(null);
    try {
      const res = await fetch("/api/seat-master/collections", {
        method: editingColId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingColId
            ? {
                id: editingColId,
                collection_name: colName.trim(),
                description: colDesc.trim() || null,
                version_ids: colVersionIds,
              }
            : {
                collection_name: colName.trim(),
                description: colDesc.trim() || null,
                version_ids: colVersionIds,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setColMsg({ type: "error", text: data.error || "Failed to save collection." });
      } else {
        setColMsg({
          type: "success",
          text: editingColId ? "Collection updated." : "Collection created.",
        });
        setEditingColId(null);
        setColName("");
        setColDesc("");
        setColVersionIds([]);
        loadCollections();
      }
    } catch {
      setColMsg({ type: "error", text: "Network error." });
    } finally {
      setColSaving(false);
    }
  };

  const handleToggleCollectionActive = async (col: SeatMasterCollection) => {
    await fetch("/api/seat-master/collections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: col.id, is_active: !col.is_active }),
    });
    loadCollections();
  };

  const handleDeleteCollection = async (id: string) => {
    const ok = await requestConfirm({
      title: "Delete Collection?",
      message: "Delete this Seat Master collection?",
      confirmLabel: "Delete Collection",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/seat-master/collections?id=${id}`, { method: "DELETE" });
    showToast("Seat Master collection deleted.", "success");
    loadCollections();
  };

  const loadZones = (targetVersionId: string) => {
    if (!targetVersionId) {
      setZones([]);
      return;
    }
    fetch(`/api/seats?versionId=${targetVersionId}&admin=true`)
      .then((r) => r.json())
      .then((d) => {
        const zList: SeatZone[] = d.zones || [];
        setZones(zList);
        if (zList.length > 0 && !zList.some((z) => z.id === rangeZoneId)) {
          setRangeZoneId(zList[0].id);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadZones(versionId);
  }, [versionId]);

  const handleCreateVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVersionName.trim()) return;
    const res = await fetch("/api/seat-master/versions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version_name: newVersionName.trim() }),
    });
    const d = await res.json();
    if (res.ok && d.version) {
      setNewVersionName("");
      loadVersions(d.version.id);
    }
  };

  const handleCloneVersion = async () => {
    if (!versionId) return;
    const current = versions.find((v) => v.id === versionId);
    const cloneName = prompt(
      "Enter name for the cloned Seat Master version:",
      `${current?.version_name || "Layout"} (Copy)`
    );
    if (!cloneName?.trim()) return;
    const res = await fetch("/api/seat-master/versions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "clone",
        source_version_id: versionId,
        version_name: cloneName.trim(),
      }),
    });
    const d = await res.json();
    if (res.ok && d.version) {
      loadVersions(d.version.id);
    }
  };

  const handleToggleVersionActive = async () => {
    const current = versions.find((v) => v.id === versionId);
    if (!current) return;
    await fetch("/api/seat-master/versions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: current.id, is_active: !current.is_active }),
    });
    loadVersions(current.id);
  };

  const handleDeleteVersion = async () => {
    if (!versionId) return;
    const ok = await requestConfirm({
      title: "Delete Version?",
      message: "Delete this Seat Master version and all its sections?",
      confirmLabel: "Delete Version",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/seat-master/versions?id=${versionId}`, { method: "DELETE" });
    showToast("Seat Master version deleted.", "success");
    setVersionId("");
    loadVersions();
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!versionId || !zoneName.trim()) return;
    await fetch("/api/seats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        version_id: versionId,
        zone_name: zoneName.trim(),
        zone_type: "general",
        floor_name: floorName.trim() || "Floor 1",
        row_band: rowBand,
        position,
        start_row: startRow,
        seat_prefix: seatPrefix.trim() || null,
        numbering_direction: numberingDirection,
        walkway_gap: walkwayGap,
        layout_rows: rows,
        layout_cols: cols,
      }),
    });
    setZoneName("");
    loadZones(versionId);
  };

  const handleDeleteZone = async (zId: string) => {
    const ok = await requestConfirm({
      title: "Delete Section?",
      message: "Delete this section and all its seats?",
      confirmLabel: "Delete Section",
      variant: "danger",
    });
    if (!ok) return;
    setZoneMsg(null);
    const res = await fetch(`/api/seats?zoneId=${zId}`, { method: "DELETE" });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      const err = d.error || "Failed to delete section.";
      setZoneMsg(err);
      showToast(err, "error");
      return;
    }
    showToast("Section deleted.", "success");
    if (editingZoneId === zId) setEditingZoneId(null);
    loadZones(versionId);
  };

  const handleSaveVersionEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!versionId || !editVerName.trim()) return;
    const res = await fetch("/api/seat-master/versions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: versionId,
        version_name: editVerName.trim(),
        description: editVerDesc.trim() || null,
      }),
    });
    if (res.ok) {
      setEditingVersion(false);
      loadVersions(versionId);
    }
  };

  const startEditZone = (z: SeatZone) => {
    setZoneMsg(null);
    setEditingZoneId(z.id);
    setEditZoneName(z.zone_name);
    setEditZoneFloor(z.floor_name || "Floor 1");
    setEditZoneBand(z.row_band || 1);
    setEditZonePos((z.position as "left" | "middle" | "right" | "full") || "full");
    setEditZoneRows(z.layout_rows || 5);
    setEditZoneCols(z.layout_cols || 10);
    setEditZoneStartRow(z.start_row || 1);
    setEditRenumberDirection("");
  };

  const handleSaveZoneEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingZoneId || !editZoneName.trim()) return;
    setZoneMsg(null);
    const res = await fetch("/api/seats", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        zone_id: editingZoneId,
        zone_name: editZoneName.trim(),
        floor_name: editZoneFloor.trim() || "Floor 1",
        row_band: editZoneBand,
        position: editZonePos,
        layout_rows: editZoneRows,
        layout_cols: editZoneCols,
        start_row: editZoneStartRow,
        ...(editRenumberDirection
          ? { renumber_direction: editRenumberDirection }
          : {}),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setZoneMsg(d.error || "Failed to update section.");
      return;
    }
    setEditingZoneId(null);
    loadZones(versionId);
  };

  const applySeatTypeToIds = async (seatIds: string[], seatType: SeatType) => {
    if (seatIds.length === 0) return;
    await fetch("/api/seats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_seat_types",
        seat_ids: seatIds,
        seat_type: seatType,
      }),
    });
    loadZones(versionId);
  };

  const handleSeatClick = async (seat: Seat) => {
    if (brush === "vip_assign") {
      setSelectedSeat(seat);
      setVipIts(seat.vip_its_number || "");
      return;
    }
    await applySeatTypeToIds([seat.id], brush);
  };

  const handleBulkSeatsClick = async (seatIds: string[]) => {
    if (brush === "vip_assign") {
      showToast(
        "Select a non-VIP-ITS brush (e.g. Jaali, Chair, VIP) for row/column bulk tagging.",
        "info"
      );
      return;
    }
    await applySeatTypeToIds(seatIds, brush);
  };

  const handleApplyRange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (brush === "vip_assign") return;
    const z = zones.find((x) => x.id === rangeZoneId);
    if (!z) return;
    const rMin = Math.min(rangeRowFrom, rangeRowTo);
    const rMax = Math.max(rangeRowFrom, rangeRowTo);
    const cMin = Math.min(rangeColFrom, rangeColTo);
    const cMax = Math.max(rangeColFrom, rangeColTo);
    const ids = (z.seats || [])
      .filter((s) => s.grid_y >= rMin && s.grid_y <= rMax && s.grid_x >= cMin && s.grid_x <= cMax)
      .map((s) => s.id);
    await applySeatTypeToIds(ids, brush);
  };

  const handleToggleWalkwayGap = async (
    targetFloor: string,
    targetBand: number,
    nextGap: boolean
  ) => {
    await fetch("/api/seats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_walkway_gap",
        version_id: versionId,
        floor_name: targetFloor,
        row_band: targetBand,
        walkway_gap: nextGap,
      }),
    });
    loadZones(versionId);
  };

  const handleAssignVip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSeat) return;
    await fetch("/api/seats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "assign_vip",
        seat_id: selectedSeat.id,
        vip_its_number: vipIts.trim() || null,
      }),
    });
    setSelectedSeat(null);
    setVipIts("");
    loadZones(versionId);
  };

  const currentVersion = versions.find((v) => v.id === versionId);

  return (
    <PortalShell onContextLoaded={(ctx) => setRole(ctx.role)}>
      {role && role !== "super_admin" ? (
        <div className="bg-white rounded-xl border border-rose-200 p-6 text-sm text-rose-700">
          Access Denied: Seat Master is accessible to Super Admin only.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Super Admin: Seat Master Builder
              </h1>
              <p className="text-sm text-slate-600">
                Design reusable layouts/versions and group them into Seat Master
                collections for events.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-300 bg-white p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setActiveTab("versions")}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "versions"
                    ? "bg-emerald-700 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Layouts / Versions ({versions.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("collections")}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "collections"
                    ? "bg-emerald-700 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                <FolderKanban className="w-3.5 h-3.5" />
                <span>Seat Master Collections ({collections.length})</span>
              </button>
            </div>
          </div>

          {activeTab === "collections" ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleSaveCollection}
                className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
              >
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <FolderKanban className="w-4 h-4 text-emerald-700" />
                  {editingColId
                    ? "Edit Seat Master Collection"
                    : "Create Seat Master Collection"}
                </h2>
                {colMsg && (
                  <div
                    className={`p-2.5 rounded-lg text-xs font-medium border ${
                      colMsg.type === "error"
                        ? "bg-rose-50 border-rose-200 text-rose-800"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800"
                    }`}
                  >
                    {colMsg.text}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Collection Name
                  </label>
                  <input
                    type="text"
                    required
                    value={colName}
                    onChange={(e) => setColName(e.target.value)}
                    placeholder="e.g. Seat Master 2 — Lailat-ul Qadr"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={colDesc}
                    onChange={(e) => setColDesc(e.target.value)}
                    placeholder="e.g. Masjid Behno (All) + Mawaid Behno + Sehen"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Include Layouts / Versions ({colVersionIds.length} selected)
                    </label>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {versions.map((v) => {
                      const checked = colVersionIds.includes(v.id);
                      return (
                        <label
                          key={v.id}
                          className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
                            checked
                              ? "border-emerald-600 bg-emerald-50"
                              : "border-slate-200 bg-white hover:border-slate-300"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setColVersionIds((prev) =>
                                  prev.includes(v.id)
                                    ? prev.filter((id) => id !== v.id)
                                    : [...prev, v.id]
                                )
                              }
                            />
                            <span className="font-semibold text-slate-900">
                              {v.version_name}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              v.is_active
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {v.is_active ? "Active" : "Inactive"}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  {editingColId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingColId(null);
                        setColName("");
                        setColDesc("");
                        setColVersionIds([]);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={colSaving || !colName.trim() || colVersionIds.length === 0}
                    className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {colSaving
                      ? "Saving..."
                      : editingColId
                      ? "Update Collection"
                      : "Create Collection"}
                  </button>
                </div>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {collections.length === 0 ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                    No Seat Master collections yet. Create one to combine multiple
                    layouts (e.g. Masjid Behno + Mawaid Behno + Sehen).
                  </div>
                ) : (
                  collections.map((col) => (
                    <div
                      key={col.id}
                      className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 text-sm">
                            {col.collection_name}
                          </div>
                          {col.description && (
                            <div className="text-xs text-slate-600">
                              {col.description}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleCollectionActive(col)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                              col.is_active
                                ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                : "bg-slate-100 text-slate-600 border-slate-300"
                            }`}
                          >
                            {col.is_active ? "Active (Y)" : "Inactive (N)"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingColId(col.id);
                              setColName(col.collection_name);
                              setColDesc(col.description || "");
                              setColVersionIds(
                                (col.items || []).map((it) => it.version_id)
                              );
                              setColMsg(null);
                            }}
                            title="Edit Collection"
                            className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCollection(col.id)}
                            title="Delete Collection"
                            className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(col.items || []).map((it) => (
                          <span
                            key={it.id}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-medium text-slate-800"
                          >
                            {it.version?.version_name || it.version_id}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <>
          {/* 1. Seat Master Version Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-700" />
                <span className="text-xs font-bold text-slate-700">
                  Seat Master Version:
                </span>
                <select
                  value={versionId}
                  onChange={(e) => setVersionId(e.target.value)}
                  className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-medium"
                >
                  {versions.length === 0 && (
                    <option value="">No versions yet — create one</option>
                  )}
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.version_name} ({v.is_active ? "Active" : "Inactive"})
                    </option>
                  ))}
                </select>
                {currentVersion && (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleVersionActive}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                        currentVersion.is_active
                          ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                          : "bg-slate-100 text-slate-600 border-slate-300"
                      }`}
                    >
                      {currentVersion.is_active ? "Active (Y)" : "Inactive (N)"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditVerName(currentVersion.version_name);
                        setEditVerDesc(currentVersion.description || "");
                        setEditingVersion((prev) => !prev);
                      }}
                      title="Edit Version Name / Description"
                      className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                    >
                      <Edit className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={handleCloneVersion}
                      title="Clone Version"
                      className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" /> Clone
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteVersion}
                      title="Delete Version"
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>

              <form onSubmit={handleCreateVersion} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newVersionName}
                  onChange={(e) => setNewVersionName(e.target.value)}
                  placeholder="New version name..."
                  className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> New Version
                </button>
              </form>
            </div>

            {editingVersion && currentVersion && (
              <form
                onSubmit={handleSaveVersionEdit}
                className="pt-3 border-t border-slate-200 flex flex-wrap items-end gap-3"
              >
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Version Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editVerName}
                    onChange={(e) => setEditVerName(e.target.value)}
                    className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Description (optional)
                  </label>
                  <input
                    type="text"
                    value={editVerDesc}
                    onChange={(e) => setEditVerDesc(e.target.value)}
                    placeholder="Optional notes..."
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    Save Version
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingVersion(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* 2. Add Section / Floor Block Form */}
          {versionId && (
            <form
              onSubmit={handleCreateSection}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3"
            >
              <div className="text-xs font-bold text-slate-800">
                Add Floor / Section to &ldquo;{currentVersion?.version_name}&rdquo;
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Floor
                  </label>
                  <input
                    type="text"
                    required
                    value={floorName}
                    onChange={(e) => setFloorName(e.target.value)}
                    placeholder="Floor 1"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Section Name
                  </label>
                  <input
                    type="text"
                    required
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    placeholder="e.g. Left / Middle Back"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Position
                  </label>
                  <select
                    value={position}
                    onChange={(e) =>
                      setPosition(
                        e.target.value as "left" | "middle" | "right" | "full"
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="left">Left</option>
                    <option value="middle">Middle</option>
                    <option value="right">Right</option>
                    <option value="full">Full Width</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Band / Start Row
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      value={rowBand}
                      onChange={(e) => setRowBand(Math.max(1, Number(e.target.value)))}
                      title="Row Band"
                      className="w-1/2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="number"
                      min={1}
                      value={startRow}
                      onChange={(e) => setStartRow(Math.max(1, Number(e.target.value)))}
                      title="Start at Row #"
                      className="w-1/2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Rows &times; Cols
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={rows}
                      onChange={(e) => setRows(Number(e.target.value))}
                      title="Rows"
                      className="w-1/2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={cols}
                      onChange={(e) => setCols(Number(e.target.value))}
                      title="Cols"
                      className="w-1/2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Seat Prefix &amp; Order
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={seatPrefix}
                      onChange={(e) => setSeatPrefix(e.target.value)}
                      placeholder="e.g. L-"
                      className="w-1/2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <select
                      value={numberingDirection}
                      onChange={(e) =>
                        setNumberingDirection(e.target.value as "ltr" | "rtl")
                      }
                      title="Seat Numbering Direction"
                      className="w-1/2 px-1.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="ltr">L → R</option>
                      <option value="rtl">R → L</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={walkwayGap}
                      onChange={(e) => setWalkwayGap(e.target.checked)}
                    />
                    <span>Walkway Gap</span>
                  </label>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Section
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Section List Quick Edit & Delete */}
          {zoneMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {zoneMsg}
            </div>
          )}
          {zones.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {zones.map((z) => (
                  <div
                    key={z.id}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border text-xs font-medium ${
                      editingZoneId === z.id
                        ? "border-emerald-500 ring-1 ring-emerald-500"
                        : "border-slate-200"
                    }`}
                  >
                    <Armchair className="w-3.5 h-3.5 text-emerald-700" />
                    <span>
                      {z.floor_name || "Floor 1"} &bull; {z.zone_name} ({z.position || "full"}
                      , R{z.start_row || 1}, {z.layout_rows}&times;{z.layout_cols})
                    </span>
                    <button
                      type="button"
                      onClick={() => startEditZone(z)}
                      title="Edit Section"
                      className="text-emerald-700 hover:text-emerald-900"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteZone(z.id)}
                      title="Delete Section"
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {editingZoneId && (
                <form
                  onSubmit={handleSaveZoneEdit}
                  className="bg-white rounded-xl border border-emerald-300 p-4 shadow-sm space-y-3"
                >
                  <div className="text-xs font-bold text-emerald-900">
                    Edit Section
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Floor Name
                      </label>
                      <input
                        type="text"
                        required
                        value={editZoneFloor}
                        onChange={(e) => setEditZoneFloor(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Section Name
                      </label>
                      <input
                        type="text"
                        required
                        value={editZoneName}
                        onChange={(e) => setEditZoneName(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Row Band
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={editZoneBand}
                        onChange={(e) => setEditZoneBand(Number(e.target.value) || 1)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Start Row
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={editZoneStartRow}
                        onChange={(e) =>
                          setEditZoneStartRow(Math.max(1, Number(e.target.value) || 1))
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Position
                      </label>
                      <select
                        value={editZonePos}
                        onChange={(e) =>
                          setEditZonePos(
                            e.target.value as "left" | "middle" | "right" | "full"
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="full">Full Width</option>
                        <option value="left">Left</option>
                        <option value="middle">Middle</option>
                        <option value="right">Right</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Rows
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={editZoneRows}
                        onChange={(e) => setEditZoneRows(Number(e.target.value) || 1)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Cols
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={editZoneCols}
                        onChange={(e) => setEditZoneCols(Number(e.target.value) || 1)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Seat Numbering
                      </label>
                      <select
                        value={editRenumberDirection}
                        onChange={(e) =>
                          setEditRenumberDirection(
                            e.target.value as "" | "ltr" | "rtl"
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Keep Existing</option>
                        <option value="ltr">Renumber L → R</option>
                        <option value="rtl">Renumber R → L</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingZoneId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* 3. Seat Tagging Brush Palette + Range Helper */}
          {zones.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1 mr-1">
                  <Paintbrush className="w-3.5 h-3.5 text-emerald-700" />
                  Seat Tag Brush (click seat, Row header, or Col header):
                </span>
                {BRUSHES.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBrush(b.id)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all ${
                      b.colorClass
                    } ${brush === b.id ? "ring-2 ring-emerald-700 scale-105" : "opacity-80 hover:opacity-100"}`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {brush !== "vip_assign" && (
                <form
                  onSubmit={handleApplyRange}
                  className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs"
                >
                  <span className="font-semibold text-slate-700">
                    Bulk Apply Brush to Block:
                  </span>
                  <select
                    value={rangeZoneId}
                    onChange={(e) => setRangeZoneId(e.target.value)}
                    className="px-2 py-1 border border-slate-300 rounded bg-white"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.zone_name}
                      </option>
                    ))}
                  </select>
                  <span>Rows</span>
                  <input
                    type="number"
                    min={1}
                    value={rangeRowFrom}
                    onChange={(e) => setRangeRowFrom(Number(e.target.value))}
                    className="w-14 px-2 py-1 border border-slate-300 rounded"
                  />
                  <span>to</span>
                  <input
                    type="number"
                    min={1}
                    value={rangeRowTo}
                    onChange={(e) => setRangeRowTo(Number(e.target.value))}
                    className="w-14 px-2 py-1 border border-slate-300 rounded"
                  />
                  <span>Cols</span>
                  <input
                    type="number"
                    min={1}
                    value={rangeColFrom}
                    onChange={(e) => setRangeColFrom(Number(e.target.value))}
                    className="w-14 px-2 py-1 border border-slate-300 rounded"
                  />
                  <span>to</span>
                  <input
                    type="number"
                    min={1}
                    value={rangeColTo}
                    onChange={(e) => setRangeColTo(Number(e.target.value))}
                    className="w-14 px-2 py-1 border border-slate-300 rounded"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                  >
                    Apply to Block
                  </button>
                </form>
              )}
            </div>
          )}

          {/* VIP Permanent Seat Assignment Bar */}
          {selectedSeat && brush === "vip_assign" && (
            <form
              onSubmit={handleAssignVip}
              className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                <Crown className="w-4 h-4 text-amber-600" />
                <span>
                  Selected Seat: {selectedSeat.seat_number} (Current VIP:{" "}
                  {selectedSeat.vip_its_number || "None"})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={vipIts}
                  onChange={(e) => setVipIts(e.target.value)}
                  placeholder="VIP ITS Number (blank to clear)"
                  className="px-3 py-1.5 text-sm border border-amber-300 rounded-lg bg-white"
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                >
                  Save VIP Seat
                </button>
              </div>
            </form>
          )}

          <SeatPicker
            zones={zones}
            selectedSeatId={selectedSeat?.id || null}
            onSelectSeat={handleSeatClick}
            onSelectBulkSeats={handleBulkSeatsClick}
            onToggleWalkwayGap={handleToggleWalkwayGap}
            adminMode
          />
            </>
          )}
        </div>
      )}
    </PortalShell>
  );
}
