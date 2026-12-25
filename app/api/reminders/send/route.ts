import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { reminderCronSecret } from "@/lib/env";
import { sendDueReminders, webPushSender } from "@/lib/reminders/send";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Sends due diary reminders as phone notifications (§21). Called every 5
 * minutes by Supabase Cron with `Authorization: Bearer <REMINDER_CRON_SECRET>`
 * (setup in README.md). Anyone else gets 401.
 */
export async function POST(request: NextRequest) {
  const secret = reminderCronSecret();
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const send = webPushSender();
  if (!send) return NextResponse.json({ error: "Phone notification keys aren't set" }, { status: 503 });
  try {
    const result = await sendDueReminders(getSupabaseAdminClient(), send);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Couldn't send reminders" }, { status: 500 });
  }
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
