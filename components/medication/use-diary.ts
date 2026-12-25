"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { todayIn } from "@/lib/domain/dates";
import type { MedicationEntry, MedicationSchedule, MedicationStatus } from "@/lib/domain/medication";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function toSchedule(r: Record<string, unknown>): MedicationSchedule {
  return {
    id: r.id as string,
    medicationName: r.medication_name as string,
    concentrationMgPerMl: num(r.concentration_mg_per_ml),
    plannedDoseMg: num(r.planned_dose_mg),
    plannedVolumeMl: num(r.planned_volume_ml),
    intervalDays: num(r.interval_days),
    weekdays: (r.weekdays as number[] | null) ?? null,
    timeOfDay: r.time_of_day ? (r.time_of_day as string).slice(0, 5) : null,
    startDate: r.start_date as string,
    endDate: (r.end_date as string | null) ?? null,
    isActive: !!r.is_active,
    reminderEnabled: !!r.reminder_enabled,
    reminderMinutesBefore: num(r.reminder_minutes_before),
    notes: (r.notes as string | null) ?? null,
  };
}

export function toEntry(r: Record<string, unknown>): MedicationEntry {
  return {
    id: r.id as string,
    scheduleId: (r.schedule_id as string | null) ?? null,
    medicationName: r.medication_name as string,
    status: r.status as MedicationStatus,
    scheduledAt: (r.scheduled_at as string | null) ?? null,
    actualAt: (r.actual_at as string | null) ?? null,
    rescheduledTo: (r.rescheduled_to as string | null) ?? null,
    doseMg: num(r.dose_mg),
    volumeMl: num(r.volume_ml),
    concentrationMgPerMl: num(r.concentration_mg_per_ml),
    injectionSite: (r.injection_site as string | null) ?? null,
    needsReview: !!r.needs_review,
    reviewReason: (r.review_reason as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
  };
}

export const SCHEDULE_COLUMNS =
  "id, medication_name, concentration_mg_per_ml, planned_dose_mg, planned_volume_ml, interval_days, weekdays, time_of_day, start_date, end_date, is_active, reminder_enabled, reminder_minutes_before, notes";
export const ENTRY_COLUMNS =
  "id, schedule_id, medication_name, status, scheduled_at, actual_at, rescheduled_to, dose_mg, volume_ml, concentration_mg_per_ml, injection_site, needs_review, review_reason, notes";

/** Your schedules and diary records (§21). */
export function useDiaryData(timezone: string) {
  const [data, setData] = useState<{
    today: string;
    schedules: MedicationSchedule[];
    entries: MedicationEntry[];
  } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    const today = todayIn(timezone);
    (async () => {
      const [schedules, entries] = await Promise.all([
        supabase.from("medication_schedules").select(SCHEDULE_COLUMNS).is("deleted_at", null).order("created_at"),
        supabase
          .from("medication_entries")
          .select(ENTRY_COLUMNS)
          .is("deleted_at", null)
          .order("scheduled_at", { ascending: false, nullsFirst: false })
          .limit(2000),
      ]);
      if (cancelled) return;
      if (schedules.error || entries.error) toast.error("Couldn't load the diary. Check your connection and refresh.");
      setData({
        today,
        schedules: ((schedules.data ?? []) as Record<string, unknown>[]).map(toSchedule),
        entries: ((entries.data ?? []) as Record<string, unknown>[]).map(toEntry),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [timezone, version]);

  return { data, reload };
}
