"use client";

import { useState } from "react";
import { KeyRound, LogIn, Mail, Shield, UserPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AppHeader } from "@/components/HeaderWidget";
import { NewsFeed } from "@/components/NewsFeed";
import { emailSchema } from "@/lib/validation";

type AuthMode = "signin" | "signup" | "forgot";

export default function LandingPage() {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [itsNumber, setItsNumber] = useState("");
  const [isGuestMode, setIsGuestMode] = useState(false);
  const [guestFirstName, setGuestFirstName] = useState("");
  const [guestMiddleName, setGuestMiddleName] = useState("");
  const [guestLastName, setGuestLastName] = useState("");
  const [guestHofId, setGuestHofId] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestYob, setGuestYob] = useState("");
  const [guestChair, setGuestChair] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);

    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setMessage({ type: "error", text: parsedEmail.error.errors[0].message });
      return;
    }

    setLoading(true);
    const supabase = createClient();

    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: parsedEmail.data,
          password,
        });
        if (error) throw error;
        window.location.assign("/dashboard");
      } else if (mode === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: parsedEmail.data,
            password,
            itsNumber: itsNumber.trim() || undefined,
            ...(isGuestMode
              ? {
                  isGuest: true,
                  first_name: guestFirstName.trim(),
                  middle_name: guestMiddleName.trim(),
                  last_name: guestLastName.trim(),
                  hof_id: guestHofId.trim(),
                  phone: guestPhone.trim(),
                  yob: Number(guestYob),
                  chair: guestChair,
                }
              : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.code === "GUEST_REGISTRATION_REQUIRED") {
            setIsGuestMode(true);
          }
          throw new Error(data.error || "Sign-up failed");
        }
        setMessage({ type: "success", text: data.message });
        setIsGuestMode(false);
        setGuestFirstName("");
        setGuestMiddleName("");
        setGuestLastName("");
        setGuestHofId("");
        setGuestPhone("");
        setGuestYob("");
        setGuestChair(false);
        setMode("signin");
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(parsedEmail.data, {
          redirectTo: `${window.location.origin}/dashboard`,
        });
        if (error) throw error;
        setMessage({
          type: "success",
          text: "Password reset link sent to your email address.",
        });
      }
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Authentication error",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setMessage(null);
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setMessage({
        type: "error",
        text: "Enter your registered email address first to resend verification.",
      });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: parsedEmail.data }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to resend verification email.");
      setMessage({ type: "success", text: data.message });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to resend verification email.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <AppHeader />

      <main className="flex-1">
        {/* Hero + Auth Section */}
        <section className="bg-gradient-to-br from-emerald-50 via-white to-amber-50/40 border-b border-slate-200 py-10 px-4">
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                <Shield className="w-3.5 h-3.5" />
                Your Gateway to Every Miqaat
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                A Connected Miqaat Experience
              </h1>
              <p className="text-slate-600 text-sm sm:text-base max-w-xl leading-relaxed">
                Sign in with your registered community email to manage your family
                profile (grouped by HOF ID &amp; ITS Number), sign up for upcoming
                events, make seating allocations, and view
                community registrations.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
                <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-sm">
                  <div className="font-bold text-emerald-800">Family Grouping</div>
                  <div className="text-slate-500 mt-0.5">
                    Select any eligible adult (14+) under your HOF ID
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-sm">
                  <div className="font-bold text-emerald-800">Smart Seating</div>
                  <div className="text-slate-500 mt-0.5">
                    VIP, Chair, Children&apos;s &amp; General zones by profile
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-sm">
                  <div className="font-bold text-emerald-800">Dual Calendar</div>
                  <div className="text-slate-500 mt-0.5">
                    Gregorian &amp; Hijri dates with Namaz timings
                  </div>
                </div>
              </div>
            </div>

            {/* Auth Card */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
                <div className="flex border-b border-slate-200 mb-5 text-sm font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setMessage(null);
                    }}
                    className={`flex-1 pb-2.5 border-b-2 transition-colors ${
                      mode === "signin"
                        ? "border-emerald-700 text-emerald-800 font-semibold"
                        : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setMessage(null);
                    }}
                    className={`flex-1 pb-2.5 border-b-2 transition-colors ${
                      mode === "signup"
                        ? "border-emerald-700 text-emerald-800 font-semibold"
                        : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    New Sign-Up
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setMessage(null);
                    }}
                    className={`flex-1 pb-2.5 border-b-2 transition-colors ${
                      mode === "forgot"
                        ? "border-emerald-700 text-emerald-800 font-semibold"
                        : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Forgot
                  </button>
                </div>

                {message && (
                  <div
                    className={`mb-4 p-3 rounded-lg text-xs font-medium ${
                      message.type === "error"
                        ? "bg-rose-50 text-rose-700 border border-rose-200"
                        : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    }`}
                  >
                    {message.text}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Registered Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="member@example.com"
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  {mode === "signup" && (
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-slate-700">
                            {isGuestMode
                              ? "ITS Number *"
                              : "ITS Number (Optional if email is on file)"}
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setIsGuestMode((prev) => !prev);
                              setMessage(null);
                            }}
                            className="text-[11px] font-semibold text-emerald-700 hover:underline"
                          >
                            {isGuestMode ? "Standard Member Sign-Up" : "New Guest? Register here"}
                          </button>
                        </div>
                        <input
                          type="text"
                          required={isGuestMode}
                          value={itsNumber}
                          onChange={(e) => setItsNumber(e.target.value)}
                          placeholder="8-digit ITS Number"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>

                      {isGuestMode && (
                        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-amber-950">
                              Guest Registration Details
                            </span>
                            <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-bold">
                              Guest: Y (Locked)
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                                First Name *
                              </label>
                              <input
                                type="text"
                                required
                                value={guestFirstName}
                                onChange={(e) => setGuestFirstName(e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                                Middle Name *
                              </label>
                              <input
                                type="text"
                                required
                                value={guestMiddleName}
                                onChange={(e) => setGuestMiddleName(e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                                Last Name *
                              </label>
                              <input
                                type="text"
                                required
                                value={guestLastName}
                                onChange={(e) => setGuestLastName(e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                                HOF ID *
                              </label>
                              <input
                                type="text"
                                required
                                value={guestHofId}
                                onChange={(e) => setGuestHofId(e.target.value)}
                                placeholder="HOF ITS #"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                                Phone *
                              </label>
                              <input
                                type="tel"
                                required
                                value={guestPhone}
                                onChange={(e) => setGuestPhone(e.target.value)}
                                placeholder="(512) 555-1234"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                                YOB *
                              </label>
                              <input
                                type="number"
                                required
                                min={1900}
                                max={2100}
                                value={guestYob}
                                onChange={(e) => setGuestYob(e.target.value)}
                                placeholder="e.g. 1988"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={guestChair}
                                onChange={(e) => setGuestChair(e.target.checked)}
                              />
                              <span className="font-semibold text-slate-700">
                                Chair Required
                              </span>
                            </label>
                            <label className="flex items-center gap-2 opacity-75 cursor-not-allowed">
                              <input type="checkbox" checked readOnly disabled />
                              <span className="font-semibold text-slate-700">
                                Guest (Y)
                              </span>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {mode !== "forgot" && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    {mode === "signin" && <LogIn className="w-4 h-4" />}
                    {mode === "signup" && <UserPlus className="w-4 h-4" />}
                    {mode === "forgot" && <Mail className="w-4 h-4" />}
                    <span>
                      {loading
                        ? "Please wait..."
                        : mode === "signin"
                          ? "Sign In"
                          : mode === "signup"
                            ? "Verify & Create Account"
                            : "Send Reset Link"}
                    </span>
                  </button>

                  {mode === "signin" && (
                    <div className="text-center pt-1">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleResendVerification}
                        className="text-xs font-medium text-emerald-700 hover:underline disabled:opacity-50"
                      >
                        Resend Verification Email
                      </button>
                    </div>
                  )}
                </form>
              </div>
            </div>
          </div>
        </section>

        {/* Live News Feed on Landing Page */}
        <NewsFeed />
      </main>
    </div>
  );
}
