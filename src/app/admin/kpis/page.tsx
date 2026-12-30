"use client";

import { useEffect, useState } from "react";
import {
  Armchair,
  BarChart3,
  Calculator,
  CalendarDays,
  Layers,
  UserX,
  Users,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { formatDualDate } from "@/lib/hijri";

import type { LqCapacityDemandSummary } from "@/lib/phase3-seating";

type KpiMenuId =
  | "seating"
  | "members"
  | "sherullah_quota"
  | "sherullah_unsigned"
  | "lq_capacity"
  | "rolling_attendance";

type SeatTypeKey =
  | "general"
  | "jaali"
  | "chair"
  | "plus_child"
  | "child"
  | "vip";

interface SectionKpi {
  id: string;
  zone_name: string;
  position: string;
  total: number;
  byType: Record<SeatTypeKey, number>;
}

interface FloorKpi {
  floor_name: string;
  total: number;
  byType: Record<SeatTypeKey, number>;
  sections: SectionKpi[];
}

interface HofMemberItem {
  hof_id: string;
  its_number: string;
  name: string;
  age: number;
  redX?: boolean;
}

interface MemberKpis {
  totalMembers: number;
  guestCount: number;
  chairCount: number;
  ageGroups: Record<"0-6" | "7-13" | "14-18" | "19-26" | "27-69" | ">=70", number>;
  ageThresholds?: {
    childMaxAge: number;
    adultMinAge: number;
    adultMaxAge: number;
  };
  hofGroups: {
    childLe6MultiAdult: { hofCount: number; members: HofMemberItem[] };
    childLe6SingleOrNoAdult: { hofCount: number; members: HofMemberItem[] };
  };
}

interface SherullahQuotaKpi {
  eventId: string;
  rawJaaliSeatsPerDay?: number;
  reservedJaaliPerDay?: number;
  jaaliSeatsPerDay: number;
  nonLqDays: number;
  weekendDays: number;
  totalSeatDays: number;
  eligibleDailyMembers: number;
  eligibleWeekendMembers: number;
  eligibleOtherMembers?: number;
  eligibleRequestingMembers?: number;
  weightedDemand: number;
  fairShareRate: number;
  dailyQuota: number;
  weekendQuota: number;
  allocatedSeatDays: number;
  bufferSeatDays: number;
  totalRegistered: number;
  ineligibleCount: number;
  ineligibleMembers: Array<{
    its_number: string;
    hof_id: string;
    name: string;
    reasons: string[];
  }>;
  eligibleQuotaMembers?: Array<{
    its_number: string;
    hof_id: string;
    name: string;
    signupType: string;
    isDaily: boolean;
    signedUpDays: number;
    calculatedQuota: number;
    assignedQuota: number;
  }>;
}

interface RollingDayAttendance {
  slotId: string;
  eventId: string;
  eventTitle: string;
  subEventName: string;
  eventDate: string;
  timeSlotLabel: string;
  attendanceCount: number;
  ageBreakdown: Record<"0-6" | "7-13" | "14-25" | "26-60" | ">60", number>;
  seatMasterEnabled: boolean;
  totalJaaliSeats: number;
  jaaliSeatsNotAssigned: number | null;
  membersNotSignedUp: number;
  totalMembers: number;
}

interface KpiResponse {
  versions: Array<{ id: string; version_name: string; is_active: boolean }>;
  collections?: Array<{ id: string; collection_name: string; is_active: boolean }>;
  selectedVersionId: string | null;
  totalCapacity: number;
  bySeatType: Record<SeatTypeKey, number>;
  byFloor: FloorKpi[];
  memberKpis?: MemberKpis;
  sherullahEvents?: Array<{ id: string; title: string; sherullah_phase?: string }>;
  sherullahQuotaKpi?: SherullahQuotaKpi | null;
  sherullahUnsignedKpi?: {
    eventId: string;
    totalEligibleMembers: number;
    signedUpCount: number;
    notSignedUpCount: number;
    ageGroups: {
      "7-13": number;
      "14-18": number;
      "19-26": number;
      "27-69": number;
      ">=70": number;
    };
    unsignedMembers: HofMemberItem[];
  } | null;
  lqCapacityDemand?: LqCapacityDemandSummary | null;
  rollingFiveDays?: RollingDayAttendance[];
  allowedKpis?: KpiMenuId[];
}

const SEAT_TYPE_META: Array<{
  key: SeatTypeKey;
  label: string;
  barColor: string;
  badgeClass: string;
}> = [
  {
    key: "general",
    label: "General",
    barColor: "bg-emerald-500",
    badgeClass: "bg-emerald-50 text-emerald-900 border-emerald-200",
  },
  {
    key: "jaali",
    label: "Jaali",
    barColor: "bg-teal-500",
    badgeClass: "bg-teal-50 text-teal-900 border-teal-200",
  },
  {
    key: "chair",
    label: "Chair",
    barColor: "bg-sky-500",
    badgeClass: "bg-sky-50 text-sky-900 border-sky-200",
  },
  {
    key: "plus_child",
    label: "+Child",
    barColor: "bg-orange-400",
    badgeClass: "bg-orange-50 text-orange-900 border-orange-200",
  },
  {
    key: "child",
    label: "Child",
    barColor: "bg-yellow-400",
    badgeClass: "bg-yellow-50 text-yellow-900 border-yellow-200",
  },
  {
    key: "vip",
    label: "VIP",
    barColor: "bg-amber-500",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
  },
];

const AGE_GROUPS: Array<{
  key: "0-6" | "7-13" | "14-18" | "19-26" | "27-69" | ">=70";
  label: string;
  color: string;
}> = [
  { key: "0-6", label: "0–6 yrs", color: "bg-amber-400" },
  { key: "7-13", label: "7–13 yrs", color: "bg-yellow-500" },
  { key: "14-18", label: "14–18 yrs", color: "bg-teal-500" },
  { key: "19-26", label: "19–26 yrs", color: "bg-sky-500" },
  { key: "27-69", label: "27–69 yrs", color: "bg-emerald-600" },
  { key: ">=70", label: "70+ yrs", color: "bg-purple-500" },
];

function StackedBar({
  total,
  byType,
}: {
  total: number;
  byType: Record<SeatTypeKey, number>;
}) {
  if (total <= 0) {
    return <div className="h-3 w-full rounded-full bg-slate-100" />;
  }
  return (
    <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
      {SEAT_TYPE_META.map((m) => {
        const count = byType[m.key] || 0;
        if (count === 0) return null;
        const pct = (count / total) * 100;
        return (
          <div
            key={m.key}
            style={{ width: `${pct}%` }}
            title={`${m.label}: ${count} (${pct.toFixed(1)}%)`}
            className={`${m.barColor} h-full transition-all`}
          />
        );
      })}
    </div>
  );
}

export default function AdminKpisPage() {
  const [activeKpi, setActiveKpi] = useState<KpiMenuId>("seating");
  const [data, setData] = useState<KpiResponse | null>(null);
  const [versionId, setVersionId] = useState<string>("");
  const [sherullahEventId, setSherullahEventId] = useState<string>("");
  const [ineligibleDrilldown, setIneligibleDrilldown] = useState<
    SherullahQuotaKpi["ineligibleMembers"] | null
  >(null);
  const [quotaAuditDrilldown, setQuotaAuditDrilldown] = useState<{
    title: string;
    members: NonNullable<SherullahQuotaKpi["eligibleQuotaMembers"]>;
  } | null>(null);
  const [drilldown, setDrilldown] = useState<{
    title: string;
    members: HofMemberItem[];
  } | null>(null);

  const [kpiForbidden, setKpiForbidden] = useState(false);

  const loadKpis = (targetVersionId?: string, targetEventId?: string) => {
    const params = new URLSearchParams();
    if (targetVersionId) params.set("versionId", targetVersionId);
    if (targetEventId) params.set("sherullahEventId", targetEventId);
    const qs = params.toString() ? `?${params.toString()}` : "";
    fetch(`/api/admin/kpis${qs}`)
      .then((r) => {
        if (r.status === 403) {
          setKpiForbidden(true);
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then((d: KpiResponse | null) => {
        if (d) {
          setKpiForbidden(false);
          setData(d);
          if (
            Array.isArray(d.allowedKpis) &&
            d.allowedKpis.length > 0 &&
            !d.allowedKpis.includes(activeKpi)
          ) {
            setActiveKpi(d.allowedKpis[0]);
          }
          if (!targetVersionId && d.selectedVersionId) {
            setVersionId(d.selectedVersionId);
          }
          if (!targetEventId && d.sherullahQuotaKpi?.eventId) {
            setSherullahEventId(d.sherullahQuotaKpi.eventId);
          }
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadKpis();
  }, []);

  const allKpiMenuItems: Array<{
    id: KpiMenuId;
    label: string;
    desc: string;
    icon: React.ElementType;
  }> = [
    {
      id: "seating",
      label: "Total Seating Capacity",
      desc: "By Floor, Section & Seat Type",
      icon: Armchair,
    },
    {
      id: "members",
      label: "Total Members",
      desc: "Guest, Chair, Age & HOF IDs",
      icon: Users,
    },
    {
      id: "sherullah_quota",
      label: "Sherullah Jaali Quota",
      desc: "Quota Calculation & Audit",
      icon: Calculator,
    },
    {
      id: "sherullah_unsigned",
      label: "Sherullah Not Signed Up",
      desc: "Unsigned Age Breakdown",
      icon: UserX,
    },
    {
      id: "lq_capacity",
      label: "Lailat-ul Qadr Capacity",
      desc: "Demand vs. Capacity by Type",
      icon: Layers,
    },
    {
      id: "rolling_attendance",
      label: "Rolling 5-Day Sign-up",
      desc: "Next 5 Event Days Breakdown",
      icon: CalendarDays,
    },
  ];

  const kpiMenuItems = data?.allowedKpis
    ? allKpiMenuItems.filter((item) => data.allowedKpis!.includes(item.id))
    : allKpiMenuItems;

  const mk = data?.memberKpis;
  const sq = data?.sherullahQuotaKpi;
  const su = data?.sherullahUnsignedKpi;
  const lq = data?.lqCapacityDemand;

  return (
    <PortalShell>
      <div className="space-y-6">
        <div className="flex items-center gap-2.5">
          <BarChart3 className="w-6 h-6 text-emerald-700" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Admin: Portal KPI&apos;s
            </h1>
            <p className="text-sm text-slate-600">
              Display-only graphical and numerical analytics. Select a KPI from the
              left menu.
            </p>
          </div>
        </div>

        {kpiForbidden ? (
          <div className="bg-white rounded-xl border border-rose-200 p-6 text-sm text-rose-700">
            Access Denied: You do not have permission to view Admin KPIs.
          </div>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left KPI Navigation Menu */}
          <aside className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-3 shadow-sm space-y-2">
            <div className="px-1 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Available KPI&apos;s
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-col gap-1.5">
              {kpiMenuItems.map((item) => {
                const Icon = item.icon;
                const selected = activeKpi === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveKpi(item.id);
                      loadKpis(versionId || undefined, sherullahEventId || undefined);
                    }}
                    className={`w-full min-h-[44px] text-left px-2.5 py-2 rounded-lg flex items-start gap-2 transition-colors ${
                      selected
                        ? "bg-emerald-800 text-white shadow-sm"
                        : "hover:bg-slate-100 text-slate-800 bg-slate-50/70 lg:bg-transparent"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        selected ? "text-amber-300" : "text-emerald-700"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold leading-tight">
                        {item.label}
                      </div>
                      <div
                        className={`hidden sm:block text-[11px] mt-0.5 ${
                          selected ? "text-emerald-100/90" : "text-slate-500"
                        }`}
                      >
                        {item.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right KPI Display Panel */}
          <section className="lg:col-span-9 space-y-6">
            {!data ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                Loading KPI metrics...
              </div>
            ) : activeKpi === "seating" ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                  <div>
                    <h2 className="font-bold text-slate-900">
                      Total Seating Capacity
                    </h2>
                    <p className="text-xs text-slate-500">
                      By Floor, Section, and Seat Type
                    </p>
                  </div>
                  {(data.versions.length > 0 || (data.collections?.length ?? 0) > 0) && (
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-emerald-700" />
                      <select
                        value={versionId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setVersionId(id);
                          loadKpis(id);
                        }}
                        className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-medium"
                      >
                        {data.collections && data.collections.length > 0 && (
                          <optgroup label="Active Seat Master Collections">
                            {data.collections.map((c) => (
                              <option key={c.id} value={`collection:${c.id}`}>
                                Collection: {c.collection_name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {data.versions.length > 0 && (
                          <optgroup label="Individual Seat Master Versions">
                            {data.versions.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.version_name} ({v.is_active ? "Active" : "Inactive"})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  )}
                </div>

                {/* Top Summary Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
                  <div className="col-span-2 sm:col-span-4 xl:col-span-1 bg-emerald-900 text-white rounded-xl p-4 shadow-sm">
                    <div className="text-xs text-emerald-200 font-semibold uppercase tracking-wide">
                      Total Capacity
                    </div>
                    <div className="text-3xl font-extrabold mt-1">
                      {data.totalCapacity}
                    </div>
                    <div className="text-[11px] text-emerald-200/80 mt-1">
                      {data.byFloor.length} Floor(s) &bull;{" "}
                      {data.byFloor.reduce((acc, f) => acc + f.sections.length, 0)}{" "}
                      Section(s)
                    </div>
                  </div>

                  {SEAT_TYPE_META.map((m) => {
                    const count = data.bySeatType[m.key] || 0;
                    const pct =
                      data.totalCapacity > 0
                        ? Math.round((count / data.totalCapacity) * 100)
                        : 0;
                    return (
                      <div
                        key={m.key}
                        className={`rounded-xl border p-4 shadow-sm ${m.badgeClass}`}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>{m.label}</span>
                          <span className="opacity-75">{pct}%</span>
                        </div>
                        <div className="text-2xl font-bold mt-1">{count}</div>
                        <div className="h-1.5 w-full rounded-full bg-white/70 mt-2 overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className={`h-full ${m.barColor}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Overall Capacity Mix Bar */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 text-sm">
                      Overall Capacity Distribution by Seat Type
                    </h3>
                    <span className="text-xs font-semibold text-slate-600">
                      Total: {data.totalCapacity} seats
                    </span>
                  </div>
                  <StackedBar total={data.totalCapacity} byType={data.bySeatType} />
                  <div className="flex flex-wrap gap-4 text-xs text-slate-700 pt-1">
                    {SEAT_TYPE_META.map((m) => (
                      <span key={m.key} className="flex items-center gap-1.5">
                        <span className={`w-3 h-3 rounded-sm ${m.barColor}`} />
                        <span className="font-medium">{m.label}:</span>
                        <span className="font-bold">
                          {data.bySeatType[m.key] || 0}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* By Floor Graphical Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.byFloor.map((floor) => {
                    const floorPct =
                      data.totalCapacity > 0
                        ? ((floor.total / data.totalCapacity) * 100).toFixed(1)
                        : "0.0";
                    return (
                      <div
                        key={floor.floor_name}
                        className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="font-bold text-slate-900">
                            {floor.floor_name}
                          </h3>
                          <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                            {floor.total} seats ({floorPct}%)
                          </span>
                        </div>
                        <StackedBar total={floor.total} byType={floor.byType} />
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1 text-center text-xs">
                          {SEAT_TYPE_META.map((m) => (
                            <div
                              key={m.key}
                              className="rounded-lg bg-slate-50 border border-slate-200 py-1.5 px-1"
                            >
                              <div className="text-[10px] text-slate-500">
                                {m.label}
                              </div>
                              <div className="font-bold text-slate-900">
                                {floor.byType[m.key] || 0}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Detailed Floor -> Section -> Seat Type Table */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3 overflow-x-auto">
                  <h3 className="font-bold text-slate-900 text-sm">
                    Detailed Breakdown: Floor &rarr; Section &rarr; Seat Type
                  </h3>
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                        <th className="py-2 pr-3">Floor</th>
                        <th className="py-2 pr-3">Section</th>
                        <th className="py-2 pr-3 w-36">Visual Mix</th>
                        {SEAT_TYPE_META.map((m) => (
                          <th key={m.key} className="py-2 px-2 text-right">
                            {m.label}
                          </th>
                        ))}
                        <th className="py-2 pl-3 text-right font-bold text-slate-800">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.byFloor.flatMap((floor) =>
                        floor.sections.map((sec) => (
                          <tr key={sec.id} className="hover:bg-slate-50">
                            <td className="py-2.5 pr-3 font-medium text-slate-700">
                              {floor.floor_name}
                            </td>
                            <td className="py-2.5 pr-3 font-semibold text-slate-900">
                              {sec.zone_name}{" "}
                              <span className="text-[10px] font-normal text-slate-400 capitalize">
                                ({sec.position})
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">
                              <StackedBar total={sec.total} byType={sec.byType} />
                            </td>
                            {SEAT_TYPE_META.map((m) => (
                              <td
                                key={m.key}
                                className="py-2.5 px-2 text-right tabular-nums text-slate-700"
                              >
                                {sec.byType[m.key] || 0}
                              </td>
                            ))}
                            <td className="py-2.5 pl-3 text-right font-bold text-emerald-800 tabular-nums">
                              {sec.total}
                            </td>
                          </tr>
                        ))
                      )}
                      {data.byFloor.length === 0 && (
                        <tr>
                          <td
                            colSpan={10}
                            className="py-6 text-center text-slate-500"
                          >
                            No sections configured for this Seat Master version yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {data.byFloor.length > 0 && (
                      <tfoot>
                        <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
                          <td colSpan={3} className="py-2.5 pr-3">
                            Grand Total
                          </td>
                          {SEAT_TYPE_META.map((m) => (
                            <td
                              key={m.key}
                              className="py-2.5 px-2 text-right tabular-nums"
                            >
                              {data.bySeatType[m.key] || 0}
                            </td>
                          ))}
                          <td className="py-2.5 pl-3 text-right text-emerald-800 tabular-nums">
                            {data.totalCapacity}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </>
            ) : (
              mk && (
                <>
                  {/* Member Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-emerald-900 text-white rounded-xl p-5 shadow-sm">
                      <div className="text-xs text-emerald-200 font-semibold uppercase tracking-wide">
                        Total Members
                      </div>
                      <div className="text-3xl font-extrabold mt-1">
                        {mk.totalMembers}
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-amber-200 p-5 shadow-sm">
                      <div className="text-xs text-amber-800 font-semibold uppercase tracking-wide">
                        Guest = Y
                      </div>
                      <div className="text-3xl font-extrabold text-slate-900 mt-1">
                        {mk.guestCount}
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-sky-200 p-5 shadow-sm">
                      <div className="text-xs text-sky-800 font-semibold uppercase tracking-wide">
                        Chair = Y
                      </div>
                      <div className="text-3xl font-extrabold text-slate-900 mt-1">
                        {mk.chairCount}
                      </div>
                    </div>
                  </div>

                  {/* Age Group Distribution (Graphical + Counts) */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                    <h2 className="font-bold text-slate-900 text-sm">
                      Members by Age Group
                    </h2>
                    <div className="space-y-3">
                      {AGE_GROUPS.map((g) => {
                        const count = mk.ageGroups[g.key] || 0;
                        const pct =
                          mk.totalMembers > 0
                            ? ((count / mk.totalMembers) * 100).toFixed(1)
                            : "0.0";
                        return (
                          <div key={g.key} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700">
                                {g.label}
                              </span>
                              <span className="font-bold text-slate-900">
                                {count} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                style={{ width: `${pct}%` }}
                                className={`h-full ${g.color} rounded-full`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Grouped by HOF ID (Clickable Drill-Down) */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
                    <div>
                      <h2 className="font-bold text-slate-900 text-sm">
                        Grouped by HOF ID (Click any count to view HOF ID, Name &amp; Age)
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {(() => {
                        const cMax = mk.ageThresholds?.childMaxAge ?? 6;
                        const aMin = mk.ageThresholds?.adultMinAge ?? 18;
                        const aMax = mk.ageThresholds?.adultMaxAge ?? 60;
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setDrilldown({
                                  title: `HOF IDs: Children <= ${cMax} with > 1 Adult (${aMin}–${aMax})`,
                                  members: mk.hofGroups.childLe6MultiAdult.members,
                                })
                              }
                              className="text-left p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 transition-colors"
                            >
                              <div className="text-xs font-semibold text-emerald-900">
                                Children &le; {cMax} &amp; &gt; 1 Adult (Age {aMin}–{aMax})
                              </div>
                              <div className="text-2xl font-extrabold text-emerald-950 mt-1">
                                {mk.hofGroups.childLe6MultiAdult.hofCount} HOF IDs
                              </div>
                              <div className="text-[11px] text-emerald-800 mt-1">
                                {mk.hofGroups.childLe6MultiAdult.members.length}{" "}
                                family member(s) &rarr; Click to view
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setDrilldown({
                                  title: `HOF IDs: Children <= ${cMax} with <= 1 Adult (${aMin}–${aMax})`,
                                  members:
                                    mk.hofGroups.childLe6SingleOrNoAdult.members,
                                })
                              }
                              className="text-left p-4 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 transition-colors"
                            >
                              <div className="text-xs font-semibold text-amber-900">
                                Children &le; {cMax} &amp; &le; 1 Adult (Age {aMin}–{aMax})
                              </div>
                              <div className="text-2xl font-extrabold text-amber-950 mt-1">
                                {mk.hofGroups.childLe6SingleOrNoAdult.hofCount} HOF IDs
                              </div>
                              <div className="text-[11px] text-amber-800 mt-1">
                                {mk.hofGroups.childLe6SingleOrNoAdult.members.length}{" "}
                                family member(s) &rarr; Click to view
                              </div>
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </>
              )
            )}

            {data && activeKpi === "rolling_attendance" && (
              <div className="space-y-4">
                <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                  <h2 className="font-bold text-slate-900">
                    Rolling 5 Event Days — Sign-up Breakdown
                  </h2>
                  <p className="text-xs text-slate-500">
                    Next 5 upcoming active event days with age distribution, unassigned
                    Jaali seats, and members not yet signed up.
                  </p>
                </div>

                {(data.rollingFiveDays || []).length === 0 ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                    No upcoming active event days found.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(data.rollingFiveDays || []).map((day) => {
                      const dual = formatDualDate(day.eventDate);
                      const ageBuckets: Array<{
                        key: "0-6" | "7-13" | "14-25" | "26-60" | ">60";
                        label: string;
                        bar: string;
                      }> = [
                        { key: "0-6", label: "Age 0–6", bar: "bg-sky-500" },
                        { key: "7-13", label: "Age 7–13", bar: "bg-indigo-500" },
                        { key: "14-25", label: "Age 14–25", bar: "bg-emerald-500" },
                        { key: "26-60", label: "Age 26–60", bar: "bg-amber-500" },
                        { key: ">60", label: "Age >60", bar: "bg-purple-500" },
                      ];
                      return (
                        <div
                          key={day.slotId}
                          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                            <div>
                              <h3 className="font-bold text-slate-900 text-base">
                                {day.eventTitle}
                                {day.subEventName ? ` — ${day.subEventName}` : ""}
                              </h3>
                              <p className="text-xs text-slate-600">
                                {dual.gregorian} ({dual.hijri}) &bull;{" "}
                                {day.timeSlotLabel}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2 text-xs">
                              <span className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold">
                                Sign-up: {day.attendanceCount}
                              </span>
                              {day.seatMasterEnabled &&
                                day.jaaliSeatsNotAssigned !== null && (
                                  <span className="px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                                    Jaali Unassigned: {day.jaaliSeatsNotAssigned} /{" "}
                                    {day.totalJaaliSeats}
                                  </span>
                                )}
                              <span className="px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 font-bold">
                                Not Signed Up: {day.membersNotSignedUp} /{" "}
                                {day.totalMembers}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                            {ageBuckets.map((b) => {
                              const cnt = day.ageBreakdown[b.key] || 0;
                              const pct =
                                day.attendanceCount > 0
                                  ? Math.round((cnt / day.attendanceCount) * 100)
                                  : 0;
                              return (
                                <div
                                  key={b.key}
                                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-slate-700">
                                      {b.label}
                                    </span>
                                    <span className="font-bold text-slate-900">
                                      {cnt}
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                                    <div
                                      className={`h-full ${b.bar}`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {pct}% of attendees
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {data && activeKpi === "sherullah_quota" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                  <div>
                    <h2 className="font-bold text-slate-900">
                      Sherullah Jaali Quota Calculation
                    </h2>
                    <p className="text-xs text-slate-500">
                      Per-member proportional quota based on actual confirmed
                      non-Lailat-ul-Qadr sign-up days and ineligibility audit.
                    </p>
                  </div>
                  {(data.sherullahEvents || []).length > 0 && (
                    <select
                      value={sherullahEventId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSherullahEventId(id);
                        loadKpis(versionId || undefined, id);
                      }}
                      className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-medium"
                    >
                      {(data.sherullahEvents || []).map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.title} ({ev.sherullah_phase || "phase_1"})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {!sq ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                    No Sherullah events found.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div className="bg-emerald-900 text-white rounded-xl p-4 shadow-sm">
                        <div className="text-[11px] text-emerald-200 font-semibold uppercase">
                          Registered
                        </div>
                        <div className="text-2xl font-extrabold mt-1">
                          {sq.totalRegistered}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setQuotaAuditDrilldown({
                            title: "Jaali Daily Requesting Members",
                            members: (sq.eligibleQuotaMembers || []).filter(
                              (m) => m.isDaily
                            ),
                          })
                        }
                        className="text-left bg-white rounded-xl border border-teal-200 p-4 shadow-sm hover:bg-teal-50/70 transition-colors"
                      >
                        <div className="text-[11px] text-teal-800 font-semibold uppercase">
                          Jaali Daily Req
                        </div>
                        <div className="text-2xl font-bold text-slate-900 mt-1">
                          {sq.eligibleDailyMembers}
                        </div>
                        <div className="text-[10px] text-teal-700 mt-0.5">
                          Click to view quotas &rarr;
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setQuotaAuditDrilldown({
                            title: "Jaali Non-Daily Requesting Members",
                            members: (sq.eligibleQuotaMembers || []).filter(
                              (m) => !m.isDaily
                            ),
                          })
                        }
                        className="text-left bg-white rounded-xl border border-sky-200 p-4 shadow-sm hover:bg-sky-50/70 transition-colors"
                      >
                        <div className="text-[11px] text-sky-800 font-semibold uppercase">
                          Jaali Non-Daily Req
                        </div>
                        <div className="text-2xl font-bold text-slate-900 mt-1">
                          {sq.eligibleWeekendMembers + (sq.eligibleOtherMembers || 0)}
                        </div>
                        <div className="text-[10px] text-sky-700 mt-0.5">
                          Click to view quotas &rarr;
                        </div>
                      </button>
                      <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-4 shadow-sm">
                        <div className="text-[11px] text-emerald-900 font-semibold uppercase">
                          Daily / Non-Daily Quota
                        </div>
                        <div className="text-2xl font-extrabold text-emerald-900 mt-1">
                          {sq.dailyQuota} / {sq.weekendQuota}
                        </div>
                        <div className="text-[10px] text-emerald-800 mt-0.5">
                          Non-Daily scales per member by signed-up days
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setIneligibleDrilldown(sq.ineligibleMembers)
                        }
                        className="text-left bg-rose-50 rounded-xl border border-rose-200 p-4 shadow-sm hover:bg-rose-100/70 transition-colors"
                      >
                        <div className="text-[11px] text-rose-900 font-semibold uppercase">
                          NE for Jaali
                        </div>
                        <div className="text-2xl font-extrabold text-rose-700 mt-1">
                          {sq.ineligibleCount}
                        </div>
                        <div className="text-[10px] text-rose-700 mt-0.5">
                          Click to audit reasons &rarr;
                        </div>
                      </button>
                    </div>

                    {/* Step-by-step Calculation Breakdown */}
                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
                      <h3 className="font-bold text-slate-900 text-sm">
                        Detailed Quota Calculation Breakdown
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                          <div className="font-semibold text-slate-700">
                            1. Supply (Jaali Seat-Days)
                          </div>
                          <div>
                            Net Jaali Seats per Day (J):{" "}
                            <strong>{sq.jaaliSeatsPerDay}</strong>
                            {sq.rawJaaliSeatsPerDay !== undefined &&
                              sq.reservedJaaliPerDay !== undefined && (
                                <span className="text-slate-500">
                                  {" "}
                                  ({sq.rawJaaliSeatsPerDay} total &minus;{" "}
                                  {sq.reservedJaaliPerDay} reserved/day)
                                </span>
                              )}
                          </div>
                          <div>
                            Non-Lailat-ul-Qadr Days (D_all):{" "}
                            <strong>{sq.nonLqDays}</strong> (Weekend days:{" "}
                            <strong>{sq.weekendDays}</strong>)
                          </div>
                          <div>
                            Total Seat-Days (C_total = J &times; D_all):{" "}
                            <strong>{sq.totalSeatDays}</strong>
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                          <div className="font-semibold text-slate-700">
                            2. Actual Sign-Up Demand &amp; Fair Share
                          </div>
                          <div>
                            Total Signed-Up Member-Days (W_total):{" "}
                            <strong>{sq.weightedDemand}</strong>
                            {sq.eligibleRequestingMembers !== undefined && (
                              <span className="text-slate-500">
                                {" "}
                                across {sq.eligibleRequestingMembers} eligible
                                members
                                {(sq.eligibleOtherMembers ?? 0) > 0
                                  ? ` (incl. ${sq.eligibleOtherMembers} LF/custom)`
                                  : ""}
                              </span>
                            )}
                          </div>
                          <div>
                            Fair Share Rate (r = min(100%, C_total / W_total)):{" "}
                            <strong>{(sq.fairShareRate * 100).toFixed(1)}%</strong>
                          </div>
                          <div>
                            Allocated vs Buffer Seat-Days:{" "}
                            <strong>{sq.allocatedSeatDays}</strong> allocated /{" "}
                            <strong>{sq.bufferSeatDays}</strong> buffer
                          </div>
                        </div>
                      </div>

                      <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-emerald-950 space-y-1">
                        <div className="font-semibold">
                          How Each Member&apos;s Jaali Quota Is Calculated
                        </div>
                        <p className="text-[11px] leading-relaxed text-emerald-900">
                          Each Jaali-eligible member&apos;s quota is calculated
                          individually from their{" "}
                          <strong>
                            actual confirmed non-Lailat-ul-Qadr sign-up days
                          </strong>{" "}
                          using{" "}
                          <code className="bg-white/80 px-1 py-0.5 rounded border border-emerald-200">
                            floor(Fair Share Rate &times; Signed-Up Non-LQ Days)
                          </code>{" "}
                          (minimum 1 day when seats are available). A Weekend
                          member who also signs up for extra weekdays—or a
                          Layali Fadhela / custom-day member—receives a
                          proportionally higher quota for those extra days.
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {data && activeKpi === "sherullah_unsigned" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                  <div>
                    <h2 className="font-bold text-slate-900">
                      Sherullah — Members Not Signed Up Yet
                    </h2>
                    <p className="text-xs text-slate-500">
                      Age breakdown of eligible members (Age &ge; 7) who have
                      not signed up yet for the selected Sherullah event.
                    </p>
                  </div>
                  {(data.sherullahEvents || []).length > 0 && (
                    <select
                      value={sherullahEventId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSherullahEventId(id);
                        loadKpis(versionId || undefined, id);
                      }}
                      className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-medium"
                    >
                      {(data.sherullahEvents || []).map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.title} ({ev.sherullah_phase || "phase_1"})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {!su ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                    No Sherullah events found.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-emerald-900 text-white rounded-xl p-4 shadow-sm">
                        <div className="text-[11px] text-emerald-200 font-semibold uppercase">
                          Eligible Members (Age &ge; 7)
                        </div>
                        <div className="text-2xl font-extrabold mt-1">
                          {su.totalEligibleMembers}
                        </div>
                      </div>
                      <div className="bg-white rounded-xl border border-emerald-200 p-4 shadow-sm">
                        <div className="text-[11px] text-emerald-800 font-semibold uppercase">
                          Signed Up
                        </div>
                        <div className="text-2xl font-bold text-emerald-900 mt-1">
                          {su.signedUpCount}
                          <span className="text-sm font-medium text-emerald-700 ml-1.5">
                            (
                            {su.totalEligibleMembers > 0
                              ? Math.round(
                                  (su.signedUpCount / su.totalEligibleMembers) *
                                    100
                                )
                              : 0}
                            %)
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDrilldown({
                            title: `Not Signed Up Yet (${su.notSignedUpCount})`,
                            members: su.unsignedMembers,
                          })
                        }
                        className="text-left bg-amber-50 rounded-xl border border-amber-300 p-4 shadow-sm hover:bg-amber-100/70 transition-colors"
                      >
                        <div className="text-[11px] text-amber-900 font-semibold uppercase">
                          Not Signed Up Yet
                        </div>
                        <div className="text-2xl font-extrabold text-amber-900 mt-1">
                          {su.notSignedUpCount}
                        </div>
                        <div className="text-[10px] text-amber-800 mt-0.5">
                          Click to view member list &rarr;
                        </div>
                      </button>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">
                          Unsigned Members — Age Group Breakdown
                        </h3>
                        <p className="text-xs text-slate-500">
                          Click any age group to view the unsigned members in
                          that range.
                        </p>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                        {AGE_GROUPS.filter((g) => g.key !== "0-6").map((g) => {
                          const count =
                            su.ageGroups[
                              g.key as keyof typeof su.ageGroups
                            ] || 0;
                          const pct =
                            su.notSignedUpCount > 0
                              ? Math.round((count / su.notSignedUpCount) * 100)
                              : 0;
                          const groupMembers = su.unsignedMembers.filter((m) => {
                            if (g.key === "7-13")
                              return m.age >= 7 && m.age <= 13;
                            if (g.key === "14-18")
                              return m.age >= 14 && m.age <= 18;
                            if (g.key === "19-26")
                              return m.age >= 19 && m.age <= 26;
                            if (g.key === "27-69")
                              return m.age >= 27 && m.age <= 69;
                            return m.age >= 70;
                          });
                          return (
                            <button
                              key={g.key}
                              type="button"
                              onClick={() =>
                                setDrilldown({
                                  title: `Unsigned Members — ${g.label} (${count})`,
                                  members: groupMembers,
                                })
                              }
                              className="text-left rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50 transition-colors"
                            >
                              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                                <span>{g.label}</span>
                                <span className="text-slate-500">{pct}%</span>
                              </div>
                              <div className="text-2xl font-bold text-slate-900 mt-1">
                                {count}
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-slate-100 mt-2 overflow-hidden">
                                <div
                                  style={{ width: `${pct}%` }}
                                  className={`h-full ${g.color}`}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {data && activeKpi === "lq_capacity" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                  <div>
                    <h2 className="font-bold text-slate-900">
                      Lailat-ul Qadr Capacity vs. Demand
                    </h2>
                    <p className="text-xs text-slate-500">
                      Compares Seat Master Collection capacity against rule-based
                      sign-up demand by seating type.
                    </p>
                  </div>
                  {(data.sherullahEvents || []).length > 0 && (
                    <select
                      value={sherullahEventId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSherullahEventId(id);
                        loadKpis(versionId || undefined, id);
                      }}
                      className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-medium"
                    >
                      {(data.sherullahEvents || []).map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.title} ({ev.sherullah_phase || "phase_1"})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {!lq ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                    No Lailat-ul Qadr slot found for this Sherullah event.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-emerald-900 text-white rounded-xl p-4 shadow-sm">
                        <div className="text-[11px] text-emerald-200 font-semibold uppercase">
                          Capacity Available
                        </div>
                        <div className="text-2xl font-extrabold mt-1">
                          {lq.totalCapacity}
                        </div>
                        <div className="text-[10px] text-emerald-200/80 mt-0.5">
                          {lq.slotLabel}
                        </div>
                      </div>
                      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                        <div className="text-[11px] text-slate-600 font-semibold uppercase">
                          Total Demand
                        </div>
                        <div className="text-2xl font-bold text-slate-900 mt-1">
                          {lq.totalDemand}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Incl. {lq.guestDemandCount} Guest(s)
                        </div>
                      </div>
                      <div className="bg-white rounded-xl border border-sky-200 p-4 shadow-sm">
                        <div className="text-[11px] text-sky-800 font-semibold uppercase">
                          Seats Assigned
                        </div>
                        <div className="text-2xl font-bold text-sky-900 mt-1">
                          {lq.totalAssigned}
                        </div>
                        <div className="text-[10px] text-sky-700 mt-0.5">
                          {lq.totalDemand - lq.totalAssigned} unassigned
                        </div>
                      </div>
                      <div
                        className={`rounded-xl border p-4 shadow-sm ${
                          lq.netSurplusOrDeficit >= 0
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : "bg-rose-50 border-rose-200 text-rose-900"
                        }`}
                      >
                        <div className="text-[11px] font-semibold uppercase">
                          Net Surplus / Deficit
                        </div>
                        <div className="text-2xl font-extrabold mt-1">
                          {lq.netSurplusOrDeficit >= 0
                            ? `+${lq.netSurplusOrDeficit}`
                            : lq.netSurplusOrDeficit}
                        </div>
                        <div className="text-[10px] mt-0.5">
                          {lq.netSurplusOrDeficit >= 0
                            ? "Overall capacity sufficient"
                            : "Overall seat shortage"}
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm overflow-x-auto space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-bold text-slate-900 text-sm">
                          Capacity vs. Demand by Seat Type
                        </h3>
                        <span className="text-[11px] text-slate-500">
                          Guests are included in General demand unless mapped to
                          a specific rule/zone.
                        </span>
                      </div>
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-600">
                            <th className="py-2 pr-3 font-semibold">Seat Type</th>
                            <th className="py-2 px-3 font-semibold text-right">
                              Capacity
                            </th>
                            <th className="py-2 px-3 font-semibold text-right">
                              Demand
                            </th>
                            <th className="py-2 px-3 font-semibold text-right">
                              Assigned
                            </th>
                            <th className="py-2 px-3 font-semibold text-right">
                              Surplus / Deficit
                            </th>
                            <th className="py-2 pl-3 font-semibold">
                              Requirement
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {lq.rows.map((r) => (
                            <tr key={r.seatType}>
                              <td className="py-2.5 pr-3 font-semibold text-slate-900">
                                {r.label}
                                {r.seatType === "general" &&
                                  lq.guestDemandCount > 0 && (
                                    <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                                      (incl. {lq.guestDemandCount} Guest)
                                    </span>
                                  )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-medium text-slate-800">
                                {r.capacity}
                              </td>
                              <td className="py-2.5 px-3 text-right font-medium text-slate-800">
                                {r.demand}
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-600">
                                {r.assigned}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full font-bold ${
                                    r.surplusOrDeficit < 0
                                      ? "bg-rose-100 text-rose-800"
                                      : r.surplusOrDeficit > 0
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {r.surplusOrDeficit > 0
                                    ? `+${r.surplusOrDeficit}`
                                    : r.surplusOrDeficit}
                                </span>
                              </td>
                              <td className="py-2.5 pl-3 text-[11px] text-slate-600">
                                {r.strict
                                  ? "Strict match"
                                  : "Flexible / Overflow"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Zone-Grouped Capacity vs Combined Rule Group Demand */}
                    {lq.byZonePool && lq.byZonePool.length > 0 && (
                      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm overflow-x-auto space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-bold text-slate-900 text-sm">
                            Zone Capacity vs. Combined Rule-Group Demand
                          </h3>
                          <span className="text-[11px] text-slate-500">
                            Capacity is grouped by shared zone pool (no
                            double-counting). Click any Rule Group to view its
                            members.
                          </span>
                        </div>
                        <div className="space-y-3">
                          {lq.byZonePool.map((pool) => (
                            <div
                              key={pool.poolId}
                              className="rounded-xl border border-slate-200 overflow-hidden"
                            >
                              <div className="bg-slate-100/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="font-bold text-slate-900">
                                  {pool.poolName}
                                </div>
                                <div className="flex flex-wrap items-center gap-4">
                                  <span>
                                    Pool Capacity:{" "}
                                    <strong>{pool.poolCapacity}</strong>
                                  </span>
                                  <span>
                                    Combined Demand:{" "}
                                    <strong>{pool.combinedDemand}</strong>
                                  </span>
                                  <span>
                                    Assigned:{" "}
                                    <strong className="text-sky-800">
                                      {pool.totalAssigned}
                                    </strong>
                                  </span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full font-bold ${
                                      pool.surplusOrDeficit < 0
                                        ? "bg-rose-100 text-rose-800"
                                        : pool.surplusOrDeficit > 0
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-slate-200 text-slate-800"
                                    }`}
                                  >
                                    {pool.surplusOrDeficit > 0
                                      ? `+${pool.surplusOrDeficit} Surplus`
                                      : pool.surplusOrDeficit < 0
                                      ? `${pool.surplusOrDeficit} Deficit`
                                      : "0 Exact"}
                                  </span>
                                </div>
                              </div>
                              {pool.ruleGroups.length > 0 ? (
                                <table className="w-full text-xs text-left border-collapse">
                                  <thead>
                                    <tr className="border-b border-slate-200 text-slate-500 bg-white">
                                      <th className="py-1.5 px-4 font-semibold">
                                        Rule Group
                                      </th>
                                      <th className="py-1.5 px-3 font-semibold">
                                        Target Cascade
                                      </th>
                                      <th className="py-1.5 px-3 font-semibold text-right">
                                        Demand (Seats)
                                      </th>
                                      <th className="py-1.5 px-4 font-semibold text-right">
                                        Assigned
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 bg-white">
                                    {pool.ruleGroups.map((g) => (
                                      <tr
                                        key={g.ruleName}
                                        onClick={() =>
                                          setDrilldown({
                                            title: `${g.ruleName} (${g.members.length} members)`,
                                            members: g.members,
                                          })
                                        }
                                        className="cursor-pointer hover:bg-emerald-50/50 transition-colors"
                                      >
                                        <td className="py-2 px-4 font-semibold text-emerald-900 underline decoration-emerald-300 underline-offset-2">
                                          {g.ruleName}
                                          {g.adjacentChildSeats > 0 && (
                                            <span className="ml-1.5 text-[10px] font-normal text-orange-700 no-underline">
                                              ({g.memberCount} +{" "}
                                              {g.adjacentChildSeats} child)
                                            </span>
                                          )}
                                          {g.note && (
                                            <span className="ml-1.5 text-[10px] font-normal text-slate-500 no-underline">
                                              ({g.note})
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2 px-3 text-[11px] text-slate-600">
                                          {g.targetZones}
                                        </td>
                                        <td className="py-2 px-3 text-right font-medium text-slate-800">
                                          {g.demandSeats}
                                        </td>
                                        <td className="py-2 px-4 text-right text-sky-700 font-medium">
                                          {g.assigned}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              ) : (
                                <div className="px-4 py-2 text-[11px] text-slate-500 bg-white">
                                  No attendees currently matched to this pool.
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Breakdown by Version & Zone */}
                    {lq.byZone && lq.byZone.length > 0 && (
                      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm overflow-x-auto space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-bold text-slate-900 text-sm">
                            Breakdown by Seat Master Version &amp; Zone
                          </h3>
                          <span className="text-[11px] text-slate-500">
                            Shows physical capacity, assigned/open seats, and
                            any zone-targeted rule demand.
                          </span>
                        </div>
                        <table className="w-full text-xs text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-600">
                              <th className="py-2 pr-3 font-semibold">
                                Version / Floor / Zone
                              </th>
                              <th className="py-2 px-3 font-semibold">
                                Seat Types
                              </th>
                              <th className="py-2 px-3 font-semibold text-right">
                                Capacity
                              </th>
                              <th className="py-2 px-3 font-semibold text-right">
                                Assigned
                              </th>
                              <th className="py-2 px-3 font-semibold text-right">
                                Open
                              </th>
                              <th className="py-2 pl-3 font-semibold text-right">
                                Rule Demand
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {lq.byZone.map((z) => {
                              const typeTags = [
                                z.byType.chair > 0
                                  ? `Chair: ${z.byType.chair}`
                                  : null,
                                z.byType.plus_child > 0
                                  ? `+Child: ${z.byType.plus_child}`
                                  : null,
                                z.byType.child > 0
                                  ? `Child: ${z.byType.child}`
                                  : null,
                                z.byType.jaali > 0
                                  ? `Jaali: ${z.byType.jaali}`
                                  : null,
                                z.byType.vip > 0
                                  ? `VIP: ${z.byType.vip}`
                                  : null,
                                z.byType.general > 0
                                  ? `General: ${z.byType.general}`
                                  : null,
                              ].filter(Boolean);
                              return (
                                <tr key={z.zoneId}>
                                  <td className="py-2.5 pr-3">
                                    <div className="font-semibold text-slate-900">
                                      {z.zoneName}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {z.versionName} &bull; {z.floorName}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px] text-slate-700">
                                    {typeTags.join(" • ") || "—"}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-medium text-slate-800">
                                    {z.capacity}
                                  </td>
                                  <td className="py-2.5 px-3 text-right text-sky-700 font-medium">
                                    {z.assigned}
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full font-semibold ${
                                        z.open === 0
                                          ? "bg-slate-100 text-slate-600"
                                          : "bg-emerald-100 text-emerald-800"
                                      }`}
                                    >
                                      {z.open}
                                    </span>
                                  </td>
                                  <td className="py-2.5 pl-3 text-right text-slate-700">
                                    {z.targetedRuleDemand > 0 ? (
                                      <span
                                        className={`font-semibold ${
                                          z.targetedRuleDemand > z.capacity
                                            ? "text-rose-700"
                                            : "text-slate-900"
                                        }`}
                                      >
                                        {z.targetedRuleDemand}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        </div>
        )}
      </div>

      {/* Ineligible Jaali Reasons Audit Modal */}
      {ineligibleDrilldown && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900 text-sm">
                NE for Jaali — Admin Audit ({ineligibleDrilldown.length})
              </h2>
              <button
                type="button"
                onClick={() => setIneligibleDrilldown(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-2">HOF ID</th>
                    <th className="py-2 px-2">ITS</th>
                    <th className="py-2 px-2">Name</th>
                    <th className="py-2 px-2">Stored Rule Reason(s)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ineligibleDrilldown.map((m) => (
                    <tr key={m.its_number}>
                      <td className="py-2 px-2 font-mono text-slate-700">
                        {m.hof_id}
                      </td>
                      <td className="py-2 px-2 font-mono text-slate-600">
                        {m.its_number}
                      </td>
                      <td className="py-2 px-2 font-semibold text-slate-900">
                        {m.name}
                      </td>
                      <td className="py-2 px-2 text-rose-700">
                        {m.reasons.join("; ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIneligibleDrilldown(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Member Jaali Quota Audit Modal */}
      {quotaAuditDrilldown && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900 text-sm">
                {quotaAuditDrilldown.title} ({quotaAuditDrilldown.members.length})
              </h2>
              <button
                type="button"
                onClick={() => setQuotaAuditDrilldown(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-2">Name</th>
                    <th className="py-2 px-2">ITS #</th>
                    <th className="py-2 px-2">HOF ID</th>
                    <th className="py-2 px-2">Sign-Up</th>
                    <th className="py-2 px-2 text-right">Non-LQ Days</th>
                    <th className="py-2 px-2 text-right">Calc Quota</th>
                    <th className="py-2 px-2 text-right">Assigned Quota</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quotaAuditDrilldown.members.map((m) => (
                    <tr key={m.its_number}>
                      <td className="py-2 px-2 font-semibold text-slate-900">
                        {m.name}
                      </td>
                      <td className="py-2 px-2 font-mono text-slate-600">
                        {m.its_number}
                      </td>
                      <td className="py-2 px-2 font-mono text-slate-600">
                        {m.hof_id}
                      </td>
                      <td className="py-2 px-2 text-slate-700">
                        {m.signupType}
                      </td>
                      <td className="py-2 px-2 text-right font-medium text-slate-800">
                        {m.signedUpDays}
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-emerald-800">
                        {m.calculatedQuota}
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-sky-800">
                        {m.assignedQuota}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setQuotaAuditDrilldown(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HOF ID Drill-Down Modal */}
      {drilldown && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="font-bold text-slate-900 text-sm">
                {drilldown.title} ({drilldown.members.length})
              </h2>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                title="Close"
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-2">HOF ID</th>
                    <th className="py-2 px-2">Name</th>
                    <th className="py-2 px-2 text-right">Age</th>
                    <th className="py-2 px-2 text-center">NE for Jaali</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {drilldown.members.map((m) => (
                    <tr key={`${m.hof_id}-${m.its_number}`}>
                      <td className="py-2 px-2 font-mono text-slate-700">
                        {m.hof_id}
                      </td>
                      <td className="py-2 px-2 font-semibold text-slate-900">
                        {m.name}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums text-slate-700">
                        {m.age}
                      </td>
                      <td className="py-2 px-2 text-center">
                        {m.redX && (
                          <span
                            title={
                              m.age <= 13
                                ? "Child <= 13"
                                : "Max-age Adult (18–60)"
                            }
                            className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-red-100 text-red-600"
                          >
                            <X className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
