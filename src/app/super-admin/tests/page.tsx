"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FlaskConical,
  KeyRound,
  Play,
  Sparkles,
  XCircle,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import type { EventRecord, UserRole } from "@/types/database";

interface StepResult {
  index: number;
  name: string;
  expected: string;
  actual: string;
  status: "PASS" | "FAIL";
  durationMs: number;
}

interface ScenarioRunResult {
  id: string;
  title: string;
  overallStatus: "PASS" | "FAIL";
  passedCount: number;
  failedCount: number;
  totalSteps: number;
  executedAt: string;
  pdfFile: string;
  steps: StepResult[];
}

interface ScenarioItem {
  id: string;
  script: string;
  title: string;
  category: string;
  description: string;
  latest: ScenarioRunResult | null;
}

export default function SuperAdminTestsPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioItem[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCreds, setShowCreds] = useState(false);

  const [superAdminEmail, setSuperAdminEmail] = useState("");
  const [superAdminPassword, setSuperAdminPassword] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberPassword, setMemberPassword] = useState("");

  // Sherullah Simulation state
  const [shEvents, setShEvents] = useState<EventRecord[]>([]);
  const [simEventId, setSimEventId] = useState("");
  const [simDailyPct, setSimDailyPct] = useState(50);
  const [simWeekendPct, setSimWeekendPct] = useState(25);
  const [simLfPct, setSimLfPct] = useState(15);
  const [simLqPct, setSimLqPct] = useState(10);
  const [simChairPct, setSimChairPct] = useState(15);
  const [simGuestPct, setSimGuestPct] = useState(5);
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState<{
    eventTitle: string;
    totalAdults: number;
    bucketCounts: {
      daily: number;
      weekend_lf_lq: number;
      lf_lq: number;
      lq_only: number;
    };
    totalChair: number;
    totalGuest: number;
    jaaliEligibleCount: number;
    jaaliIneligibleCount: number;
    totalSignupsInserted: number;
    quotaPreview: {
      dailyQuota: number;
      weekendQuota: number;
      nonLqDays: number;
      jaaliSeatsPerDay: number;
    };
  } | null>(null);

  const loadScenarios = () => {
    fetch("/api/super-admin/tests")
      .then((r) => (r.ok ? r.json() : { scenarios: [] }))
      .then((d) => setScenarios(d.scenarios || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadScenarios();
    fetch("/api/events?all=true")
      .then((r) => (r.ok ? r.json() : { events: [] }))
      .then((d) => {
        const list = ((d.events || []) as EventRecord[]).filter(
          (e) => e.event_type === "sherullah"
        );
        setShEvents(list);
        if (list.length > 0) setSimEventId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const simAttendanceSum =
    simDailyPct + simWeekendPct + simLfPct + simLqPct;

  const runSherullahSimulation = async () => {
    if (!simEventId) {
      setErrorMsg("Please select a Test Sherullah Event first.");
      return;
    }
    if (simAttendanceSum !== 100) {
      setErrorMsg("Attendance percentages must sum to exactly 100%.");
      return;
    }
    setSimBusy(true);
    setErrorMsg(null);
    setSimResult(null);
    try {
      const res = await fetch("/api/super-admin/tests/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: simEventId,
          daily_pct: simDailyPct,
          weekend_lf_lq_pct: simWeekendPct,
          lf_lq_pct: simLfPct,
          lq_only_pct: simLqPct,
          chair_pct: simChairPct,
          guest_pct: simGuestPct,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Sherullah Simulation failed");
      } else {
        setSimResult(data);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Network error");
    } finally {
      setSimBusy(false);
    }
  };

  const handleRunScenario = async (scenarioId: string) => {
    setRunningId(scenarioId);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/super-admin/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId,
          credentials: {
            superAdminEmail,
            superAdminPassword,
            adminEmail,
            adminPassword,
            memberEmail,
            memberPassword,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to execute scenario.");
      } else {
        loadScenarios();
      }
    } catch {
      setErrorMsg("Network error running test scenario.");
    } finally {
      setRunningId(null);
    }
  };

  return (
    <PortalShell onContextLoaded={(ctx) => setRole(ctx.role)}>
      {role && role !== "super_admin" ? (
        <div className="bg-white rounded-xl border border-rose-200 p-6 text-sm text-rose-700">
          Access Denied: Test Runner is accessible to Super Admin only.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FlaskConical className="w-6 h-6 text-emerald-700" />
              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  Super Admin: Automated E2E Test Runner
                </h1>
                <p className="text-sm text-slate-600">
                  Execute individual Happy Path &amp; Negative scenarios and download
                  PDF reports with step-by-step screenshots.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCreds((v) => !v)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
            >
              <KeyRound className="w-4 h-4 text-emerald-700" />
              <span>{showCreds ? "Hide Test Credentials" : "Test Credentials"}</span>
            </button>
          </div>

          {showCreds && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="text-xs font-bold text-slate-800">
                Optional Test Login Credentials (overrides .env.test / environment)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700">Super Admin</div>
                  <input
                    type="email"
                    placeholder="Super Admin Email"
                    value={superAdminEmail}
                    onChange={(e) => setSuperAdminEmail(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <input
                    type="password"
                    placeholder="Super Admin Password"
                    value={superAdminPassword}
                    onChange={(e) => setSuperAdminPassword(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700">Admin</div>
                  <input
                    type="email"
                    placeholder="Admin Email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <input
                    type="password"
                    placeholder="Admin Password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700">Member</div>
                  <input
                    type="email"
                    placeholder="Member Email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <input
                    type="password"
                    placeholder="Member Password"
                    value={memberPassword}
                    onChange={(e) => setMemberPassword(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          {/* Sherullah Simulation Card */}
          <div className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  Sherullah Simulation (Seed Test Event Sign-Ups)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Seeds sign-ups for all actual adult members (Age &ge; 14) on a
                  selected Test Sherullah Event using your percentage mix.{" "}
                  <strong className="text-emerald-700">
                    Zero emails are sent
                  </strong>{" "}
                  and{" "}
                  <strong className="text-slate-800">
                    member profiles are not modified
                  </strong>
                  .
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                  simAttendanceSum === 100
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                Attendance Sum: {simAttendanceSum}%
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Test Sherullah Event
                </label>
                <select
                  value={simEventId}
                  onChange={(e) => setSimEventId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {shEvents.length === 0 ? (
                    <option value="">No Sherullah events found</option>
                  ) : (
                    shEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.slots?.length ?? 0} slots)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Daily %
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={simDailyPct}
                  onChange={(e) => setSimDailyPct(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Weekend + Layali Fadhela + LQ %
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={simWeekendPct}
                  onChange={(e) => setSimWeekendPct(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Layali Fadhela + LQ %
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={simLfPct}
                  onChange={(e) => setSimLfPct(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lailat-ul Qadr Only %
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={simLqPct}
                  onChange={(e) => setSimLqPct(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chair % (within each bucket)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={simChairPct}
                  onChange={(e) => setSimChairPct(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Guest % (within each bucket)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={simGuestPct}
                  onChange={(e) => setSimGuestPct(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500">
                Existing registrations and sign-ups on the selected event will
                be replaced.
              </p>
              <button
                type="button"
                disabled={
                  simBusy || !simEventId || simAttendanceSum !== 100
                }
                onClick={runSherullahSimulation}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {simBusy ? "Simulating..." : "Run Sherullah Simulation"}
              </button>
            </div>

            {simResult && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    Simulation Complete: {simResult.eventTitle}
                  </span>
                  <span className="text-emerald-700 font-semibold">
                    {simResult.totalSignupsInserted.toLocaleString()} day/slot
                    sign-ups seeded for {simResult.totalAdults} adults
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                    <div className="text-slate-500">Daily</div>
                    <div className="text-sm font-bold text-slate-900">
                      {simResult.bucketCounts.daily}
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                    <div className="text-slate-500">Weekend + LF + LQ</div>
                    <div className="text-sm font-bold text-slate-900">
                      {simResult.bucketCounts.weekend_lf_lq}
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                    <div className="text-slate-500">LF + LQ</div>
                    <div className="text-sm font-bold text-slate-900">
                      {simResult.bucketCounts.lf_lq}
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                    <div className="text-slate-500">LQ Only</div>
                    <div className="text-sm font-bold text-slate-900">
                      {simResult.bucketCounts.lq_only}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-slate-700">
                  <span>
                    Chair: <strong>{simResult.totalChair}</strong>
                  </span>
                  <span>
                    Guest: <strong>{simResult.totalGuest}</strong>
                  </span>
                  <span>
                    Jaali Eligible:{" "}
                    <strong className="text-emerald-700">
                      {simResult.jaaliEligibleCount}
                    </strong>
                  </span>
                  <span>
                    Jaali Ineligible:{" "}
                    <strong className="text-slate-600">
                      {simResult.jaaliIneligibleCount}
                    </strong>
                  </span>
                  <span>
                    Phase 2 Quota Preview (Ref.):{" "}
                    <strong>
                      Daily Quota {simResult.quotaPreview.dailyQuota} / Non-Daily
                      Quota {simResult.quotaPreview.weekendQuota}
                    </strong>{" "}
                    ({simResult.quotaPreview.jaaliSeatsPerDay} net Jaali seats/day
                    &times; {simResult.quotaPreview.nonLqDays} non-LQ days; each
                    member&apos;s quota scales by their actual signed-up non-LQ days)
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-4">
            {scenarios.map((sc) => {
              const isRunning = runningId === sc.id;
              const latest = sc.latest;
              return (
                <div
                  key={sc.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-bold">
                          {sc.category}
                        </span>
                        <h2 className="font-bold text-slate-900 text-base">
                          {sc.title}
                        </h2>
                        {latest && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold flex items-center gap-1 ${
                              latest.overallStatus === "PASS"
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-rose-100 text-rose-900"
                            }`}
                          >
                            {latest.overallStatus === "PASS" ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5" />
                            )}
                            {latest.overallStatus} ({latest.passedCount}/
                            {latest.totalSteps})
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        {sc.description} &bull; Script:{" "}
                        <code className="text-slate-800">tests/e2e/{sc.script}</code>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {latest?.pdfFile && (
                        <a
                          href={`/api/super-admin/tests?download=${encodeURIComponent(
                            latest.pdfFile
                          )}`}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Download PDF</span>
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={runningId !== null}
                        onClick={() => handleRunScenario(sc.id)}
                        className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{isRunning ? "Running..." : "Run Script"}</span>
                      </button>
                    </div>
                  </div>

                  {latest && latest.steps.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500">
                        Last executed: {new Date(latest.executedAt).toLocaleString()}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {latest.steps.map((st) => (
                          <div
                            key={st.index}
                            className={`p-2.5 rounded-lg border text-xs ${
                              st.status === "PASS"
                                ? "bg-emerald-50/50 border-emerald-200"
                                : "bg-rose-50 border-rose-200"
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold text-slate-900">
                              <span>
                                Step {st.index}: {st.name}
                              </span>
                              <span
                                className={
                                  st.status === "PASS"
                                    ? "text-emerald-700"
                                    : "text-rose-700"
                                }
                              >
                                {st.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              {st.actual}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </PortalShell>
  );
}
