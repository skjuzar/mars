import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateAgeFromYob } from "@/lib/validation";
import type { MemberProfile, UserRole } from "@/types/database";

export async function getAuthenticatedContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return null;
  }

  const admin = createAdminClient();
  const email = user.email.toLowerCase();

  // 1. Find all ITS numbers associated with this auth_user_id or email
  const { data: contactMatches } = await admin
    .from("member_contacts")
    .select("its_number")
    .eq("contact_type", "email")
    .ilike("contact_value", email);

  const contactIts = (contactMatches || []).map((c) => c.its_number);

  const { data: directMembers } = await admin
    .from("member_profiles")
    .select("*")
    .or(
      contactIts.length > 0
        ? `auth_user_id.eq.${user.id},its_number.in.(${contactIts.join(",")})`
        : `auth_user_id.eq.${user.id}`
    );

  const hofIds = Array.from(
    new Set((directMembers || []).map((m) => m.hof_id).filter(Boolean))
  );

  // 2. Fetch all family members sharing those HOF IDs
  let familyRaw: MemberProfile[] = directMembers || [];
  if (hofIds.length > 0) {
    const { data: hofMembers } = await admin
      .from("member_profiles")
      .select("*, contacts:member_contacts(*)")
      .in("hof_id", hofIds)
      .order("yob", { ascending: true });
    if (hofMembers && hofMembers.length > 0) {
      familyRaw = hofMembers as MemberProfile[];
    }
  }

  const familyMembers = familyRaw.map((m) => {
    const age = calculateAgeFromYob(m.yob);
    return {
      ...m,
      age,
      is_adult: age >= 14,
    };
  });

  // Determine highest role among linked members
  const roles = familyMembers.map((m) => m.role);
  let role: UserRole = "member";
  if (roles.includes("super_admin")) role = "super_admin";
  else if (roles.includes("admin")) role = "admin";

  const hasSmallChildren = familyMembers.some(
    (m) =>
      (m.age ?? 99) < 8 ||
      Boolean(m.momkid && m.momkid.toLowerCase() === "keep") ||
      Boolean(m.moms)
  );

  return {
    user,
    role,
    familyMembers,
    hasSmallChildren,
  };
}
