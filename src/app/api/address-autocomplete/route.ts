import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { autocompleteAddressWithRadar } from "@/lib/radar";
import { checkRateLimitDistributed } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimitDistributed(`addr:${ctx.user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please slow down." },
      { status: 429 }
    );
  }

  const q = request.nextUrl.searchParams.get("q") || "";
  const suggestions = await autocompleteAddressWithRadar(q);
  return NextResponse.json({ suggestions });
}
