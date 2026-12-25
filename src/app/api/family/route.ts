import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    email: ctx.user.email,
    role: ctx.role,
    hasSmallChildren: ctx.hasSmallChildren,
    familyMembers: ctx.familyMembers,
  });
}
