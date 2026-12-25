import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { appConfig } from "@/config/app.config";
import { ENTRY_COLUMNS, SCHEDULE_COLUMNS, toEntry, toSchedule } from "@/lib/medication-rows";
import { pushEnv } from "@/lib/env";
import { dueReminders, reminderText } from "@/lib/domain/reminders";

/** How far back a run looks, so one missed 5-minute run is caught up. */
export const LOOKBACK_MINUTES = 15;

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth_secret: string;
}

/** Sends one notification. Returns the HTTP status from the push service. */
export type PushSender = (target: PushTarget, payload: string) => Promise<number>;

/** The real sender, using the VAPID keys from the environment. */
export function webPushSender(): PushSender | null {
  const env = pushEnv();
  if (!env) return null;
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  return async (t, payload) => {
    try {
      const res = await webpush.sendNotification(
        { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth_secret } },
        payload,
        { TTL: 60 * 60, urgency: "high" },
      );
      return res.statusCode;
    } catch (e) {
      return (e as { statusCode?: number }).statusCode ?? 500;
    }
  };
}

/** The discreet notification body: no medication name or amount. */
export function reminderPayload(text: string) {
  return JSON.stringify({ title: text, url: "/diary", tag: "reminder" });
}

export interface RunResult {
  users: number;
  reminders: number;
  delivered: number;
  removedSubscriptions: number;
}

/**
 * Sends due diary reminders to every user who turned phone notifications
 * and diary reminders on. Each reminder is logged first, so it is sent once
 * even if runs overlap. Subscriptions the push service says are gone are
 * removed.
 */
export async function sendDueReminders(admin: SupabaseClient, send: PushSender, now = new Date()): Promise<RunResult> {
  const result: RunResult = { users: 0, reminders: 0, delivered: 0, removedSubscriptions: 0 };
  const { data: prefs, error } = await admin
    .from("notification_preferences")
    .select("user_id, reminder_text")
    .eq("web_push_enabled", true)
    .eq("medication_reminders_enabled", true);
  if (error) throw new Error(error.message);
  for (const pref of prefs ?? []) {
    const userId = pref.user_id as string;
    const [{ data: schedRows }, { data: settings }, { data: subs }] = await Promise.all([
      admin
        .from("medication_schedules")
        .select(SCHEDULE_COLUMNS)
        .eq("user_id", userId)
        .eq("reminder_enabled", true)
        .eq("is_active", true)
        .is("deleted_at", null),
      admin.from("user_preferences").select("timezone").eq("user_id", userId).maybeSingle(),
      admin.from("push_subscriptions").select("id, endpoint, p256dh, auth_secret").eq("user_id", userId),
    ]);
    const schedules = ((schedRows ?? []) as Record<string, unknown>[]).map(toSchedule);
    if (!schedules.length || !subs?.length) continue;
    result.users += 1;
    const timezone = (settings?.timezone as string | undefined) ?? appConfig.regional.timezone;
    const since = new Date(now.getTime() - 3 * 86_400_000).toISOString();
    const until = new Date(now.getTime() + 3 * 86_400_000).toISOString();
    const { data: entryRows } = await admin
      .from("medication_entries")
      .select(ENTRY_COLUMNS)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .gte("scheduled_at", since)
      .lte("scheduled_at", until);
    const entries = ((entryRows ?? []) as Record<string, unknown>[]).map(toEntry);
    const payload = reminderPayload(reminderText(pref.reminder_text as string | null, appConfig.name));
    for (const due of dueReminders(schedules, entries, now, LOOKBACK_MINUTES, timezone)) {
      // Claim the reminder first; a duplicate means another run already sent it.
      const { data: claimed } = await admin
        .from("reminder_log")
        .upsert(
          { user_id: userId, schedule_id: due.scheduleId, occurrence_at: due.occurrenceAt, channel: "push" },
          { onConflict: "schedule_id,occurrence_at,channel", ignoreDuplicates: true },
        )
        .select("id");
      if (!claimed?.length) continue;
      result.reminders += 1;
      let delivered = 0;
      for (const sub of subs) {
        const status = await send(sub as PushTarget, payload);
        if (status >= 200 && status < 300) delivered += 1;
        else if (status === 404 || status === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
          result.removedSubscriptions += 1;
        }
      }
      result.delivered += delivered;
      await admin.from("reminder_log").update({ delivered }).eq("id", claimed[0].id);
    }
  }
  return result;
}
