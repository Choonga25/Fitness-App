import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static files, images, the web manifest, app icons and the barcode reader.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|brand/|icons/|wasm/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
