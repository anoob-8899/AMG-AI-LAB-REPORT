import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

/**
 * Browser-side Supabase client supporting both newer publishable keys
 * (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) and legacy anon keys
 * (`NEXT_PUBLIC_SUPABASE_ANON_KEY`).
 *
 * Never uses or imports privileged server keys.
 */
export function getBrowserSupabaseClient(): SupabaseClient | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const publicKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    ""
  ).trim();

  if (!url || !publicKey) {
    return null;
  }

  if (!browserClient) {
    browserClient = createBrowserClient(url, publicKey);
  }
  return browserClient;
}
