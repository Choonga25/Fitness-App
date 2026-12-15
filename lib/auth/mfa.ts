import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * True when the signed-in user has two-factor sign-in turned on but this
 * session hasn't passed it yet. The database enforces the same rule for every
 * table (migration ..._require_second_factor.sql); this check only decides
 * which page to show.
 */
export async function secondFactorRequired(
  supabase: SupabaseClient,
  claims: { aal?: string } | null | undefined,
): Promise<boolean> {
  if (!claims || claims.aal === "aal2") return false;
  const { data, error } = await supabase.rpc("second_factor_required");
  // Fail closed: if we can't tell, ask for the code.
  if (error) return true;
  return data === true;
}
