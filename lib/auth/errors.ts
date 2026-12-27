export const SERVICE_UNAVAILABLE =
  "The app can't reach its sign-in service, so this isn't about your password. The Supabase project may be paused or set up incorrectly. Check it in the Supabase dashboard, then try again.";

type AuthFailure = { status?: number; code?: string };

/**
 * True when Supabase Auth itself couldn't be reached or refused the app's own
 * key: no response, a paused project (540), a gateway error, an invalid API key,
 * or a wrong Supabase URL (404). These say nothing about whether an account
 * exists, so they are safe to show. A plain 500 is left out because Auth also
 * returns it when a reset email can't be sent, which only happens for addresses
 * that have an account.
 */
export function authServiceUnavailable({ status }: AuthFailure): boolean {
  return !status || [401, 403, 404].includes(status) || status > 500;
}

/** Wording for a failed password sign-in. Never reveals whether an email has an account. */
export function signInErrorMessage(error: AuthFailure): string {
  if (error.status === 429) return "Too many attempts. Wait a few minutes and try again.";
  if (authServiceUnavailable(error) || error.status === 500) return SERVICE_UNAVAILABLE;
  return "That email and password don't match. Check them and try again.";
}

export type RecoveryLink = { accessToken: string; refreshToken: string } | "invalid" | null;

/**
 * Reads the part after "#" that Supabase adds to a password-reset link.
 * Null means there is nothing there; "invalid" means the link expired, was
 * already used, or isn't a reset link.
 */
export function parseRecoveryHash(hash: string): RecoveryLink {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (accessToken && refreshToken && params.get("type") === "recovery") return { accessToken, refreshToken };
  return accessToken || params.has("error") || params.has("error_code") ? "invalid" : null;
}
