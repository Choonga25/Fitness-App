"use server";

import { z } from "zod";
import { appConfig } from "@/config/app.config";
import { reminderText } from "@/lib/domain/reminders";
import { reminderPayload, webPushSender, type PushTarget } from "@/lib/reminders/send";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };
const expired: Result = { ok: false, error: "Your session has expired. Sign in again." };

async function session() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

const settingsSchema = z.object({
  in_app_enabled: z.boolean().optional(),
  medication_reminders_enabled: z.boolean().optional(),
  reminder_text: z.string().trim().max(80).nullable().optional(),
});

/** Saves reminder settings (§21). Blank wording goes back to the discreet default. */
export async function saveNotificationSettings(input: z.input<typeof settingsSchema>): Promise<Result> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Keep the wording to 80 characters." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const row: Record<string, unknown> = { ...parsed.data };
  if ("reminder_text" in row) row.reminder_text = (row.reminder_text as string | null) || null;
  const { error } = await supabase.from("notification_preferences").update(row).eq("user_id", userId);
  return error ? { ok: false, error: "Couldn't save. Try again." } : { ok: true };
}

const subscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://").max(2000),
  p256dh: z.string().min(20).max(200),
  auth: z.string().min(8).max(100),
  userAgent: z.string().max(300).nullable(),
});

/** Stores this device's phone notification subscription and turns phone notifications on. */
export async function savePushSubscription(input: z.input<typeof subscriptionSchema>): Promise<Result> {
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "This browser gave an unexpected subscription." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const v = parsed.data;
  const { error } = await supabase
    .from("push_subscriptions")
    .upsert(
      { endpoint: v.endpoint, p256dh: v.p256dh, auth_secret: v.auth, user_agent: v.userAgent },
      { onConflict: "endpoint" },
    );
  if (error) return { ok: false, error: "Couldn't save this device. Try again." };
  await supabase.from("notification_preferences").update({ web_push_enabled: true }).eq("user_id", userId);
  return { ok: true };
}

/** Forgets this device. Phone notifications turn off when no devices are left. */
export async function removePushSubscription(endpoint: string): Promise<Result> {
  const { supabase, userId } = await session();
  if (!userId) return expired;
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  const { count } = await supabase.from("push_subscriptions").select("id", { count: "exact", head: true });
  if (!count) await supabase.from("notification_preferences").update({ web_push_enabled: false }).eq("user_id", userId);
  return { ok: true };
}

/** Sends a test notification to every device you've turned on. */
export async function sendTestNotification(): Promise<Result> {
  const send = webPushSender();
  if (!send) return { ok: false, error: "Phone notifications aren't set up on the server yet." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const [{ data: subs }, { data: pref }] = await Promise.all([
    supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth_secret"),
    supabase.from("notification_preferences").select("reminder_text").maybeSingle(),
  ]);
  if (!subs?.length) return { ok: false, error: "Turn on phone notifications on this device first." };
  const payload = reminderPayload(reminderText(pref?.reminder_text as string | null, appConfig.name));
  let delivered = 0;
  for (const s of subs) {
    const status = await send(s as PushTarget, payload);
    if (status >= 200 && status < 300) delivered += 1;
    else if (status === 404 || status === 410) await supabase.from("push_subscriptions").delete().eq("id", s.id);
  }
  return delivered
    ? { ok: true }
    : { ok: false, error: "The notification couldn't be delivered. Turn it off and on again." };
}
