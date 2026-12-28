"use client";

import { Armchair, Ban, Crown, Lock, Star, UserCheck } from "lucide-react";
import type { Seat, SeatType, SeatZone } from "@/types/database";

const SEAT_BUTTON_W = 60; // width per seat cell in px
const SEAT_BUTTON_H = 46; // height per seat cell in px
const SEAT_GAP_PX = 4;

function getSeatStyle(
  seat: Seat,
  isSelected: boolean,
  isMySeat: boolean,
  adminMode: boolean
): { className: string; isAisle: boolean; isBlocked: boolean; isOccupied: boolean } {
  const seatType: SeatType = seat.seat_type || "general";
  const isAisle = seatType === "aisle";
  const isBlocked = seatType === "blocked";
  const isOccupied = Boolean(seat.is_occupied) && !adminMode && !isMySeat;
  const isVip = Boolean(seat.vip_its_number) || seatType === "vip";

  if (isAisle) {
    return {
      isAisle: true,
      isBlocked: false,
      isOccupied: !adminMode,
      className: adminMode
        ? "border border-dashed border-slate-300 bg-slate-50/40 text-slate-400 hover:border-emerald-400"
        : "border-transparent bg-transparent pointer-events-none opacity-0",
    };
  }

  if (isBlocked) {
    return {
      isAisle: false,
      isBlocked: true,
      isOccupied: !adminMode,
      className: adminMode
        ? "bg-slate-700 border-slate-800 text-slate-200 hover:bg-slate-600"
        : "bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed",
    };
  }

  if (isOccupied) {
    return {
      isAisle: false,
      isBlocked: false,
      isOccupied: true,
      className: "bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed",
    };
  }

  if (isMySeat) {
    return {
      isAisle: false,
      isBlocked: false,
      isOccupied: false,
      className:
        "bg-emerald-700 border-amber-400 ring-2 ring-amber-400 text-white shadow-md scale-105",
    };
  }

  if (isSelected) {
    return {
      isAisle: false,
      isBlocked: false,
      isOccupied: false,
      className: "bg-emerald-600 border-emerald-800 text-white shadow-md scale-105",
    };
  }

  switch (seatType) {
    case "vip":
      return {
        isAisle: false,
        isBlocked: false,
        isOccupied: false,
        className: "bg-amber-100 border-amber-500 text-amber-950 hover:bg-amber-200",
      };
    case "jaali":
      return {
        isAisle: false,
        isBlocked: false,
        isOccupied: false,
        className: "bg-teal-100 border-teal-500 text-teal-950 hover:bg-teal-200",
      };
    case "chair":
      return {
        isAisle: false,
        isBlocked: false,
        isOccupied: false,
        className: "bg-sky-100 border-sky-500 text-sky-950 hover:bg-sky-200",
      };
    case "plus_child":
      return {
        isAisle: false,
        isBlocked: false,
        isOccupied: false,
        className: "bg-orange-100 border-orange-500 text-orange-950 hover:bg-orange-200",
      };
    case "child":
      return {
        isAisle: false,
        isBlocked: false,
        isOccupied: false,
        className: "bg-yellow-100 border-yellow-500 text-yellow-950 hover:bg-yellow-200",
      };
    default:
      return {
        isAisle: false,
        isBlocked: false,
        isOccupied: false,
        className: isVip
          ? "bg-amber-100 border-amber-500 text-amber-950 hover:bg-amber-200"
          : "bg-emerald-50 border-emerald-400 text-emerald-900 hover:bg-emerald-200",
      };
  }
}

export function SeatPicker({
  zones,
  selectedSeatId,
  mySeatId = null,
  onSelectSeat,
  onSelectBulkSeats,
  onToggleWalkwayGap,
  adminMode = false,
}: {
  zones: SeatZone[];
  selectedSeatId: string | null;
  mySeatId?: string | null;
  onSelectSeat: (seat: Seat) => void;
  onSelectBulkSeats?: (seatIds: string[]) => void;
  onToggleWalkwayGap?: (floorName: string, rowBand: number, nextGap: boolean) => void;
  adminMode?: boolean;
}) {
  if (zones.length === 0) {
    return (
      <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-600">
        No seating sections are configured or eligible for this member profile.
      </div>
    );
  }

  // Group zones by floor_name -> row_band
  const floorsMap = new Map<string, Map<number, SeatZone[]>>();
  for (const z of zones) {
    const floor = z.floor_name || "Floor 1";
    const band = z.row_band || 1;
    if (!floorsMap.has(floor)) floorsMap.set(floor, new Map());
    const bandMap = floorsMap.get(floor)!;
    if (!bandMap.has(band)) bandMap.set(band, []);
    bandMap.get(band)!.push(z);
  }

  const renderSectionRow = (
    zone: SeatZone,
    globalRow: number,
    showRowButton: boolean
  ) => {
    const startRow = zone.start_row || 1;
    const localRow = globalRow - startRow + 1;
    const inRange = localRow >= 1 && localRow <= zone.layout_rows;
    const rowWidth =
      zone.layout_cols * SEAT_BUTTON_W + (zone.layout_cols - 1) * SEAT_GAP_PX;

    if (!inRange) {
      return (
        <div
          key={`${zone.id}-empty-${globalRow}`}
          style={{ width: `${rowWidth}px`, height: `${SEAT_BUTTON_H}px` }}
          className="shrink-0"
        />
      );
    }

    const rowSeats = (zone.seats || [])
      .filter((s) => s.grid_y === localRow)
      .sort((a, b) => a.grid_x - b.grid_x);

    return (
      <div
        key={`${zone.id}-row-${globalRow}`}
        className="flex items-center shrink-0"
        style={{ gap: `${SEAT_GAP_PX}px` }}
      >
        {showRowButton && adminMode && onSelectBulkSeats && (
          <button
            type="button"
            onClick={() => onSelectBulkSeats(rowSeats.map((s) => s.id))}
            title={`Mark entire Row ${globalRow} in ${zone.zone_name}`}
            className="w-7 h-7 rounded bg-slate-100 hover:bg-emerald-100 text-[10px] font-bold text-slate-600 border border-slate-300 shrink-0 mr-1"
          >
            R{globalRow}
          </button>
        )}
        {rowSeats.map((seat) => {
          const isSelected = seat.id === selectedSeatId;
          const isMySeat = Boolean(mySeatId && seat.id === mySeatId);
          const meta = getSeatStyle(seat, isSelected, isMySeat, adminMode);
          const isVip = Boolean(seat.vip_its_number) || seat.seat_type === "vip";

          return (
            <button
              key={seat.id}
              type="button"
              disabled={!adminMode && (meta.isOccupied || meta.isAisle || meta.isBlocked)}
              onClick={() => onSelectSeat(seat)}
              style={{
                width: `${SEAT_BUTTON_W}px`,
                height: `${SEAT_BUTTON_H}px`,
              }}
              title={
                isMySeat
                  ? `Your Assigned Seat: ${seat.seat_number}`
                  : seat.vip_its_number
                  ? `Seat ${seat.seat_number} — VIP ITS ${seat.vip_its_number}`
                  : `${seat.seat_number} (${seat.seat_type})`
              }
              className={`rounded-lg border text-[10px] font-semibold flex flex-col items-center justify-center transition-all shrink-0 ${meta.className}`}
            >
              {meta.isAisle ? (
                <span className="text-[9px]">Space</span>
              ) : meta.isBlocked ? (
                <Ban className="w-3.5 h-3.5" />
              ) : isMySeat ? (
                <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
              ) : meta.isOccupied ? (
                <Lock className="w-3 h-3" />
              ) : isSelected ? (
                <UserCheck className="w-3.5 h-3.5" />
              ) : isVip ? (
                <Crown className="w-3 h-3" />
              ) : (
                <Armchair className="w-3 h-3" />
              )}
              {!meta.isAisle && (
                <span className="leading-tight mt-0.5 text-[10px] font-bold px-0.5 whitespace-nowrap">
                  {seat.seat_number}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-700 bg-slate-50 py-2 px-3 rounded-lg border border-slate-200">
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-emerald-50 border border-emerald-400 inline-block" />
          General
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-teal-100 border border-teal-500 inline-block" />
          Jaali
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-sky-100 border border-sky-500 inline-block" />
          Chair
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-orange-100 border border-orange-500 inline-block" />
          +Child
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-yellow-100 border border-yellow-500 inline-block" />
          Child
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-amber-100 border border-amber-500 inline-block" />
          VIP
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-emerald-600 inline-block" />
          Selected
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-emerald-700 border border-amber-400 ring-1 ring-amber-400 inline-flex items-center justify-center text-amber-300">
            <Star className="w-2.5 h-2.5 fill-amber-300" />
          </span>
          Your Seat
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-slate-200 border border-slate-300 inline-flex items-center justify-center text-slate-600">
            <Lock className="w-2.5 h-2.5" />
          </span>
          Occupied / Locked
        </span>
      </div>

      {Array.from(floorsMap.entries()).map(([floorName, bandMap]) => (
        <div
          key={floorName}
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4 overflow-x-auto"
        >
          {/* Movie-theater style stage banner */}
          <div className="w-full py-2 px-4 rounded-t-xl bg-gradient-to-b from-emerald-900 to-emerald-800 text-center text-amber-200 text-xs font-semibold tracking-widest uppercase shadow-inner">
            Qibla / Front — {floorName}
          </div>

          {Array.from(bandMap.entries())
            .sort(([a], [b]) => a - b)
            .map(([bandNum, bandZones]) => {
              const leftZone = bandZones.find((z) => z.position === "left");
              const middleZone = bandZones.find((z) => z.position === "middle");
              const rightZone = bandZones.find((z) => z.position === "right");
              const fullZones = bandZones.filter(
                (z) => !z.position || z.position === "full"
              );

              const hasSplitPositions = Boolean(leftZone || middleZone || rightZone);
              const walkwayGap = bandZones.every((z) => z.walkway_gap !== false);

              if (!hasSplitPositions) {
                return (
                  <div key={`${floorName}-${bandNum}`} className="space-y-4">
                    {fullZones.map((zone) => {
                      const startRow = zone.start_row || 1;
                      const endRow = startRow + zone.layout_rows - 1;
                      return (
                        <div key={zone.id} className="space-y-1.5 min-w-max mx-auto">
                          <div className="text-xs font-bold text-slate-700 text-center">
                            {zone.zone_name}
                          </div>
                          {adminMode && onSelectBulkSeats && (
                            <div
                              className="flex items-center pl-8"
                              style={{ gap: `${SEAT_GAP_PX}px` }}
                            >
                              {Array.from({ length: zone.layout_cols }, (_, i) => i + 1).map(
                                (col) => (
                                  <button
                                    key={col}
                                    type="button"
                                    onClick={() =>
                                      onSelectBulkSeats(
                                        (zone.seats || [])
                                          .filter((s) => s.grid_x === col)
                                          .map((s) => s.id)
                                      )
                                    }
                                    style={{ width: `${SEAT_BUTTON_W}px` }}
                                    title={`Mark entire Column ${col}`}
                                    className="h-5 rounded bg-slate-100 hover:bg-emerald-100 text-[10px] font-bold text-slate-600 border border-slate-300"
                                  >
                                    C{col}
                                  </button>
                                )
                              )}
                            </div>
                          )}
                          <div className="flex flex-col" style={{ gap: `${SEAT_GAP_PX}px` }}>
                            {Array.from(
                              { length: endRow - startRow + 1 },
                              (_, idx) => startRow + idx
                            ).map((r) => renderSectionRow(zone, r, true))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              const activeSections = [leftZone, middleZone, rightZone].filter(
                Boolean
              ) as SeatZone[];
              const minRow = Math.min(...activeSections.map((z) => z.start_row || 1));
              const maxRow = Math.max(
                ...activeSections.map((z) => (z.start_row || 1) + z.layout_rows - 1)
              );

              return (
                <div key={`${floorName}-${bandNum}`} className="space-y-2 min-w-max mx-auto">
                  {/* Band header + Walkway Gap toggle in Admin mode */}
                  <div className="flex items-center justify-between gap-4 text-xs text-slate-600 pb-1 border-b border-slate-100">
                    <span className="font-semibold">
                      Row Band {bandNum}:{" "}
                      {activeSections.map((s) => s.zone_name).join(" • ")}
                    </span>
                    {adminMode && onToggleWalkwayGap && (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleWalkwayGap(floorName, bandNum, !walkwayGap)
                        }
                        className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold"
                      >
                        Walkway Gap Between Sections: {walkwayGap ? "Y" : "N"}
                      </button>
                    )}
                  </div>

                  {/* Column headers for collective selection in Admin mode */}
                  {adminMode && onSelectBulkSeats && (
                    <div
                      className="flex items-center"
                      style={{ gap: walkwayGap ? "28px" : `${SEAT_GAP_PX}px` }}
                    >
                      {activeSections.map((sec, sIdx) => (
                        <div
                          key={sec.id}
                          className={`flex items-center ${sIdx === 0 ? "pl-8" : ""}`}
                          style={{ gap: `${SEAT_GAP_PX}px` }}
                        >
                          {Array.from({ length: sec.layout_cols }, (_, i) => i + 1).map(
                            (col) => (
                              <button
                                key={col}
                                type="button"
                                onClick={() =>
                                  onSelectBulkSeats(
                                    (sec.seats || [])
                                      .filter((s) => s.grid_x === col)
                                      .map((s) => s.id)
                                  )
                                }
                                style={{ width: `${SEAT_BUTTON_W}px` }}
                                title={`Mark entire Column ${col} in ${sec.zone_name}`}
                                className="h-5 rounded bg-slate-100 hover:bg-emerald-100 text-[10px] font-bold text-slate-600 border border-slate-300 shrink-0"
                              >
                                C{col}
                              </button>
                            )
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Row-by-row aligned theater grid */}
                  <div className="flex flex-col" style={{ gap: `${SEAT_GAP_PX}px` }}>
                    {Array.from(
                      { length: maxRow - minRow + 1 },
                      (_, idx) => minRow + idx
                    ).map((globalRow) => (
                      <div
                        key={globalRow}
                        className="flex items-center"
                        style={{ gap: walkwayGap ? "28px" : `${SEAT_GAP_PX}px` }}
                      >
                        {leftZone && (
                          <div className="flex items-center">
                            {renderSectionRow(leftZone, globalRow, true)}
                          </div>
                        )}
                        {middleZone && (
                          <div className="flex items-center">
                            {renderSectionRow(middleZone, globalRow, !leftZone)}
                          </div>
                        )}
                        {rightZone && (
                          <div className="flex items-center">
                            {renderSectionRow(
                              rightZone,
                              globalRow,
                              !leftZone && !middleZone
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
        </div>
      ))}
    </div>
  );
}
