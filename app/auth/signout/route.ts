import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/** Signs out on this device and returns to the sign-in page (§27). POST only, so links can't sign you out. */
export async function POST(request: NextRequest) {
  const supabase = await getSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  const url = new URL("/login?signed-out", request.url);
  const response = NextResponse.redirect(url, { status: 303 });
  // Tell the browser to drop cached pages and local data for this site (§28).
  response.headers.set("Clear-Site-Data", '"cache", "storage"');
  return response;
}
