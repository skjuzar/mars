"use client";

import { useEffect, useState } from "react";
import { KeyRound, Save, ShieldCheck } from "lucide-react";
import { PortalShell } from "@/components/PortalShell";

interface KeyRow {
  provider_name: "brevo" | "resend" | "radar" | "jotform" | "cloudmersive";
  masked_key: string;
  metadata: Record<string, string>;
  updated_by?: string;
  updated_at?: string;
}

const PROVIDERS: Array<{
  id: "brevo" | "resend" | "radar" | "jotform" | "cloudmersive";
  label: string;
  desc: string;
  metaHint: string;
}> = [
  {
    id: "brevo",
    label: "Brevo (Primary Email API)",
    desc: "Used first for all sign-up confirmation emails.",
    metaHint: '{"senderEmail": "noreply@yourdomain.com", "senderName": "Community"}',
  },
  {
    id: "resend",
    label: "Resend (Backup Email API)",
    desc: "Automatic failover if Brevo daily/monthly limit is exceeded.",
    metaHint: '{"senderEmail": "Community <onboarding@resend.dev>"}',
  },
  {
    id: "radar",
    label: "Radar.com (Geo-Location & Address Autocomplete)",
    desc: "Used for IP-based Namaz timings & address autocomplete.",
    metaHint: "{}",
  },
  {
    id: "jotform",
    label: "JotForm (Raza Permission Submission)",
    desc: "Automatically submits Raza forms after event sign-up.",
    metaHint: '{"itsFieldId": "3", "nameFieldId": "4", "emailFieldId": "5"}',
  },
  {
    id: "cloudmersive",
    label: "Cloudmersive (Excel Import Antivirus Scan)",
    desc: "Scans uploaded Excel files in-memory for viruses & embedded macros before parsing.",
    metaHint: "{}",
  },
];

export default function SuperAdminApiKeysPage() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [provider, setProvider] = useState<
    "brevo" | "resend" | "radar" | "jotform" | "cloudmersive"
  >("radar");
  const [apiKey, setApiKey] = useState("");
  const [metadataJson, setMetadataJson] = useState("{}");
  const [msg, setMsg] = useState<string | null>(null);
  const [showNewsFeedAfterSignin, setShowNewsFeedAfterSignin] = useState(true);
  const [allowSecondaryContacts, setAllowSecondaryContacts] = useState(true);
  const [eventAnnouncementMinAge, setEventAnnouncementMinAge] = useState(18);
  const [useMarsLogoImage, setUseMarsLogoImage] = useState(true);
  const [jaaliChildMaxAge, setJaaliChildMaxAge] = useState(6);
  const [jaaliAdultMinAge, setJaaliAdultMinAge] = useState(18);
  const [jaaliAdultMaxAge, setJaaliAdultMaxAge] = useState(60);
  const [jaaliProfileMaxExcludedAge, setJaaliProfileMaxExcludedAge] = useState(13);
  const [sherullahReservedJaali, setSherullahReservedJaali] = useState(1);
  const [sherullahWaitlistCapPct, setSherullahWaitlistCapPct] = useState(25);
  const [sherullahEditLockoutHours, setSherullahEditLockoutHours] = useState(4);
  const [sessionIdleTimeoutMinutes, setSessionIdleTimeoutMinutes] = useState(30);
  const [auditLogRetentionDays, setAuditLogRetentionDays] = useState(30);
  const [lqChildMinAge, setLqChildMinAge] = useState(7);
  const [lqChildMaxAge, setLqChildMaxAge] = useState(12);
  const [lqInfantMaxAge, setLqInfantMaxAge] = useState(3);
  const [importAvScanEnabled, setImportAvScanEnabled] = useState(false);
  const [importAvFailClosed, setImportAvFailClosed] = useState(true);
  const [importAvBlockMacros, setImportAvBlockMacros] = useState(true);
  const [savingSetting, setSavingSetting] = useState<string | null>(null);

  const loadKeys = () => {
    fetch("/api/super-admin/api-keys")
      .then((r) => (r.ok ? r.json() : { keys: [] }))
      .then((d) => setKeys(d.keys || []))
      .catch(() => {});
  };

  const loadSettings = () => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setShowNewsFeedAfterSignin(d.show_news_feed_after_signin !== false);
          setAllowSecondaryContacts(d.allow_secondary_contacts !== false);
          if (typeof d.event_announcement_min_age === "number") {
            setEventAnnouncementMinAge(d.event_announcement_min_age);
          }
          setUseMarsLogoImage(d.use_mars_logo_image !== false);
          if (typeof d.jaali_child_max_age === "number") {
            setJaaliChildMaxAge(d.jaali_child_max_age);
          }
          if (typeof d.jaali_adult_min_age === "number") {
            setJaaliAdultMinAge(d.jaali_adult_min_age);
          }
          if (typeof d.jaali_adult_max_age === "number") {
            setJaaliAdultMaxAge(d.jaali_adult_max_age);
          }
          if (typeof d.jaali_profile_max_excluded_age === "number") {
            setJaaliProfileMaxExcludedAge(d.jaali_profile_max_excluded_age);
          }
          if (typeof d.sherullah_reserved_jaali_per_day === "number") {
            setSherullahReservedJaali(d.sherullah_reserved_jaali_per_day);
          }
          if (typeof d.sherullah_waitlist_bonus_cap_pct === "number") {
            setSherullahWaitlistCapPct(d.sherullah_waitlist_bonus_cap_pct);
          }
          if (typeof d.sherullah_edit_lockout_hours === "number") {
            setSherullahEditLockoutHours(d.sherullah_edit_lockout_hours);
          }
          if (typeof d.lq_child_zone_min_age === "number") {
            setLqChildMinAge(d.lq_child_zone_min_age);
          }
          if (typeof d.lq_child_zone_max_age === "number") {
            setLqChildMaxAge(d.lq_child_zone_max_age);
          }
          if (typeof d.lq_infant_max_age === "number") {
            setLqInfantMaxAge(d.lq_infant_max_age);
          }
          if (typeof d.session_idle_timeout_minutes === "number") {
            setSessionIdleTimeoutMinutes(d.session_idle_timeout_minutes);
          }
          if (typeof d.audit_log_retention_days === "number") {
            setAuditLogRetentionDays(d.audit_log_retention_days);
          }
          setImportAvScanEnabled(d.import_av_scan_enabled === true);
          setImportAvFailClosed(d.import_av_fail_closed !== false);
          setImportAvBlockMacros(d.import_av_block_macros !== false);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadKeys();
    loadSettings();
  }, []);

  const handleToggleSetting = async (
    setting_key:
      | "show_news_feed_after_signin"
      | "allow_secondary_contacts"
      | "import_av_scan_enabled"
      | "import_av_fail_closed"
      | "import_av_block_macros",
    nextValue: boolean
  ) => {
    setSavingSetting(setting_key);
    setMsg(null);
    if (setting_key === "show_news_feed_after_signin") {
      setShowNewsFeedAfterSignin(nextValue);
    } else if (setting_key === "allow_secondary_contacts") {
      setAllowSecondaryContacts(nextValue);
    } else if (setting_key === "import_av_scan_enabled") {
      setImportAvScanEnabled(nextValue);
    } else if (setting_key === "import_av_fail_closed") {
      setImportAvFailClosed(nextValue);
    } else {
      setImportAvBlockMacros(nextValue);
    }
    const labelMap: Record<string, string> = {
      show_news_feed_after_signin: "News Feed after sign-in",
      allow_secondary_contacts: "Secondary Email & Phone on Member Profile",
      import_av_scan_enabled: "Cloudmersive AV Scan for Excel Import",
      import_av_fail_closed: "Strict Fail-Closed on AV Scan Error",
      import_av_block_macros: "Cloudmersive Advanced Macro & Script Blocking",
    };
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setting_key, setting_value: nextValue }),
      });
      const d = await res.json();
      if (!res.ok) {
        throw new Error(d.error || "Failed to update setting");
      }
      setMsg(
        `${labelMap[setting_key] || setting_key} turned ${nextValue ? "ON" : "OFF"}.`
      );
    } catch (err) {
      loadSettings();
      setMsg(err instanceof Error ? err.message : "Failed to update setting");
    } finally {
      setSavingSetting(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    let parsedMeta = {};
    try {
      parsedMeta = JSON.parse(metadataJson || "{}");
    } catch {
      setMsg("Metadata must be valid JSON.");
      return;
    }

    const res = await fetch("/api/super-admin/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider_name: provider,
        api_key: apiKey,
        metadata: parsedMeta,
      }),
    });

    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || "Failed to save key");
      return;
    }

    setApiKey("");
    setMsg(`Encrypted & saved ${provider.toUpperCase()} API key.`);
    loadKeys();
  };

  return (
    <PortalShell>
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-rose-600" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Super Admin: API Keys Maintenance
            </h1>
            <p className="text-sm text-slate-600">
              Centralized AES-256-GCM encrypted vault. Accessible only to Super Admin.
            </p>
          </div>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            {msg}
          </div>
        )}

        <form
          onSubmit={handleSave}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Provider
              </label>
              <select
                value={provider}
                onChange={(e) => {
                  const p = e.target.value as "brevo" | "resend" | "radar" | "jotform";
                  setProvider(p);
                  const preset = PROVIDERS.find((x) => x.id === p);
                  if (preset) setMetadataJson(preset.metaHint);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                API Key
              </label>
              <input
                type="password"
                required
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Paste live API key..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Optional Metadata JSON (Sender Email, JotForm Field IDs, etc.)
            </label>
            <textarea
              rows={2}
              value={metadataJson}
              onChange={(e) => setMetadataJson(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>Encrypt &amp; Save API Key</span>
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PROVIDERS.map((p) => {
            const saved = keys.find((k) => k.provider_name === p.id);
            return (
              <div
                key={p.id}
                className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-start justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-emerald-700" />
                    <span>{p.label}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{p.desc}</p>
                  {saved && (
                    <div className="text-[11px] text-slate-600 mt-2 font-mono">
                      Key: {saved.masked_key} &bull; Updated by {saved.updated_by || "Admin"}
                    </div>
                  )}
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                    saved
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {saved ? "Configured" : "Not Set"}
                </span>
              </div>
            );
          })}
        </div>

        {/* Portal Feature & Display Toggles */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-2">
            <h2 className="font-bold text-slate-900">
              Portal Feature &amp; Display Settings
            </h2>
            <p className="text-xs text-slate-500">
              Control post-sign-in News Feed visibility and secondary contact maintenance.
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Cloudmersive AV Scan for Member Excel Import
                </div>
                <p className="text-xs text-slate-500">
                  When ON, uploaded Excel files are scanned via Cloudmersive before
                  client-side parsing. Requires a Cloudmersive API key above (or
                  fail-closed OFF).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={importAvScanEnabled}
                disabled={savingSetting === "import_av_scan_enabled"}
                onClick={() =>
                  handleToggleSetting("import_av_scan_enabled", !importAvScanEnabled)
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  importAvScanEnabled ? "bg-emerald-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    importAvScanEnabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Excel Import AV: Strict Fail-Closed
                </div>
                <p className="text-xs text-slate-500">
                  When ON (recommended), blocks uploads if AV Scan is enabled and the
                  Cloudmersive key is missing or unreachable. When OFF, logs a warning
                  and falls back to Stage 1 local validation.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={importAvFailClosed}
                disabled={savingSetting === "import_av_fail_closed"}
                onClick={() =>
                  handleToggleSetting("import_av_fail_closed", !importAvFailClosed)
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  importAvFailClosed ? "bg-emerald-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    importAvFailClosed ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Excel Import AV: Block Macros &amp; Scripts (Advanced Scan)
                </div>
                <p className="text-xs text-slate-500">
                  Uses Cloudmersive Advanced Scan to reject embedded Office macros,
                  scripts, and executables alongside virus signatures.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={importAvBlockMacros}
                disabled={savingSetting === "import_av_block_macros"}
                onClick={() =>
                  handleToggleSetting("import_av_block_macros", !importAvBlockMacros)
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  importAvBlockMacros ? "bg-emerald-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    importAvBlockMacros ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  News Feed after Sign-In
                </div>
                <p className="text-xs text-slate-500">
                  When off, the News of His Holiness feed is hidden after sign-in. It
                  remains visible on the landing page prior to sign-in.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showNewsFeedAfterSignin}
                disabled={savingSetting === "show_news_feed_after_signin"}
                onClick={() =>
                  handleToggleSetting(
                    "show_news_feed_after_signin",
                    !showNewsFeedAfterSignin
                  )
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  showNewsFeedAfterSignin ? "bg-emerald-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    showNewsFeedAfterSignin ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Secondary Email &amp; Phone on Member Profile
                </div>
                <p className="text-xs text-slate-500">
                  When off, members cannot add or maintain secondary emails or phone
                  numbers — only the default email and phone are maintained.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={allowSecondaryContacts}
                disabled={savingSetting === "allow_secondary_contacts"}
                onClick={() =>
                  handleToggleSetting(
                    "allow_secondary_contacts",
                    !allowSecondaryContacts
                  )
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  allowSecondaryContacts ? "bg-emerald-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    allowSecondaryContacts ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Event Announcement Minimum Age
                </div>
                <p className="text-xs text-slate-500">
                  Members strictly older than this age (age &gt; value) receive the
                  Event Created registration announcement email via BCC.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  value={eventAnnouncementMinAge}
                  onChange={(e) =>
                    setEventAnnouncementMinAge(
                      Math.max(0, Math.floor(Number(e.target.value) || 0))
                    )
                  }
                  className="w-20 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  disabled={savingSetting === "event_announcement_min_age"}
                  onClick={async () => {
                    setSavingSetting("event_announcement_min_age");
                    setMsg(null);
                    try {
                      const res = await fetch("/api/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          setting_key: "event_announcement_min_age",
                          setting_value: eventAnnouncementMinAge,
                        }),
                      });
                      const d = await res.json();
                      if (!res.ok) throw new Error(d.error || "Failed to save age");
                      setMsg(
                        `Event announcement minimum age saved (age > ${eventAnnouncementMinAge}).`
                      );
                    } catch (err) {
                      setMsg(
                        err instanceof Error ? err.message : "Failed to save age"
                      );
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  Save
                </button>
              </div>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  User Idle Session Timeout (Minutes)
                </div>
                <p className="text-xs text-slate-500">
                  Automatically signs out inactive users after this many minutes
                  with a 60-second warning countdown. Set to 0 to disable.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  value={sessionIdleTimeoutMinutes}
                  onChange={(e) =>
                    setSessionIdleTimeoutMinutes(
                      Math.max(0, Math.floor(Number(e.target.value) || 0))
                    )
                  }
                  className="w-20 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  disabled={savingSetting === "session_idle_timeout_minutes"}
                  onClick={async () => {
                    setSavingSetting("session_idle_timeout_minutes");
                    setMsg(null);
                    try {
                      const res = await fetch("/api/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          setting_key: "session_idle_timeout_minutes",
                          setting_value: sessionIdleTimeoutMinutes,
                        }),
                      });
                      const d = await res.json();
                      if (!res.ok)
                        throw new Error(d.error || "Failed to save timeout");
                      setMsg(
                        sessionIdleTimeoutMinutes === 0
                          ? "Idle session timeout disabled."
                          : `Idle session timeout saved (${sessionIdleTimeoutMinutes} minutes).`
                      );
                    } catch (err) {
                      setMsg(
                        err instanceof Error
                          ? err.message
                          : "Failed to save timeout"
                      );
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  Save
                </button>
              </div>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Deleted-Event Audit Log Retention (Days)
                </div>
                <p className="text-xs text-slate-500">
                  Number of days after an event is deleted before its audit logs become
                  eligible for purge (default 30 days). Active event logs are never
                  auto-expired.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={3650}
                  value={auditLogRetentionDays}
                  onChange={(e) =>
                    setAuditLogRetentionDays(
                      Math.max(0, Math.floor(Number(e.target.value) || 0))
                    )
                  }
                  className="w-20 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  disabled={savingSetting === "audit_log_retention_days"}
                  onClick={async () => {
                    setSavingSetting("audit_log_retention_days");
                    setMsg(null);
                    try {
                      const res = await fetch("/api/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          setting_key: "audit_log_retention_days",
                          setting_value: auditLogRetentionDays,
                        }),
                      });
                      const d = await res.json();
                      if (!res.ok)
                        throw new Error(d.error || "Failed to save retention days");
                      setMsg(
                        `Deleted-event audit log retention saved (${auditLogRetentionDays} days).`
                      );
                    } catch (err) {
                      setMsg(
                        err instanceof Error
                          ? err.message
                          : "Failed to save retention days"
                      );
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  Save
                </button>
              </div>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Header Logo Style
                </div>
                <p className="text-xs text-slate-500">
                  Choose between displaying the MARS orbital logo image or the yellow
                  &apos;M&apos; square in the top navigation bar.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={savingSetting === "use_mars_logo_image"}
                  onClick={async () => {
                    if (useMarsLogoImage) return;
                    setSavingSetting("use_mars_logo_image");
                    setUseMarsLogoImage(true);
                    setMsg(null);
                    try {
                      const res = await fetch("/api/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          setting_key: "use_mars_logo_image",
                          setting_value: true,
                        }),
                      });
                      const d = await res.json();
                      if (!res.ok) throw new Error(d.error || "Failed to update");
                      setMsg("Header Logo updated to Display Image.");
                    } catch (err) {
                      loadSettings();
                      setMsg(err instanceof Error ? err.message : "Failed to update");
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors ${
                    useMarsLogoImage
                      ? "bg-emerald-700 text-white border-emerald-700"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  Display Image
                </button>
                <button
                  type="button"
                  disabled={savingSetting === "use_mars_logo_image"}
                  onClick={async () => {
                    if (!useMarsLogoImage) return;
                    setSavingSetting("use_mars_logo_image");
                    setUseMarsLogoImage(false);
                    setMsg(null);
                    try {
                      const res = await fetch("/api/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          setting_key: "use_mars_logo_image",
                          setting_value: false,
                        }),
                      });
                      const d = await res.json();
                      if (!res.ok) throw new Error(d.error || "Failed to update");
                      setMsg("Header Logo updated to 'M' Square.");
                    } catch (err) {
                      loadSettings();
                      setMsg(err instanceof Error ? err.message : "Failed to update");
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors ${
                    !useMarsLogoImage
                      ? "bg-amber-400 text-emerald-950 border-amber-500"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  &apos;M&apos; Square
                </button>
              </div>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Jaali Eligibility by Age Thresholds
                </div>
                <p className="text-xs text-slate-500">
                  Configure Child Max Age (&le; {jaaliChildMaxAge}) and Adult Guardian
                  Age Range ({jaaliAdultMinAge}–{jaaliAdultMaxAge}) used in KPI&apos;s
                  and Jaali Eligibility by Age.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1">
                  <span className="text-slate-600 font-medium">Child &le;</span>
                  <input
                    type="number"
                    min={0}
                    value={jaaliChildMaxAge}
                    onChange={(e) =>
                      setJaaliChildMaxAge(
                        Math.max(0, Math.floor(Number(e.target.value) || 0))
                      )
                    }
                    className="w-16 px-2 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="flex items-center gap-1">
                  <span className="text-slate-600 font-medium">Adult Min</span>
                  <input
                    type="number"
                    min={0}
                    value={jaaliAdultMinAge}
                    onChange={(e) =>
                      setJaaliAdultMinAge(
                        Math.max(0, Math.floor(Number(e.target.value) || 0))
                      )
                    }
                    className="w-16 px-2 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="flex items-center gap-1">
                  <span className="text-slate-600 font-medium">Adult Max</span>
                  <input
                    type="number"
                    min={0}
                    value={jaaliAdultMaxAge}
                    onChange={(e) =>
                      setJaaliAdultMaxAge(
                        Math.max(0, Math.floor(Number(e.target.value) || 0))
                      )
                    }
                    className="w-16 px-2 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="flex items-center gap-1">
                  <span className="text-slate-600 font-medium">Member Excl &le;</span>
                  <input
                    type="number"
                    min={0}
                    value={jaaliProfileMaxExcludedAge}
                    onChange={(e) =>
                      setJaaliProfileMaxExcludedAge(
                        Math.max(0, Math.floor(Number(e.target.value) || 0))
                      )
                    }
                    className="w-16 px-2 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <button
                  type="button"
                  disabled={savingSetting === "jaali_ages"}
                  onClick={async () => {
                    setSavingSetting("jaali_ages");
                    setMsg(null);
                    try {
                      await Promise.all([
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "jaali_child_max_age",
                            setting_value: jaaliChildMaxAge,
                          }),
                        }),
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "jaali_adult_min_age",
                            setting_value: jaaliAdultMinAge,
                          }),
                        }),
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "jaali_adult_max_age",
                            setting_value: jaaliAdultMaxAge,
                          }),
                        }),
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "jaali_profile_max_excluded_age",
                            setting_value: jaaliProfileMaxExcludedAge,
                          }),
                        }),
                      ]);
                      setMsg(
                        `Jaali age thresholds saved (Child <= ${jaaliChildMaxAge}, Adult ${jaaliAdultMinAge}–${jaaliAdultMaxAge}, Member Excl <= ${jaaliProfileMaxExcludedAge}).`
                      );
                    } catch (err) {
                      setMsg(
                        err instanceof Error ? err.message : "Failed to save thresholds"
                      );
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                >
                  Save
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 text-xs pt-3 border-t border-slate-100">
              <div>
                <div className="font-semibold text-slate-800">
                  Sherullah Phase 2: Reserved Seats, Waitlist Cap &amp; Edit Lockout
                </div>
                <div className="text-slate-600">
                  Configure reserved Jaali seats/day, waitlist bonus cap (%), and
                  member edit lockout hours before event time.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-slate-700 font-medium">
                  <span>Reserved/Day</span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={sherullahReservedJaali}
                    onChange={(e) =>
                      setSherullahReservedJaali(
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className="w-14 px-2 py-1 text-xs border border-slate-300 rounded-lg text-center"
                  />
                </label>
                <label className="flex items-center gap-1 text-slate-700 font-medium">
                  <span>Waitlist Cap %</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={sherullahWaitlistCapPct}
                    onChange={(e) =>
                      setSherullahWaitlistCapPct(
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className="w-16 px-2 py-1 text-xs border border-slate-300 rounded-lg text-center"
                  />
                </label>
                <label className="flex items-center gap-1 text-slate-700 font-medium">
                  <span>Lockout Hrs</span>
                  <input
                    type="number"
                    min={0}
                    max={72}
                    value={sherullahEditLockoutHours}
                    onChange={(e) =>
                      setSherullahEditLockoutHours(
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className="w-14 px-2 py-1 text-xs border border-slate-300 rounded-lg text-center"
                  />
                </label>
                <button
                  type="button"
                  disabled={savingSetting === "sherullah_p2"}
                  onClick={async () => {
                    setSavingSetting("sherullah_p2");
                    setMsg(null);
                    try {
                      await Promise.all([
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "sherullah_reserved_jaali_per_day",
                            setting_value: sherullahReservedJaali,
                          }),
                        }),
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "sherullah_waitlist_bonus_cap_pct",
                            setting_value: sherullahWaitlistCapPct,
                          }),
                        }),
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "sherullah_edit_lockout_hours",
                            setting_value: sherullahEditLockoutHours,
                          }),
                        }),
                      ]);
                      setMsg(
                        `Sherullah Phase 2 settings saved (Reserved: ${sherullahReservedJaali}/day, Waitlist Cap: ${sherullahWaitlistCapPct}%, Lockout: ${sherullahEditLockoutHours}h).`
                      );
                    } catch (err) {
                      setMsg(
                        err instanceof Error ? err.message : "Failed to save settings"
                      );
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                >
                  Save
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 text-xs pt-3 border-t border-slate-100">
              <div>
                <div className="font-semibold text-slate-800">
                  Phase 3 (Lailat-ul Qadr): Child Seat Zone Age Range
                </div>
                <div className="text-slate-600">
                  Age range assigned to the Child Seat Zone during Phase 3 auto-proposal.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-slate-700 font-medium">
                  <span>Min Age</span>
                  <input
                    type="number"
                    min={1}
                    max={18}
                    value={lqChildMinAge}
                    onChange={(e) =>
                      setLqChildMinAge(Math.max(1, Number(e.target.value) || 7))
                    }
                    className="w-14 px-2 py-1 text-xs border border-slate-300 rounded-lg text-center"
                  />
                </label>
                <label className="flex items-center gap-1 text-slate-700 font-medium">
                  <span>Max Age</span>
                  <input
                    type="number"
                    min={1}
                    max={18}
                    value={lqChildMaxAge}
                    onChange={(e) =>
                      setLqChildMaxAge(Math.max(1, Number(e.target.value) || 12))
                    }
                    className="w-14 px-2 py-1 text-xs border border-slate-300 rounded-lg text-center"
                  />
                </label>
                <button
                  type="button"
                  disabled={savingSetting === "lq_child_age"}
                  onClick={async () => {
                    setSavingSetting("lq_child_age");
                    setMsg(null);
                    try {
                      await Promise.all([
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "lq_child_zone_min_age",
                            setting_value: lqChildMinAge,
                          }),
                        }),
                        fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            setting_key: "lq_child_zone_max_age",
                            setting_value: lqChildMaxAge,
                          }),
                        }),
                      ]);
                      setMsg(
                        `Phase 3 Child Zone age range saved (${lqChildMinAge}–${lqChildMaxAge}).`
                      );
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                >
                  Save
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 text-xs pt-3 border-t border-slate-100">
              <div>
                <div className="font-semibold text-slate-800">
                  Phase 3 (Lailat-ul Qadr): +Child Adjacent Seat Age Threshold
                </div>
                <div className="text-slate-600">
                  Children 0–Infant Max Age share 1 adjacent seat per 2 children;
                  children above Infant Max Age up to Young Child Max Age (
                  {jaaliChildMaxAge}) get 1 adjacent seat each next to their +Child
                  guardian.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-slate-700 font-medium">
                  <span>Infant Max Age (0–N: 1 seat/2)</span>
                  <input
                    type="number"
                    min={0}
                    max={6}
                    value={lqInfantMaxAge}
                    onChange={(e) =>
                      setLqInfantMaxAge(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-14 px-2 py-1 text-xs border border-slate-300 rounded-lg text-center"
                  />
                </label>
                <button
                  type="button"
                  disabled={savingSetting === "lq_infant_age"}
                  onClick={async () => {
                    setSavingSetting("lq_infant_age");
                    setMsg(null);
                    try {
                      await fetch("/api/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          setting_key: "lq_infant_max_age",
                          setting_value: lqInfantMaxAge,
                        }),
                      });
                      setMsg(
                        `Phase 3 +Child Infant Max Age saved (0–${lqInfantMaxAge}: 1 seat per 2 children).`
                      );
                    } finally {
                      setSavingSetting(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
