"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Armchair,
  Calculator,
  ChevronDown,
  ChevronUp,
  Info,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";

interface SherullahEventOption {
  id: string;
  title: string;
  sherullah_phase?: string | null;
}

interface QuotaContext {
  rawJaaliSeatsPerDay: number;
  reservedJaaliPerDay: number;
  jaaliSeatsPerDay: number;
  nonLqDays: number;
  weekendDays: number;
  totalSeatDays: number;
  weightedDemand: number;
  fairShareRate: number;
  dailyQuota: number;
  weekendQuota: number;
  eligibleRequestingMembers: number;
}

interface MemberSimulation {
  its_number: string;
  hof_id: string;
  full_name: string;
  age: number;
  is_hof_self: boolean;
  guest: boolean;
  chair: boolean;
  is_vip: boolean;
  registered: boolean;
  jaali: {
    eligible: boolean;
    requested: boolean;
    reasons: string[];
    signedUpDays: number;
    quota: number;
    assignedDays: number;
    trace: string[];
  };
  lq: {
    attending: boolean;
    priority: number;
    ruleName: string;
    guidelineNotice: string | null;
    targetSeatType: string;
    targetZones: string[];
    isGuardian: boolean;
    actualSeat: {
      seatNumber: string;
      zoneName: string;
      floorName: string;
      published: boolean;
    } | null;
    trace: string[];
  };
}

interface HofGroupSimulation {
  hof_id: string;
  hof_name: string;
  memberCount: number;
  guidelineNotice: string | null;
  members: MemberSimulation[];
}

export default function AllocationSimulatorPage() {
  const [events, setEvents] = useState<SherullahEventOption[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [quotaContext, setQuotaContext] = useState<QuotaContext | null>(null);
  const [hofGroups, setHofGroups] = useState<HofGroupSimulation[]>([]);
  const [totalHofMatches, setTotalHofMatches] = useState(0);
  const [truncated, setTruncated] = useState(false);

  const [queryInput, setQueryInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showGlobalFormula, setShowGlobalFormula] = useState(false);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});

  const fetchSimulation = useCallback(
    async (q: string, eventId?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        if (eventId) params.set("eventId", eventId);
        const res = await fetch(
          `/api/admin/allocation-simulator?${params.toString()}`
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to load simulator");
        }
        setEvents(data.events || []);
        if (!eventId && data.selectedEvent?.id) {
          setSelectedEventId(data.selectedEvent.id);
        }
        setQuotaContext(data.quotaContext || null);
        setHofGroups(data.hofGroups || []);
        setTotalHofMatches(data.totalHofMatches || 0);
        setTruncated(Boolean(data.truncated));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load simulator");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchSimulation("");
  }, [fetchSimulation]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(queryInput.trim());
    void fetchSimulation(queryInput.trim(), selectedEventId);
  };

  const handleClear = () => {
    setQueryInput("");
    setActiveQuery("");
    setHofGroups([]);
    setTotalHofMatches(0);
    setTruncated(false);
  };

  const handleEventChange = (newEventId: string) => {
    setSelectedEventId(newEventId);
    void fetchSimulation(activeQuery, newEventId);
  };

  const toggleTrace = (key: string) => {
    setExpandedTraces((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <PortalShell>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Calculator className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Allocation Simulator
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Inspect why an individual member or HOF family received a specific
                Jaali Quota and Lailat-ul Qadr seat assignment.
              </p>
            </div>
          </div>

          {events.length > 0 && (
            <select
              value={selectedEventId}
              onChange={(e) => handleEventChange(e.target.value)}
              aria-label="Select Sherullah Event"
              className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 shadow-sm"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Global Quota Context Card */}
        {quotaContext && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Global Sherullah Jaali Quota Parameters</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGlobalFormula((p) => !p)}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 py-1 px-2 rounded-md hover:bg-emerald-50"
              >
                <span>{showGlobalFormula ? "Hide Formula" : "How it's calculated"}</span>
                {showGlobalFormula ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Net Jaali Seats/Day</div>
                <div className="text-base font-bold text-slate-900">
                  {quotaContext.jaaliSeatsPerDay}
                </div>
                <div className="text-[11px] text-slate-500">
                  {quotaContext.rawJaaliSeatsPerDay} total −{" "}
                  {quotaContext.reservedJaaliPerDay} reserved
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Total Supply</div>
                <div className="text-base font-bold text-slate-900">
                  {quotaContext.totalSeatDays}
                </div>
                <div className="text-[11px] text-slate-500">
                  {quotaContext.nonLqDays} non-LQ days
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Fair-Share Rate</div>
                <div className="text-base font-bold text-emerald-700">
                  {(quotaContext.fairShareRate * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500">
                  {quotaContext.weightedDemand} demand-days ({quotaContext.eligibleRequestingMembers} req.)
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                <div className="text-[11px] text-slate-500">Reference Quotas</div>
                <div className="text-sm font-bold text-slate-900">
                  Daily: {quotaContext.dailyQuota} · Wknd: {quotaContext.weekendQuota}
                </div>
                <div className="text-[11px] text-slate-500">
                  {quotaContext.weekendDays} weekend days
                </div>
              </div>
            </div>

            {showGlobalFormula && (
              <div className="text-xs text-slate-600 bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 space-y-1">
                <p>
                  <strong>1. Fair-Share Rate:</strong>{" "}
                  <code>min(1, Total Seat-Days ÷ Weighted Demand-Days)</code> ={" "}
                  <code>
                    {quotaContext.totalSeatDays} ÷ {quotaContext.weightedDemand} ={" "}
                    {(quotaContext.fairShareRate * 100).toFixed(1)}%
                  </code>
                </p>
                <p>
                  <strong>2. Individual Quota:</strong> For each eligible member
                  who requested Jaali,{" "}
                  <code>
                    min(Member Days, max(1, floor(Fair-Share Rate × Member Days)))
                  </code>
                  .
                </p>
              </div>
            )}
          </div>
        )}

        {/* Search Bar */}
        <form
          onSubmit={handleSearchSubmit}
          className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 sm:p-4 flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search by ITS #, HOF ID, or Member Name..."
              className="w-full min-h-[44px] pl-9 pr-9 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            {queryInput && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading || !queryInput.trim()}
            className="min-h-[44px] px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold transition-colors shrink-0"
          >
            {loading ? "Simulating..." : "Simulate"}
          </button>
        </form>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm">
            {error}
          </div>
        )}

        {!activeQuery && !loading && (
          <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">
              Enter an ITS #, HOF ID, or Member Name above
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              The simulator will load the entire HOF family group and explain each
              member&apos;s Jaali Quota and Lailat-ul Qadr seating rule trace.
            </p>
          </div>
        )}

        {activeQuery && !loading && hofGroups.length === 0 && !error && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-600">
            No matching members or HOF groups found for &ldquo;{activeQuery}&rdquo;.
          </div>
        )}

        {truncated && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 text-xs flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>
              Showing the first 5 of {totalHofMatches} matching HOF groups. Narrow
              your search by ITS # or HOF ID for exact results.
            </span>
          </div>
        )}

        {/* HOF Group Results */}
        <div className="space-y-6">
          {hofGroups.map((group) => (
            <section
              key={group.hof_id}
              className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
            >
              <div className="bg-emerald-950 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs uppercase tracking-wider text-amber-300 font-semibold">
                    HOF Group · {group.hof_id}
                  </div>
                  <div className="text-base font-bold">{group.hof_name}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {group.guidelineNotice && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 text-xs font-medium">
                      {group.guidelineNotice}
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-full bg-emerald-800/80 text-emerald-100 text-xs font-medium">
                    {group.memberCount} member{group.memberCount === 1 ? "" : "s"}
                  </span>
                </div>
              </div>

              <div className="p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {group.members.map((m) => {
                  const jaaliKey = `${m.its_number}-jaali`;
                  const lqKey = `${m.its_number}-lq`;

                  return (
                    <div
                      key={m.its_number}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3 flex flex-col justify-between"
                    >
                      {/* Member Header */}
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
                        <div>
                          <div className="font-bold text-slate-900 text-sm sm:text-base">
                            {m.full_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            ITS: {m.its_number} · Age: {m.age}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {m.is_hof_self && (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                              HOF
                            </span>
                          )}
                          {m.is_vip && (
                            <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[11px] font-semibold">
                              VIP
                            </span>
                          )}
                          {m.chair && (
                            <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[11px] font-semibold">
                              Chair
                            </span>
                          )}
                          {m.guest && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-semibold">
                              Guest
                            </span>
                          )}
                          {m.lq.isGuardian && (
                            <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-800 text-[11px] font-semibold">
                              Guardian
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Jaali Quota Box */}
                      <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Jaali Quota
                          </span>
                          {m.jaali.eligible && m.jaali.requested ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                              Quota: {m.jaali.quota} day{m.jaali.quota === 1 ? "" : "s"}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-semibold">
                              {!m.jaali.eligible
                                ? "Not Eligible"
                                : !m.registered
                                ? "Not Registered"
                                : "Not Requested"}
                            </span>
                          )}
                        </div>

                        {m.jaali.reasons.length > 0 && (
                          <ul className="text-xs text-rose-700 space-y-0.5 list-disc list-inside">
                            {m.jaali.reasons.map((r, idx) => (
                              <li key={idx}>{r}</li>
                            ))}
                          </ul>
                        )}

                        {m.jaali.eligible && m.jaali.requested && (
                          <div className="text-xs text-slate-600">
                            Signed-up / Pattern Days:{" "}
                            <strong>{m.jaali.signedUpDays}</strong> · Assigned Jaali
                            Seats: <strong>{m.jaali.assignedDays}</strong>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleTrace(jaaliKey)}
                          className="w-full min-h-[38px] flex items-center justify-between text-xs font-medium text-emerald-700 hover:bg-emerald-50 px-2 py-1.5 rounded-md transition-colors"
                        >
                          <span>Why? View Jaali Quota Trace</span>
                          {expandedTraces[jaaliKey] ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>

                        {expandedTraces[jaaliKey] && (
                          <div className="bg-slate-50 rounded-md p-2.5 text-xs text-slate-700 space-y-1 border border-slate-200">
                            {m.jaali.trace.map((step, idx) => (
                              <div key={idx}>• {step}</div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Lailat-ul Qadr Seating Box */}
                      <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                            <Armchair className="w-3.5 h-3.5 text-emerald-700" />
                            Lailat-ul Qadr Seating
                          </span>
                          {m.lq.attending ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                              Attending LQ
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                              Not Attending LQ
                            </span>
                          )}
                        </div>

                        {m.lq.attending && (
                          <div className="text-xs text-slate-700 space-y-1">
                            <div>
                              <strong>Matched Rule:</strong> P{m.lq.priority} ·{" "}
                              {m.lq.ruleName} ({m.lq.targetSeatType.toUpperCase()})
                            </div>
                            {m.lq.guidelineNotice && (
                              <div className="text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 font-medium">
                                {m.lq.guidelineNotice}
                              </div>
                            )}
                            {m.lq.targetZones.length > 0 && (
                              <div>
                                <strong>Target Zones:</strong>{" "}
                                {m.lq.targetZones.join(" → ")}
                              </div>
                            )}
                            {m.lq.actualSeat ? (
                              <div className="text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                                <strong>Assigned Seat:</strong>{" "}
                                {m.lq.actualSeat.seatNumber} (
                                {m.lq.actualSeat.zoneName},{" "}
                                {m.lq.actualSeat.floorName}) ·{" "}
                                {m.lq.actualSeat.published ? "Published" : "Draft"}
                              </div>
                            ) : (
                              <div className="text-slate-500">
                                No LQ seat assigned yet.
                              </div>
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleTrace(lqKey)}
                          className="w-full min-h-[38px] flex items-center justify-between text-xs font-medium text-emerald-700 hover:bg-emerald-50 px-2 py-1.5 rounded-md transition-colors"
                        >
                          <span>Why? View LQ Rule Trace</span>
                          {expandedTraces[lqKey] ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>

                        {expandedTraces[lqKey] && (
                          <div className="bg-slate-50 rounded-md p-2.5 text-xs text-slate-700 space-y-1 border border-slate-200">
                            {m.lq.trace.map((step, idx) => (
                              <div key={idx}>• {step}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}
