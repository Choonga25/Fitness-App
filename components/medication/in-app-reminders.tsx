"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { appConfig } from "@/config/app.config";
import { usePreferences } from "@/components/providers/preferences-provider";
import { dueReminders, reminderText } from "@/lib/domain/reminders";
import { ENTRY_COLUMNS, SCHEDULE_COLUMNS, toEntry, toSchedule } from "@/lib/medication-rows";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** Reminders that went off in the last 12 hours still show when the app is opened. */
const SHOW_FOR_MINUTES = 12 * 60;
const CHECK_EVERY_MS = 5 * 60_000;
const seenKey = (scheduleId: string, at: string) => `reminder-seen:${scheduleId}:${at}`;

/**
 * In-app diary reminders (§21): a discreet toast while the app is open, for
 * each reminder that has gone off and isn't recorded yet. Shown once per
 * device. Off when the diary is hidden or reminders are off in Settings.
 */
export function InAppReminders() {
  const { preferences: p, loaded } = usePreferences();
  const router = useRouter();
  const hidden = p.hidden_categories.includes("medication");

  useEffect(() => {
    if (!loaded || hidden) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    const check = async () => {
      const { data: notify } = await supabase
        .from("notification_preferences")
        .select("in_app_enabled, medication_reminders_enabled, reminder_text")
        .maybeSingle();
      if (cancelled || !notify?.in_app_enabled || !notify.medication_reminders_enabled) return;
      const now = new Date();
      const since = new Date(now.getTime() - 3 * 86_400_000).toISOString();
      const [{ data: sched }, { data: entries }] = await Promise.all([
        supabase
          .from("medication_schedules")
          .select(SCHEDULE_COLUMNS)
          .eq("reminder_enabled", true)
          .eq("is_active", true)
          .is("deleted_at", null),
        supabase.from("medication_entries").select(ENTRY_COLUMNS).is("deleted_at", null).gte("scheduled_at", since),
      ]);
      if (cancelled || !sched?.length) return;
      const due = dueReminders(
        (sched as Record<string, unknown>[]).map(toSchedule),
        ((entries ?? []) as Record<string, unknown>[]).map(toEntry),
        now,
        SHOW_FOR_MINUTES,
        p.timezone,
      );
      const text = reminderText(notify.reminder_text as string | null, appConfig.name);
      for (const r of due) {
        const key = seenKey(r.scheduleId, r.occurrenceAt);
        if (localStorage.getItem(key)) continue;
        localStorage.setItem(key, "1");
        toast(text, {
          id: key,
          duration: Infinity,
          action: { label: "Open", onClick: () => router.push("/diary") },
        });
      }
    };
    void check();
    const timer = setInterval(() => void check(), CHECK_EVERY_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [loaded, hidden, p.timezone, router]);

  return null;
}
