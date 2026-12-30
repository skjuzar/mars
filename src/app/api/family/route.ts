import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isStaff = ctx.role === "admin" || ctx.role === "super_admin";
  const sanitizedFamilyMembers = isStaff
    ? ctx.familyMembers
    : ctx.familyMembers.map(({ yob: _yob, age: _age, ...rest }) => rest);

  return NextResponse.json({
    email: ctx.user.email,
    role: ctx.role,
    adminAccessMode: ctx.adminAccessMode,
    adminPermissions: ctx.adminPermissions,
    hasSmallChildren: ctx.hasSmallChildren,
    familyMembers: sanitizedFamilyMembers,
  });
}
