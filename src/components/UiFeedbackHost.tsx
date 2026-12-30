"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import {
  CONFIRM_EVENT,
  TOAST_EVENT,
  type ConfirmEventDetail,
  type ToastPayload,
} from "@/lib/ui-feedback";

export function UiFeedbackHost() {
  const [toasts, setToasts] = useState<ToastPayload[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmEventDetail | null>(
    null
  );

  useEffect(() => {
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent<ToastPayload>).detail;
      if (!detail?.message) return;
      setToasts((prev) => [...prev.slice(-3), detail]);

      if (detail.type !== "error") {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== detail.id));
        }, 3800);
      }
    };

    const onConfirm = (e: Event) => {
      const detail = (e as CustomEvent<ConfirmEventDetail>).detail;
      if (!detail) return;
      setConfirmState(detail);
    };

    window.addEventListener(TOAST_EVENT, onToast);
    window.addEventListener(CONFIRM_EVENT, onConfirm);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      window.removeEventListener(CONFIRM_EVENT, onConfirm);
    };
  }, []);

  useEffect(() => {
    if (!confirmState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        confirmState.resolve(false);
        setConfirmState(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmState]);

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const handleConfirmChoice = (confirmed: boolean) => {
    if (!confirmState) return;
    confirmState.resolve(confirmed);
    setConfirmState(null);
  };

  return (
    <>
      {/* Floating Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-4 inset-x-3 sm:left-auto sm:right-4 sm:w-96 z-[70] flex flex-col gap-2 pointer-events-none"
        >
          {toasts.map((t) => {
            const styles =
              t.type === "error"
                ? "bg-rose-950 text-rose-50 border-rose-700"
                : t.type === "info"
                ? "bg-slate-900 text-slate-50 border-slate-700"
                : "bg-emerald-950 text-emerald-50 border-emerald-700";

            const Icon =
              t.type === "error"
                ? AlertTriangle
                : t.type === "info"
                ? Info
                : CheckCircle2;

            return (
              <div
                key={t.id}
                role="status"
                className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-3 rounded-xl border shadow-xl text-xs sm:text-sm font-medium transition-all ${styles}`}
              >
                <Icon className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <span className="flex-1 leading-snug break-words">{t.message}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="p-0.5 rounded hover:bg-white/10 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Styled In-App Confirmation Modal */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mars-confirm-title"
          className="fixed inset-0 z-[75] bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <h2
                id="mars-confirm-title"
                className="text-base font-bold text-slate-900"
              >
                {confirmState.title}
              </h2>
              <button
                type="button"
                onClick={() => handleConfirmChoice(false)}
                aria-label="Close confirmation"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 text-sm text-slate-600 leading-relaxed">
              {confirmState.message}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => handleConfirmChoice(false)}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-semibold text-slate-700"
              >
                {confirmState.cancelLabel || "Cancel"}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmChoice(true)}
                className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold text-white ${
                  confirmState.variant === "danger"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                {confirmState.confirmLabel || "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
