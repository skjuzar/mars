import { NextRequest, NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") || "/profile";

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const target = new URL(next, origin);
      if (target.pathname === "/profile") {
        target.searchParams.set("email_changed", "1");
      }
      return NextResponse.redirect(target);
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      const target = new URL(next, origin);
      if (target.pathname === "/profile") {
        target.searchParams.set("email_changed", "1");
      }
      return NextResponse.redirect(target);
    }
  }

  return NextResponse.redirect(
    new URL("/?error=email_confirmation_failed", origin)
  );
}
