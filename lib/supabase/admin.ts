import "server-only";

import { createClient } from "@supabase/supabase-js";
import { publicEnv, serverEnv } from "@/lib/env";

/**
 * Service-role client that bypasses RLS. Server-only, and used only for
 * actions a user cannot do for themselves, such as deleting their own auth
 * account (§27). Never pass its results to the browser without filtering.
 */
export function getSupabaseAdminClient() {
  return createClient(publicEnv().NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
