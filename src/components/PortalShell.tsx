"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/HeaderWidget";
import { NewsFeed } from "@/components/NewsFeed";
import { UiFeedbackHost } from "@/components/UiFeedbackHost";
import { createClient } from "@/lib/supabase/client";
import type { MemberProfile, UserRole } from "@/types/database";

const LAST_ACTIVITY_KEY = "mars_last_activity_ts";

export interface FamilyContextState {
  email: string;
  role: UserRole;
  adminAccessMode?: "full" | "custom";
  adminPermissions?: string[];
  hasSmallChildren: boolean;
  familyMembers: MemberProfile[];
}

export function PortalShell({
  children,
  onContextLoaded,
  wide = false,
}: {
  children: React.ReactNode;
  onContextLoaded?: (ctx: FamilyContextState) => void;
  wide?: boolean;
}) {
  const router = useRouter();
  const [ctx, setCtx] = useState<FamilyContextState | null>(null);
  const [showNewsFeed, setShowNewsFeed] = useState(true);
  const [idleTimeoutMinutes, setIdleTimeoutMinutes] = useState<number>(30);
  const [warningSecondsLeft, setWarningSecondsLeft] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const warningActiveRef = useRef(false);
  const signingOutRef = useRef(false);

  const performIdleSignOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // ignore signout error
    }
    router.push("/?reason=idle_timeout");
    router.refresh();
  }, [router]);

  const resetActivityTimer = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    warningActiveRef.current = false;
    setWarningSecondsLeft(null);
    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    fetch("/api/family")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setCtx(d);
          onContextLoaded?.(d);
        }
      })
      .catch(() => {});

    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setShowNewsFeed(d.show_news_feed_after_signin !== false);
          if (typeof d.session_idle_timeout_minutes === "number") {
            setIdleTimeoutMinutes(d.session_idle_timeout_minutes);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!idleTimeoutMinutes || idleTimeoutMinutes <= 0) {
      setWarningSecondsLeft(null);
      return;
    }

    const timeoutMs = idleTimeoutMinutes * 60 * 1000;
    const warningWindowMs = idleTimeoutMinutes <= 1 ? 15_000 : 60_000;
    resetActivityTimer();

    let lastRecorded = Date.now();
    const onActivity = () => {
      // Do not auto-dismiss once the warning modal is visible; user must click Stay Signed In
      if (warningActiveRef.current) return;
      const now = Date.now();
      if (now - lastRecorded < 5000) return;
      lastRecorded = now;
      lastActivityRef.current = now;
      try {
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {
        // ignore
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === LAST_ACTIVITY_KEY && e.newValue) {
        const ts = Number(e.newValue);
        if (Number.isFinite(ts) && ts > lastActivityRef.current) {
          lastActivityRef.current = ts;
          warningActiveRef.current = false;
          setWarningSecondsLeft(null);
        }
      }
    };

    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    window.addEventListener("storage", onStorage);

    const interval = window.setInterval(() => {
      let latest = lastActivityRef.current;
      try {
        const stored = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || "0");
        if (Number.isFinite(stored) && stored > latest) {
          latest = stored;
          lastActivityRef.current = stored;
        }
      } catch {
        // ignore
      }
      const elapsed = Date.now() - latest;
      const remainingMs = timeoutMs - elapsed;
      if (remainingMs <= 0) {
        warningActiveRef.current = true;
        setWarningSecondsLeft(0);
        void performIdleSignOut();
      } else if (remainingMs <= warningWindowMs) {
        warningActiveRef.current = true;
        setWarningSecondsLeft(Math.ceil(remainingMs / 1000));
      } else {
        warningActiveRef.current = false;
        setWarningSecondsLeft(null);
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
      window.removeEventListener("storage", onStorage);
      window.clearInterval(interval);
    };
  }, [idleTimeoutMinutes, performIdleSignOut, resetActivityTimer]);

  const primaryMember =
    ctx?.familyMembers.find((m) => m.auth_user_id) || ctx?.familyMembers[0];
  const userName = primaryMember
    ? `${primaryMember.first_name} ${primaryMember.last_name}`
    : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <AppHeader
        role={ctx?.role}
        adminAccessMode={ctx?.adminAccessMode}
        adminPermissions={ctx?.adminPermissions}
        userEmail={ctx?.email}
        userName={userName}
      />
      <main
        className={`flex-1 w-full mx-auto py-6 pb-24 md:pb-6 ${
          wide ? "max-w-[1800px] px-6" : "max-w-7xl px-4"
        }`}
      >
        {children}
      </main>
      {showNewsFeed && <NewsFeed compact />}
      <UiFeedbackHost />

      {warningSecondsLeft !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="idle-timeout-title"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 space-y-4 border border-amber-200">
            <h2
              id="idle-timeout-title"
              className="text-base font-bold text-slate-900"
            >
              Session Inactivity Warning
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              You have been inactive for a while. For your security, you will be
              automatically signed out in{" "}
              <strong className="text-rose-700">
                {warningSecondsLeft}s
              </strong>
              .
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => void performIdleSignOut()}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Sign Out Now
              </button>
              <button
                type="button"
                onClick={resetActivityTimer}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                Stay Signed In
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
