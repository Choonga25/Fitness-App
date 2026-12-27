import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/password";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/** Handles links from Supabase emails, such as password reset. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next =
    searchParams.get("next") === "/reset-password" ? "/reset-password" : safeNextPath(searchParams.get("next"));

  // Reset links carry their session after the "#", which never reaches the
  // server. The browser keeps it across this redirect and the page reads it.
  if (!code && !tokenHash && next === "/reset-password") {
    return NextResponse.redirect(new URL(next, request.url), { status: 303 });
  }

  const supabase = await getSupabaseServerClient();
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("Missing token") };

  return NextResponse.redirect(new URL(error ? "/login?link-expired" : next, request.url), { status: 303 });
}
