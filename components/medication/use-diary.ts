"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { todayIn } from "@/lib/domain/dates";
import type { MedicationEntry, MedicationSchedule } from "@/lib/domain/medication";
import { ENTRY_COLUMNS, SCHEDULE_COLUMNS, toEntry, toSchedule } from "@/lib/medication-rows";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** Reminder settings the diary needs. */
export interface NotifySettings {
  inApp: boolean;
  reminders: boolean;
  /** The user's own wording, or null for the discreet default. */
  text: string | null;
}

export function useDiaryData(timezone: string) {
  const [data, setData] = useState<{
    today: string;
    schedules: MedicationSchedule[];
    entries: MedicationEntry[];
    notify: NotifySettings;
  } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    const today = todayIn(timezone);
    (async () => {
      const [schedules, entries, notify] = await Promise.all([
        supabase.from("medication_schedules").select(SCHEDULE_COLUMNS).is("deleted_at", null).order("created_at"),
        supabase
          .from("medication_entries")
          .select(ENTRY_COLUMNS)
          .is("deleted_at", null)
          .order("scheduled_at", { ascending: false, nullsFirst: false })
          .limit(2000),
        supabase
          .from("notification_preferences")
          .select("in_app_enabled, medication_reminders_enabled, reminder_text")
          .maybeSingle(),
      ]);
      if (cancelled) return;
      if (schedules.error || entries.error) toast.error("Couldn't load the diary. Check your connection and refresh.");
      setData({
        today,
        schedules: ((schedules.data ?? []) as Record<string, unknown>[]).map(toSchedule),
        entries: ((entries.data ?? []) as Record<string, unknown>[]).map(toEntry),
        notify: {
          inApp: notify.data?.in_app_enabled ?? true,
          reminders: notify.data?.medication_reminders_enabled ?? false,
          text: (notify.data?.reminder_text as string | null) ?? null,
        },
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [timezone, version]);

  return { data, reload };
}
