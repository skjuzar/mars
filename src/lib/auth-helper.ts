import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateAgeFromYob } from "@/lib/validation";
import type { AdminAccessMode } from "@/lib/permissions";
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

  const { data: byAuthUser } = await admin
    .from("member_profiles")
    .select("*")
    .eq("auth_user_id", user.id);

  let byContact: MemberProfile[] = [];
  if (contactIts.length > 0) {
    const { data: contactMembers } = await admin
      .from("member_profiles")
      .select("*")
      .in("its_number", contactIts);
    byContact = (contactMembers || []) as MemberProfile[];
  }

  const directMap = new Map<string, MemberProfile>();
  for (const m of [...((byAuthUser || []) as MemberProfile[]), ...byContact]) {
    directMap.set(m.its_number, m);
  }
  const directMembers = Array.from(directMap.values());

  const hofIds = Array.from(
    new Set(directMembers.map((m) => m.hof_id).filter(Boolean))
  );

  // 2. Fetch all family members sharing those HOF IDs
  let familyRaw: MemberProfile[] = directMembers;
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
      is_sherullah_eligible: age >= 7,
    };
  });

  // Determine role strictly from the authenticated user's own direct profile(s),
  // never inherited from other family members sharing the same HOF ID.
  const ownRoles = directMembers.map((m) => m.role);
  let role: UserRole = "member";
  if (ownRoles.includes("super_admin")) role = "super_admin";
  else if (ownRoles.includes("admin")) role = "admin";

  let adminAccessMode: AdminAccessMode = "full";
  let adminPermissions: string[] = [];
  if (role === "admin") {
    const adminProfiles = directMembers.filter((m) => m.role === "admin");
    const hasFullProfile = adminProfiles.some(
      (m) => m.admin_access_mode !== "custom"
    );
    if (hasFullProfile) {
      adminAccessMode = "full";
    } else {
      adminAccessMode = "custom";
      const permSet = new Set<string>();
      for (const m of adminProfiles) {
        for (const p of m.admin_permissions || []) {
          if (typeof p === "string") permSet.add(p);
        }
      }
      adminPermissions = Array.from(permSet);
    }
  }

  const hasSmallChildren = familyMembers.some(
    (m) =>
      (m.age ?? 99) < 8 ||
      Boolean(m.momkid && m.momkid.toLowerCase() === "keep") ||
      Boolean(m.moms)
  );

  return {
    user,
    role,
    adminAccessMode,
    adminPermissions,
    familyMembers,
    hasSmallChildren,
  };
}
