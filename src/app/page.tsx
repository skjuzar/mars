"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogIn, Mail, Shield, UserPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AppHeader } from "@/components/HeaderWidget";
import { NewsFeed } from "@/components/NewsFeed";
import { emailSchema } from "@/lib/validation";

type AuthMode = "signin" | "signup" | "forgot";

export default function LandingPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [itsNumber, setItsNumber] = useState("");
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
        router.push("/dashboard");
        router.refresh();
      } else if (mode === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: parsedEmail.data,
            password,
            itsNumber: itsNumber.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Sign-up failed");
        setMessage({ type: "success", text: data.message });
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
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ITS Number (Optional if email is on file)
                      </label>
                      <input
                        type="text"
                        value={itsNumber}
                        onChange={(e) => setItsNumber(e.target.value)}
                        placeholder="8-digit ITS Number"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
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
