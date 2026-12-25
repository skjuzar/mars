"use client";

import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";

export interface AddressSuggestion {
  formattedAddress: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  latitude: number;
  longitude: number;
}

export function AddressAutocomplete({
  value,
  onChange,
  onSelect,
  placeholder = "Start typing address (Radar.com)...",
}: {
  value: string;
  onChange: (val: string) => void;
  onSelect?: (item: AddressSuggestion) => void;
  placeholder?: string;
}) {
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (value.trim().length < 3) {
        setSuggestions([]);
        return;
      }
      fetch(`/api/address-autocomplete?q=${encodeURIComponent(value)}`)
        .then((r) => r.json())
        .then((d) => {
          setSuggestions(Array.isArray(d.suggestions) ? d.suggestions : []);
          setOpen(true);
        })
        .catch(() => {});
    }, 300);

    return () => clearTimeout(timer);
  }, [value]);

  return (
    <div className="relative">
      <div className="relative">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
      </div>
      {open && suggestions.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
          {suggestions.map((item, idx) => (
            <li key={`${item.formattedAddress}-${idx}`}>
              <button
                type="button"
                onClick={() => {
                  onChange(item.formattedAddress);
                  onSelect?.(item);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs hover:bg-emerald-50 border-b border-slate-100 last:border-0"
              >
                {item.formattedAddress}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
