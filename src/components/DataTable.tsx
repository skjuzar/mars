"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ColumnDef,
  ColumnFiltersState,
  ColumnOrderState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  SortingState,
  useReactTable,
  VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  searchPlaceholder?: string;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  preferenceKey?: string;
  pinnedColumns?: string[];
  defaultHiddenColumns?: string[];
}

function getColId<TData, TValue>(col: ColumnDef<TData, TValue>): string {
  if (col.id) return col.id;
  if ("accessorKey" in col && typeof col.accessorKey === "string") {
    return col.accessorKey;
  }
  return typeof col.header === "string" ? col.header : "";
}

function getColLabel<TData, TValue>(col: ColumnDef<TData, TValue>): string {
  if (typeof col.header === "string") return col.header;
  return getColId(col);
}

function mergeColumnOrder(
  savedOrder: string[],
  allIds: string[],
  pinnedSet: Set<string>
): string[] {
  const validAllSet = new Set(allIds);
  const nonPinnedAll = allIds.filter((id) => !pinnedSet.has(id));
  const pinnedAll = allIds.filter((id) => pinnedSet.has(id));

  const orderedNonPinned: string[] = [];
  const seen = new Set<string>();
  for (const id of savedOrder) {
    if (validAllSet.has(id) && !pinnedSet.has(id) && !seen.has(id)) {
      orderedNonPinned.push(id);
      seen.add(id);
    }
  }
  for (const id of nonPinnedAll) {
    if (!seen.has(id)) {
      orderedNonPinned.push(id);
      seen.add(id);
    }
  }
  return [...orderedNonPinned, ...pinnedAll];
}

export function DataTable<TData, TValue>({
  columns,
  data,
  searchPlaceholder = "Global search...",
  defaultPageSize = 15,
  pageSizeOptions = [15, 25, 50, 100],
  preferenceKey,
  pinnedColumns = [],
  defaultHiddenColumns = [],
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");

  const panelRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const loadedKeyRef = useRef<string | null>(null);

  const pinnedSet = useMemo(() => new Set(pinnedColumns), [pinnedColumns]);
  const allColumnIds = useMemo(
    () => columns.map(getColId).filter(Boolean),
    [columns]
  );
  const colLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const col of columns) {
      const id = getColId(col);
      if (id) map.set(id, getColLabel(col));
    }
    return map;
  }, [columns]);

  const applyPreferences = useCallback(
    (savedOrder: string[], hiddenCols: string[]) => {
      const mergedOrder = mergeColumnOrder(savedOrder, allColumnIds, pinnedSet);
      const hiddenSet = new Set(hiddenCols);
      const vis: VisibilityState = {};
      for (const id of allColumnIds) {
        if (!pinnedSet.has(id) && hiddenSet.has(id)) {
          vis[id] = false;
        }
      }
      // Ensure at least one non-pinned column stays visible
      const nonPinned = allColumnIds.filter((id) => !pinnedSet.has(id));
      const visibleCount = nonPinned.filter((id) => vis[id] !== false).length;
      if (visibleCount === 0 && nonPinned.length > 0) {
        delete vis[nonPinned[0]];
      }
      setColumnOrder(mergedOrder);
      setColumnVisibility(vis);
    },
    [allColumnIds, pinnedSet]
  );

  useEffect(() => {
    if (!preferenceKey || allColumnIds.length === 0) return;

    // Instant local cache restore
    try {
      const raw = localStorage.getItem(`dt_pref_${preferenceKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          columnOrder?: string[];
          hiddenColumns?: string[];
        };
        applyPreferences(parsed.columnOrder || [], parsed.hiddenColumns || []);
      } else {
        applyPreferences([], defaultHiddenColumns);
      }
    } catch {
      applyPreferences([], defaultHiddenColumns);
    }

    if (loadedKeyRef.current === `${preferenceKey}:${allColumnIds.join(",")}`) {
      return;
    }
    loadedKeyRef.current = `${preferenceKey}:${allColumnIds.join(",")}`;

    fetch(`/api/user-table-preferences?tableKey=${encodeURIComponent(preferenceKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const serverOrder = Array.isArray(d.columnOrder) ? d.columnOrder : [];
        const serverHidden = Array.isArray(d.hiddenColumns) ? d.hiddenColumns : [];
        if (serverOrder.length > 0 || serverHidden.length > 0) {
          applyPreferences(serverOrder, serverHidden);
          try {
            localStorage.setItem(
              `dt_pref_${preferenceKey}`,
              JSON.stringify({ columnOrder: serverOrder, hiddenColumns: serverHidden })
            );
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {});
  }, [preferenceKey, allColumnIds, applyPreferences]);

  const persistPreferences = useCallback(
    (nextOrder: string[], nextVisibility: VisibilityState) => {
      if (!preferenceKey) return;
      const hiddenColumns = Object.entries(nextVisibility)
        .filter(([, visible]) => visible === false)
        .map(([id]) => id);

      try {
        localStorage.setItem(
          `dt_pref_${preferenceKey}`,
          JSON.stringify({ columnOrder: nextOrder, hiddenColumns })
        );
      } catch {
        // ignore
      }

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setSaveStatus("saving");
      saveTimerRef.current = window.setTimeout(async () => {
        try {
          const res = await fetch("/api/user-table-preferences", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              tableKey: preferenceKey,
              columnOrder: nextOrder,
              hiddenColumns,
            }),
          });
          if (res.ok) {
            setSaveStatus("saved");
            window.setTimeout(() => setSaveStatus("idle"), 1500);
          } else {
            setSaveStatus("idle");
          }
        } catch {
          setSaveStatus("idle");
        }
      }, 300);
    },
    [preferenceKey]
  );

  useEffect(() => {
    if (!columnsOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setColumnsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setColumnsOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [columnsOpen]);

  const effectiveOrder = useMemo(
    () =>
      columnOrder.length > 0
        ? mergeColumnOrder(columnOrder, allColumnIds, pinnedSet)
        : allColumnIds,
    [columnOrder, allColumnIds, pinnedSet]
  );

  const customizableOrder = useMemo(
    () => effectiveOrder.filter((id) => !pinnedSet.has(id)),
    [effectiveOrder, pinnedSet]
  );

  const visibleCustomizableCount = useMemo(
    () =>
      customizableOrder.filter((id) => columnVisibility[id] !== false).length,
    [customizableOrder, columnVisibility]
  );

  const handleToggleColumn = (id: string) => {
    const currentlyVisible = columnVisibility[id] !== false;
    if (currentlyVisible && visibleCustomizableCount <= 1) {
      return; // Keep at least 1 data column visible
    }
    const nextVis: VisibilityState = { ...columnVisibility };
    if (currentlyVisible) {
      nextVis[id] = false;
    } else {
      delete nextVis[id];
    }
    setColumnVisibility(nextVis);
    persistPreferences(effectiveOrder, nextVis);
  };

  const handleMoveColumn = (id: string, direction: "up" | "down") => {
    const idx = customizableOrder.indexOf(id);
    if (idx === -1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= customizableOrder.length) return;

    const nextCustomizable = [...customizableOrder];
    const [moved] = nextCustomizable.splice(idx, 1);
    nextCustomizable.splice(targetIdx, 0, moved);

    const pinnedAll = allColumnIds.filter((c) => pinnedSet.has(c));
    const nextOrder = [...nextCustomizable, ...pinnedAll];
    setColumnOrder(nextOrder);
    persistPreferences(nextOrder, columnVisibility);
  };

  const handleResetColumns = () => {
    const defaultOrder = mergeColumnOrder([], allColumnIds, pinnedSet);
    const defaultVis: VisibilityState = {};
    for (const id of defaultHiddenColumns) {
      if (!pinnedSet.has(id) && allColumnIds.includes(id)) {
        defaultVis[id] = false;
      }
    }
    setColumnOrder(defaultOrder);
    setColumnVisibility(defaultVis);
    persistPreferences(defaultOrder, defaultVis);
  };

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnFilters,
      globalFilter,
      ...(preferenceKey ? { columnOrder: effectiveOrder, columnVisibility } : {}),
    },
    enableMultiSort: true,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    ...(preferenceKey
      ? {
          onColumnOrderChange: setColumnOrder,
          onColumnVisibilityChange: setColumnVisibility,
        }
      : {}),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: { pageSize: defaultPageSize },
    },
  });

  const hiddenCount = customizableOrder.length - visibleCustomizableCount;

  const renderPaginationBar = () => (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
      <div className="flex items-center gap-2">
        <span className="font-medium text-slate-700">
          Page {table.getState().pagination.pageIndex + 1} of{" "}
          {Math.max(1, table.getPageCount())}
        </span>
        <span className="text-slate-400">&bull;</span>
        <span>{table.getFilteredRowModel().rows.length} record(s)</span>
      </div>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5">
          <span>Rows:</span>
          <select
            value={table.getState().pagination.pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
            aria-label="Rows per page"
            className="px-2 py-1 rounded border border-slate-300 bg-white text-xs text-slate-700"
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            title="Previous Page"
            className="p-1.5 rounded border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-100"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            title="Next Page"
            className="p-1.5 rounded border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-100"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalFilter ?? ""}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 bg-white"
            />
          </div>

          {preferenceKey && (
            <div className="relative" ref={panelRef}>
              <button
                type="button"
                onClick={() => setColumnsOpen((prev) => !prev)}
                aria-expanded={columnsOpen}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  columnsOpen || hiddenCount > 0
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Columns</span>
                {hiddenCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-700 text-white text-[10px]">
                    {visibleCustomizableCount}/{customizableOrder.length}
                  </span>
                )}
              </button>

              {columnsOpen && (
                <div className="fixed inset-x-3 bottom-20 sm:absolute sm:inset-auto sm:left-0 sm:mt-1.5 sm:w-72 bg-white rounded-xl border border-slate-200 shadow-xl z-50 overflow-hidden">
                  <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        Customize Columns
                      </span>
                      {saveStatus === "saving" && (
                        <span className="text-[11px] text-slate-500">Saving...</span>
                      )}
                      {saveStatus === "saved" && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 font-medium">
                          <Check className="w-3 h-3" /> Saved
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setColumnsOpen(false)}
                      aria-label="Close columns panel"
                      className="p-1 rounded text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 p-1.5">
                    {customizableOrder.map((id, idx) => {
                      const visible = columnVisibility[id] !== false;
                      const disableHide = visible && visibleCustomizableCount <= 1;
                      return (
                        <div
                          key={id}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50"
                        >
                          <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={visible}
                              disabled={disableHide}
                              onChange={() => handleToggleColumn(id)}
                              className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 disabled:opacity-40"
                            />
                            <span className="truncate">
                              {colLabelMap.get(id) || id}
                            </span>
                          </label>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveColumn(id, "up")}
                              disabled={idx === 0}
                              title="Move Left / Up"
                              aria-label={`Move ${colLabelMap.get(id) || id} up`}
                              className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveColumn(id, "down")}
                              disabled={idx === customizableOrder.length - 1}
                              title="Move Right / Down"
                              aria-label={`Move ${colLabelMap.get(id) || id} down`}
                              className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={handleResetColumns}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-emerald-700"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset to Default</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setColumnsOpen(false)}
                      className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="hidden md:block text-xs text-slate-500">
          Tip: Hold Shift to multi-sort columns
        </div>
      </div>

      {/* Top Pagination Bar (Desktop & Mobile) */}
      {renderPaginationBar()}

      {/* Desktop Table with Sticky Column Headers */}
      <div className="hidden md:block max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-xs uppercase text-slate-600">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const canFilter = header.column.getCanFilter();
                  return (
                    <th key={header.id} className="px-3 py-2.5 align-top font-semibold bg-slate-50">
                      {header.isPlaceholder ? null : (
                        <div className="space-y-1.5">
                          <div
                            onClick={
                              canSort
                                ? header.column.getToggleSortingHandler()
                                : undefined
                            }
                            className={`flex items-center gap-1 whitespace-nowrap ${
                              canSort ? "cursor-pointer select-none hover:text-emerald-800" : ""
                            }`}
                          >
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                            {canSort && <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                          </div>
                          {canFilter && (
                            <input
                              type="text"
                              value={(header.column.getFilterValue() as string) ?? ""}
                              onChange={(e) =>
                                header.column.setFilterValue(e.target.value)
                              }
                              placeholder="Filter..."
                              className="w-full px-2 py-1 text-[11px] font-normal normal-case border border-slate-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                            />
                          )}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-100">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, table.getVisibleLeafColumns().length)}
                  className="px-4 py-8 text-center text-slate-500"
                >
                  No matching records found.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="hover:bg-emerald-50/30 transition-colors">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-2.5 whitespace-nowrap">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Cards View (Option 1) */}
      <div className="md:hidden space-y-2.5">
        {table.getRowModel().rows.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            No matching records found.
          </div>
        ) : (
          table.getRowModel().rows.map((row) => {
            const visibleCells = row.getVisibleCells();
            const dataCells = visibleCells.filter(
              (c) => !pinnedSet.has(c.column.id)
            );
            const actionCells = visibleCells.filter((c) =>
              pinnedSet.has(c.column.id)
            );

            return (
              <div
                key={row.id}
                className="rounded-xl border border-slate-200 bg-white shadow-sm p-3.5 space-y-2.5"
              >
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  {dataCells.map((cell) => {
                    const label =
                      colLabelMap.get(cell.column.id) || cell.column.id;
                    return (
                      <div key={cell.id} className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {label}
                        </div>
                        <div className="text-slate-800 font-medium break-words">
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {actionCells.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                    {actionCells.map((cell) => (
                      <div key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Bottom Pagination on Mobile for convenient scrolling */}
        {table.getRowModel().rows.length > 5 && (
          <div className="pt-1">{renderPaginationBar()}</div>
        )}
      </div>
    </div>
  );
}
