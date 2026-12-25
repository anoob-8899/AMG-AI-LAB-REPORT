import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { EnvConfigError, getServerEnv, isPlaceholderValue, isValidUrl } from "@/lib/env";

if (typeof window !== "undefined") {
  throw new Error(
    "Security violation: src/lib/supabase/server.ts is a server-only module and must never be imported in client-side code."
  );
}

/**
 * Checks whether Supabase public URL and public key are configured.
 */
export function isSupabaseConfigured(): boolean {
  const env = getServerEnv();
  return (
    isValidUrl(env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(env.SUPABASE_PUBLIC_KEY) &&
    !isPlaceholderValue(env.SUPABASE_PUBLIC_KEY)
  );
}

/**
 * Checks whether Supabase privileged key (SUPABASE_SECRET_KEY or legacy SUPABASE_SERVICE_ROLE_KEY)
 * is configured on the server.
 */
export function isSupabaseAdminConfigured(): boolean {
  const env = getServerEnv();
  return (
    isValidUrl(env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(env.SUPABASE_PRIVILEGED_KEY) &&
    !isPlaceholderValue(env.SUPABASE_PRIVILEGED_KEY)
  );
}

/**
 * Creates a cookie-bound SSR Supabase client that operates under the signed-in user's
 * RLS context. Supports both publishable and legacy anon keys.
 */
export async function createServerSupabaseClient(): Promise<SupabaseClient> {
  const env = getServerEnv();
  if (!isSupabaseConfigured()) {
    throw new EnvConfigError(
      "Supabase URL or public key (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY) is not configured.",
      "SUPABASE_NOT_CONFIGURED",
      503
    );
  }

  const cookieStore = await cookies();

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_PUBLIC_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where mutating cookies is not allowed;
          // middleware handles session refresh.
        }
      },
    },
  });
}

/**
 * Creates a server-only privileged Supabase client using SUPABASE_SECRET_KEY
 * (or legacy SUPABASE_SERVICE_ROLE_KEY).
 *
 * Bypasses RLS — MUST ONLY be used after explicit server-side authorization checks
 * or for system administration/audit operations.
 */
export function createAdminSupabaseClient(): SupabaseClient {
  const env = getServerEnv();
  if (!isSupabaseAdminConfigured()) {
    throw new EnvConfigError(
      "Supabase privileged key (SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY) is not configured.",
      "SUPABASE_ADMIN_NOT_CONFIGURED",
      503
    );
  }

  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_PRIVILEGED_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
