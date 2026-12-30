"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Calculator,
  Calendar,
  ChevronDown,
  ChevronRight,
  Compass,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  Mail,
  MapPin,
  Menu,
  MoonStar,
  Power,
  Scale,
  ShieldAlert,
  ShieldCheck,
  UserCircle,
  Users,
  Armchair,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  hasAnyKpiPermission,
  hasPermission,
  type AdminAccessMode,
} from "@/lib/permissions";
import type { UserRole } from "@/types/database";

interface GeoNamazData {
  hijri: { formatted: string };
  gregorian: string;
  location: { city: string; state: string; formattedAddress: string };
  namaz: {
    sihoriEnd: string;
    fajrStart: string;
    sunrise: string;
    zawal: string;
    maghrib: string;
  };
}

export function TopRightHijriNamazWidget() {
  const [data, setData] = useState<GeoNamazData | null>(null);

  useEffect(() => {
    const CACHE_KEY = "geo_namaz_cache_v1";
    const CACHE_TTL_MS = 15 * 60 * 1000;

    try {
      const cachedRaw = sessionStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as { ts: number; data: GeoNamazData };
        if (parsed?.data && Date.now() - parsed.ts < CACHE_TTL_MS) {
          setData(parsed.data);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }

    const fetchGeo = (url: string) => {
      fetch(url)
        .then((r) => r.json())
        .then((d) => {
          setData(d);
          try {
            sessionStorage.setItem(
              CACHE_KEY,
              JSON.stringify({ ts: Date.now(), data: d })
            );
          } catch {
            // ignore storage errors
          }
        })
        .catch(() => {});
    };

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchGeo(
            `/api/geo-namaz?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`
          );
        },
        () => {
          fetchGeo("/api/geo-namaz");
        },
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 300000 }
      );
    } else {
      fetchGeo("/api/geo-namaz");
    }
  }, []);

  if (!data) {
    return (
      <div className="text-xs text-emerald-100/80 animate-pulse">
        Loading Hijri Date & Namaz Timings...
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end text-right text-xs text-white">
      <div className="flex items-center gap-2 font-semibold text-amber-200">
        <MoonStar className="w-3.5 h-3.5 shrink-0" />
        <span>{data.hijri.formatted}</span>
        <span className="text-emerald-200/80 font-normal hidden sm:inline">
          ({data.gregorian})
        </span>
      </div>
      <div className="flex items-center gap-1 text-emerald-100/90 mt-0.5">
        <MapPin className="w-3 h-3 shrink-0" />
        <span>{data.location.formattedAddress || `${data.location.city}, ${data.location.state}`}</span>
      </div>
      <div className="flex flex-wrap justify-end gap-x-3 gap-y-0.5 mt-1 text-[11px] bg-emerald-950/50 px-2.5 py-1 rounded-md border border-emerald-700/50">
        <span>
          <strong className="text-amber-300">Sihori End:</strong> {data.namaz.sihoriEnd}
        </span>
        <span>
          <strong className="text-amber-300">Fajr Start:</strong> {data.namaz.fajrStart}
        </span>
        <span>
          <strong className="text-amber-300">Sunrise:</strong> {data.namaz.sunrise}
        </span>
        <span>
          <strong className="text-amber-300">Zawal:</strong> {data.namaz.zawal}
        </span>
        <span>
          <strong className="text-amber-300">Maghrib:</strong> {data.namaz.maghrib}
        </span>
      </div>
    </div>
  );
}

export function AppHeader({
  role,
  adminAccessMode,
  adminPermissions,
  userEmail,
  userName,
}: {
  role?: UserRole;
  adminAccessMode?: AdminAccessMode;
  adminPermissions?: string[];
  userEmail?: string;
  userName?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sherullahDesktopOpen, setSherullahDesktopOpen] = useState(false);
  const [sherullahMobileOpen, setSherullahMobileOpen] = useState(false);
  const [useMarsLogoImage, setUseMarsLogoImage] = useState(true);
  const sherullahMenuRef = useRef<HTMLDivElement>(null);

  const allSherullahLinks = [
    { href: "/admin/jaali-waitlist", label: "Jaali Seats & Waitlist", icon: ListOrdered, perm: "admin:jaali_waitlist" },
    { href: "/admin/phase3-seating", label: "Lailat-ul Qadr Seating", icon: Armchair, perm: "admin:phase3_seating" },
    { href: "/admin/allocation-simulator", label: "Allocation Simulator", icon: Calculator, perm: "admin:allocation_simulator" },
    { href: "/admin/sherullah-email-queue", label: "Email Queue", icon: Mail, perm: "admin:sherullah_email_queue" },
  ];

  const sherullahLinks = allSherullahLinks.filter((item) =>
    hasPermission(role, adminAccessMode, adminPermissions, item.perm)
  );

  const isSherullahActive = sherullahLinks.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  useEffect(() => {
    setMobileOpen(false);
    setSherullahDesktopOpen(false);
    if (
      sherullahLinks.some(
        (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
      )
    ) {
      setSherullahMobileOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        sherullahMenuRef.current &&
        !sherullahMenuRef.current.contains(e.target as Node)
      ) {
        setSherullahDesktopOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSherullahDesktopOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setUseMarsLogoImage(d.use_mars_logo_image !== false);
        }
      })
      .catch(() => {});
  }, []);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const memberLinks = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/profile", label: "My Profile", icon: UserCircle },
    { href: "/events", label: "Events", icon: Calendar },
  ];

  const allAdminLinks = [
    { href: "/admin/events", label: "Event Master", icon: Compass, visible: hasPermission(role, adminAccessMode, adminPermissions, "admin:events") },
    { href: "/admin/members", label: "Members", icon: Users, visible: hasPermission(role, adminAccessMode, adminPermissions, "admin:members") },
    { href: "/admin/kpis", label: "KPI's", icon: BarChart3, visible: hasAnyKpiPermission(role, adminAccessMode, adminPermissions) },
  ];
  const adminLinks = allAdminLinks.filter((item) => item.visible);

  const superAdminLinks = [
    { href: "/admin/seat-master", label: "Seat Master", icon: Armchair },
    { href: "/super-admin/rules", label: "Rule Engine", icon: Scale },
    { href: "/super-admin/email-templates", label: "Email Templates", icon: Mail },
    { href: "/super-admin/api-keys", label: "API Keys", icon: KeyRound },
    { href: "/super-admin/audit-logs", label: "Audit Logs", icon: ShieldAlert },
    { href: "/super-admin/tests", label: "Test Runner", icon: FlaskConical },
  ];

  const showAdmin =
    (role === "admin" || role === "super_admin") &&
    (adminLinks.length > 0 || sherullahLinks.length > 0);
  const showSherullahMenu = sherullahLinks.length > 0;
  const showSuperAdmin = role === "super_admin";

  const renderNavLink = (
    item: { href: string; label: string; icon: React.ElementType },
    options?: { mobile?: boolean; indent?: boolean }
  ) => {
    const Icon = item.icon;
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    const isMobile = options?.mobile;
    const isIndent = options?.indent;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => {
          setMobileOpen(false);
          setSherullahDesktopOpen(false);
        }}
        className={`flex items-center gap-2 px-3 rounded-md text-sm font-medium transition-colors ${
          isMobile ? "min-h-[44px] py-2.5" : "py-1.5 gap-1.5"
        } ${isIndent ? "pl-5" : ""} ${
          active
            ? "bg-amber-400 text-emerald-950 shadow-sm"
            : "text-emerald-50 hover:bg-emerald-800/70"
        }`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span>{item.label}</span>
      </Link>
    );
  };

  return (
    <>
      <header className="relative bg-emerald-950 text-white shadow-md sticky top-0 z-40">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center opacity-40 pointer-events-none"
          style={{ backgroundImage: "url('/header-pattern.jpg')" }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-emerald-950/85 via-emerald-900/60 to-emerald-950/85 pointer-events-none"
        />
        <div className="relative z-10 max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href={userEmail ? "/dashboard" : "/"} className="flex items-center gap-2.5">
              {useMarsLogoImage ? (
                <img
                  src="/mars-logo.jpg"
                  alt="MARS"
                  className="w-10 h-10 rounded-lg object-cover shadow shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-amber-400 text-emerald-950 flex items-center justify-center font-bold text-lg shadow shrink-0">
                  M
                </div>
              )}
              <div>
                <div className="font-bold text-base leading-tight tracking-tight">
                  MARS- Miqaat Access and Registration System
                </div>
                <div className="text-[11px] text-emerald-200/80">
                  Every Miqaat. One Simple Connection.
                </div>
              </div>
            </Link>
          </div>

          <TopRightHijriNamazWidget />
        </div>

        {userEmail && (
          <div className="relative z-10 bg-emerald-950/75 border-t border-emerald-800/60">
            <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-2">
              <nav className="hidden md:flex items-center flex-wrap gap-1.5">
                {memberLinks.map((item) => renderNavLink(item))}
              </nav>

              <span className="text-xs text-emerald-200 md:hidden truncate">
                {userName || userEmail} ({role?.replace("_", " ")})
              </span>

              <div className="flex items-center gap-3 ml-auto">
                <span className="text-xs text-emerald-200 hidden md:inline">
                  {userName || userEmail} ({role?.replace("_", " ")})
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Sign Out"
                  aria-label="Sign Out"
                  className="p-1.5 rounded-full bg-emerald-900/60 border border-emerald-700/70 text-emerald-100 hover:bg-emerald-800 hover:text-amber-300 hover:border-amber-400/50 transition-colors"
                >
                  <Power className="w-4 h-4" />
                </button>
              </div>
            </div>

            {showAdmin && (
              <div className="hidden md:block bg-emerald-950/85 border-t border-emerald-800/50">
                <div className="max-w-7xl mx-auto px-4 py-1.5 flex items-center flex-wrap gap-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold pr-1">
                    Admin
                  </span>
                  {adminLinks.map((item) => renderNavLink(item))}

                  {showSherullahMenu && (
                    <div className="relative" ref={sherullahMenuRef}>
                    <button
                      type="button"
                      onClick={() => setSherullahDesktopOpen((prev) => !prev)}
                      aria-expanded={sherullahDesktopOpen}
                      aria-haspopup="menu"
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                        isSherullahActive
                          ? "bg-amber-400 text-emerald-950 shadow-sm"
                          : "text-emerald-50 hover:bg-emerald-800/70"
                      }`}
                    >
                      <MoonStar className="w-4 h-4" />
                      <span>Sherullah Related</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          sherullahDesktopOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {sherullahDesktopOpen && (
                      <div
                        role="menu"
                        className="absolute left-0 mt-1.5 w-60 rounded-lg bg-emerald-950 border border-emerald-700/80 shadow-xl py-1.5 px-1.5 z-50 flex flex-col gap-1"
                      >
                        {sherullahLinks.map((item) => renderNavLink(item))}
                      </div>
                    )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {showSuperAdmin && (
              <div className="hidden md:block bg-emerald-950/95 border-t border-emerald-800/60">
                <div className="max-w-7xl mx-auto px-4 py-1.5 flex items-center flex-wrap gap-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-rose-300 font-semibold pr-1 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> Super Admin
                  </span>
                  {superAdminLinks.map((item) => renderNavLink(item))}
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      {userEmail && (
        <>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close Menu" : "Open Menu"}
            aria-expanded={mobileOpen}
            className="md:hidden fixed bottom-5 right-5 z-50 flex items-center gap-2 min-h-[48px] px-4 py-2.5 rounded-full bg-emerald-900 text-white border border-amber-400/70 shadow-xl hover:bg-emerald-800 active:scale-95 transition-all"
          >
            {mobileOpen ? (
              <X className="w-5 h-5 text-amber-300" />
            ) : (
              <Menu className="w-5 h-5 text-amber-300" />
            )}
            <span className="text-sm font-semibold">
              {mobileOpen ? "Close" : "Menu"}
            </span>
          </button>

          {mobileOpen && (
            <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
              <div
                aria-hidden="true"
                onClick={() => setMobileOpen(false)}
                className="absolute inset-0 bg-slate-950/60 backdrop-blur-[1px]"
              />
              <nav
                aria-label="Mobile Navigation"
                className="relative z-10 bg-emerald-950 text-white rounded-t-2xl border-t border-emerald-700/80 shadow-2xl max-h-[82vh] overflow-y-auto px-4 pt-3 pb-24 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between pb-2 mb-1 border-b border-emerald-800/70">
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
                    Navigation
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    className="p-2 rounded-lg text-emerald-200 hover:bg-emerald-800/70"
                    aria-label="Close Menu"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {memberLinks.map((item) => renderNavLink(item, { mobile: true }))}

                {showAdmin && (
                  <>
                    <div className="text-[11px] uppercase text-amber-300 font-semibold mt-3 mb-0.5 px-2">
                      Admin Menu
                    </div>
                    {adminLinks.map((item) => renderNavLink(item, { mobile: true }))}

                    {showSherullahMenu && (
                      <>
                        <button
                          type="button"
                          onClick={() => setSherullahMobileOpen((prev) => !prev)}
                          aria-expanded={sherullahMobileOpen}
                          className={`flex items-center justify-between w-full min-h-[44px] px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                            isSherullahActive && !sherullahMobileOpen
                              ? "bg-amber-400 text-emerald-950 shadow-sm"
                              : "text-emerald-50 hover:bg-emerald-800/70"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <MoonStar className="w-4 h-4 shrink-0" />
                            <span>Sherullah Related</span>
                          </span>
                          {sherullahMobileOpen ? (
                            <ChevronDown className="w-4 h-4 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 shrink-0" />
                          )}
                        </button>

                        {sherullahMobileOpen && (
                          <div className="flex flex-col gap-1 border-l-2 border-amber-400/50 ml-4 pl-1">
                            {sherullahLinks.map((item) =>
                              renderNavLink(item, { mobile: true })
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}

                {showSuperAdmin && (
                  <>
                    <div className="text-[11px] uppercase text-rose-300 font-semibold mt-3 mb-0.5 px-2">
                      Super Admin Menu
                    </div>
                    {superAdminLinks.map((item) =>
                      renderNavLink(item, { mobile: true })
                    )}
                  </>
                )}
              </nav>
            </div>
          )}
        </>
      )}
    </>
  );
}
