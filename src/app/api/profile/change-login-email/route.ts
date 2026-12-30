import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailSchema } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || !ctx.user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const rawEmail = String(body.new_email || "").trim();
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0].message },
      { status: 400 }
    );
  }

  const newEmail = parsed.data.toLowerCase();
  if (newEmail === ctx.user.email.toLowerCase()) {
    return NextResponse.json(
      { error: "New login email must be different from your current login email." },
      { status: 400 }
    );
  }

  // Allow if shared within the same HOF's member_contacts, but block if claimed by a different HOF
  const admin = createAdminClient();
  const { data: contactMatches } = await admin
    .from("member_contacts")
    .select("its_number")
    .eq("contact_type", "email")
    .ilike("contact_value", newEmail);

  const familyItsSet = new Set(ctx.familyMembers.map((m) => m.its_number));
  const outsideHofMatch = (contactMatches || []).some(
    (c) => !familyItsSet.has(c.its_number)
  );
  if (outsideHofMatch) {
    return NextResponse.json(
      {
        error:
          "This email address is associated with another family (HOF) in the portal.",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({ ok: true, newEmail });
}
