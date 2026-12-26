import "server-only";

import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Client used only to request password-reset emails. The cookie-based client
 * uses PKCE, whose links only work in the browser that asked for them. An
 * iPhone Home Screen app doesn't share cookies with Safari, where email links
 * open, so those links always failed. The implicit flow works in any browser.
 */
export function getSupabaseRecoveryClient() {
  const env = publicEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { flowType: "implicit", autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
