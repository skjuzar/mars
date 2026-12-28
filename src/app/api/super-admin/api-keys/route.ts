import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/encryption";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("api_keys")
    .select("id, provider_name, encrypted_key, metadata, updated_by, updated_at")
    .order("provider_name", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const keys = (data || []).map((row) => {
    let masked = "••••••••";
    try {
      masked = maskSecret(decryptSecret(row.encrypted_key));
    } catch {
      masked = "••••••••";
    }
    return {
      id: row.id,
      provider_name: row.provider_name,
      masked_key: masked,
      metadata: row.metadata || {},
      updated_by: row.updated_by,
      updated_at: row.updated_at,
    };
  });

  return NextResponse.json({ keys });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }

  const body = await request.json();
  const providerName = String(body.provider_name || "");
  const apiKey = String(body.api_key || "").trim();
  const metadata = body.metadata || {};

  if (!["brevo", "resend", "radar", "jotform", "cloudmersive"].includes(providerName)) {
    return NextResponse.json({ error: "Invalid provider name" }, { status: 400 });
  }

  if (!apiKey) {
    return NextResponse.json({ error: "API Key is required" }, { status: 400 });
  }

  const admin = createAdminClient();
  const encryptedKey = encryptSecret(apiKey);

  const { error } = await admin.from("api_keys").upsert(
    {
      provider_name: providerName,
      encrypted_key: encryptedKey,
      metadata,
      updated_by: ctx.user.email,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "provider_name" }
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
