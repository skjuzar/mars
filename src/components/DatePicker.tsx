"use client";

import { X } from "lucide-react";
import { formatDualDate } from "@/lib/hijri";

interface DatePickerProps {
  /** YYYY-MM-DD (or YYYY-MM-DDTHH:mm when withTime=true) */
  value: string;
  onChange: (val: string) => void;
  withTime?: boolean;
  placeholder?: string;
  required?: boolean;
  min?: string;
}

export function DatePicker({
  value,
  onChange,
  withTime = false,
  placeholder = "Select date",
  required = false,
  min,
}: DatePickerProps) {
  const datePart = value ? value.split("T")[0] : "";
  const hijriLabel =
    datePart && /^\d{4}-\d{2}-\d{2}$/.test(datePart)
      ? formatDualDate(datePart).hijri
      : "";

  return (
    <div className="space-y-1">
      <div className="relative flex items-center gap-1">
        <input
          type={withTime ? "datetime-local" : "date"}
          value={value || ""}
          min={min}
          required={required}
          aria-label={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-2.5 py-1.5 text-xs sm:text-sm text-slate-900 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
        />
        {!required && value && (
          <button
            type="button"
            onClick={() => onChange("")}
            title="Clear date"
            aria-label="Clear date"
            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {hijriLabel && (
        <div className="text-xs font-medium text-slate-600">{hijriLabel}</div>
      )}
    </div>
  );
}
