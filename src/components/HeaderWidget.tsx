"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Calendar,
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
  ShieldCheck,
  UserCircle,
  Users,
  Armchair,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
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
  userEmail,
  userName,
}: {
  role?: UserRole;
  userEmail?: string;
  userName?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [useMarsLogoImage, setUseMarsLogoImage] = useState(true);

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

  const adminLinks = [
    { href: "/admin/events", label: "Event Master", icon: Compass },
    { href: "/admin/members", label: "Members", icon: Users },
    { href: "/admin/kpis", label: "KPI's", icon: BarChart3 },
    { href: "/admin/jaali-waitlist", label: "Jaali Seats & Waitlist", icon: ListOrdered },
    { href: "/admin/phase3-seating", label: "Lailat-ul Qadr Seating", icon: Armchair },
  ];

  const superAdminLinks = [
    { href: "/admin/seat-master", label: "Seat Master", icon: Armchair },
    { href: "/super-admin/rules", label: "Rule Engine", icon: Scale },
    { href: "/super-admin/email-templates", label: "Email Templates", icon: Mail },
    { href: "/super-admin/api-keys", label: "API Keys", icon: KeyRound },
    { href: "/super-admin/tests", label: "Test Runner", icon: FlaskConical },
  ];

  const showAdmin = role === "admin" || role === "super_admin";
  const showSuperAdmin = role === "super_admin";

  const renderNavLink = (item: { href: string; label: string; icon: React.ElementType }) => {
    const Icon = item.icon;
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
          active
            ? "bg-amber-400 text-emerald-950 shadow-sm"
            : "text-emerald-50 hover:bg-emerald-800/70"
        }`}
      >
        <Icon className="w-4 h-4" />
        <span>{item.label}</span>
      </Link>
    );
  };

  return (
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
          <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="md:hidden p-1.5 rounded-md hover:bg-emerald-800"
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <nav className="hidden md:flex items-center flex-wrap gap-1.5">
              {memberLinks.map(renderNavLink)}
            </nav>

            <div className="flex items-center gap-3">
              <span className="text-xs text-emerald-200 hidden sm:inline">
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
                {adminLinks.map(renderNavLink)}
              </div>
            </div>
          )}

          {showSuperAdmin && (
            <div className="hidden md:block bg-emerald-950/95 border-t border-emerald-800/60">
              <div className="max-w-7xl mx-auto px-4 py-1.5 flex items-center flex-wrap gap-1.5">
                <span className="text-[10px] uppercase tracking-wider text-rose-300 font-semibold pr-1 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Super Admin
                </span>
                {superAdminLinks.map(renderNavLink)}
              </div>
            </div>
          )}

          {mobileOpen && (
            <nav className="md:hidden px-4 pb-3 flex flex-col gap-1 border-t border-emerald-800/50 pt-2">
              {memberLinks.map(renderNavLink)}
              {showAdmin && (
                <>
                  <div className="text-[11px] uppercase text-amber-300 font-semibold mt-2 px-2">
                    Admin Menu
                  </div>
                  {adminLinks.map(renderNavLink)}
                </>
              )}
              {showSuperAdmin && (
                <>
                  <div className="text-[11px] uppercase text-rose-300 font-semibold mt-2 px-2">
                    Super Admin Menu
                  </div>
                  {superAdminLinks.map(renderNavLink)}
                </>
              )}
            </nav>
          )}
        </div>
      )}
    </header>
  );
}
