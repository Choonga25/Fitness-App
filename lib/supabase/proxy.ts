import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { secondFactorRequired } from "@/lib/auth/mfa";

/**
 * Routes that can be opened without signing in. The reminder sender is
 * called by Supabase Cron and checks its own secret instead. The new password
 * page signs in from the emailed link, or goes to sign-in without one.
 */
const PUBLIC_PATHS = ["/login", "/auth/", "/reset-password", "/api/reminders/send"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p));
}

/**
 * Refreshes the Supabase session cookie on every request and keeps signed-out
 * visitors on the sign-in page (§27). If the owner has turned on two-factor
 * authentication, a password-only session is sent to the code page.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          for (const [key, value] of Object.entries(headers ?? {})) {
            response.headers.set(key, value);
          }
        },
      },
    },
  );

  // Validates the JWT. Do not put code between client creation and this call.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string, keepNext = false) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    if (keepNext && pathname !== "/") url.searchParams.set("next", pathname + search);
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  if (!claims) {
    return isPublic(pathname) ? response : redirectTo("/login", true);
  }

  // Signed in: work out whether a second factor is still needed.
  const needsSecondFactor = await secondFactorRequired(supabase, claims);

  if (needsSecondFactor && pathname !== "/login/mfa" && !pathname.startsWith("/auth/")) {
    return redirectTo("/login/mfa", pathname === "/reset-password");
  }
  if (!needsSecondFactor && pathname.startsWith("/login")) {
    return redirectTo("/dashboard");
  }

  return response;
}
