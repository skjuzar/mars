import { createAdminClient } from "@/lib/supabase/admin";

const buckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Simple in-memory fixed-window rate limiter per key (e.g. IP or user ID).
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = buckets.get(key);

  if (!entry || now >= entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Distributed fixed-window rate limiter backed by Supabase Postgres RPC.
 * Falls back to in-memory checkRateLimit if the RPC/table is unavailable.
 */
export async function checkRateLimitDistributed(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey || url.includes("placeholder")) {
      return checkRateLimit(key, maxRequests, windowMs);
    }

    const admin = createAdminClient();
    const { data, error } = await admin.rpc("check_rate_limit", {
      p_key: key,
      p_max: maxRequests,
      p_window_ms: windowMs,
    });

    if (error || !data) {
      return checkRateLimit(key, maxRequests, windowMs);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (typeof row?.allowed === "boolean") {
      return {
        allowed: row.allowed,
        retryAfterSeconds: Number(row.retry_after_seconds) || 0,
      };
    }
  } catch {
    // Fallback to in-memory rate limit if DB is unreachable
  }

  return checkRateLimit(key, maxRequests, windowMs);
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return headers.get("x-real-ip") || "unknown";
}
