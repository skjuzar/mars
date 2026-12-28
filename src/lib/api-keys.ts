import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/encryption";

export type ApiProvider = "brevo" | "resend" | "radar" | "jotform" | "cloudmersive";

export interface ProviderConfig {
  apiKey: string;
  metadata: Record<string, string>;
}

/**
 * Retrieves decrypted API key for a provider from `api_keys` table (Super Admin Vault),
 * falling back to process.env if not yet configured in DB.
 */
export async function getProviderConfig(
  provider: ApiProvider
): Promise<ProviderConfig | null> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("api_keys")
      .select("encrypted_key, metadata")
      .eq("provider_name", provider)
      .maybeSingle();

    if (!error && data?.encrypted_key) {
      return {
        apiKey: decryptSecret(data.encrypted_key),
        metadata: (data.metadata as Record<string, string>) || {},
      };
    }
  } catch {
    // Fallback to env if DB not configured
  }

  const envMap: Record<ApiProvider, string | undefined> = {
    brevo: process.env.BREVO_API_KEY,
    resend: process.env.RESEND_API_KEY,
    radar: process.env.RADAR_API_KEY,
    jotform: process.env.JOTFORM_API_KEY,
    cloudmersive: process.env.CLOUDMERSIVE_API_KEY,
  };

  const envKey = envMap[provider];
  if (!envKey) return null;

  return {
    apiKey: envKey,
    metadata: {},
  };
}
