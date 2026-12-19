"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { addDays, type IsoDate } from "@/lib/domain/dates";
import type { Reading } from "@/lib/domain/dashboard";
import { DIARY_COLUMNS, toDiaryEntry, type DiaryEntry } from "@/lib/nutrition/diary";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { GOAL_COLUMNS, type GoalRow } from "@/components/goals/use-goals-data";

export interface DashboardData {
  entries: DiaryEntry[];
  target: { calories_kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null;
  /** Active and paused goals. */
  goals: GoalRow[];
  /** null means nothing was recorded, never zero (§23). */
  stepsToday: number | null;
  cardioMinutesToday: number | null;
  cardioMinutesThisWeek: number | null;
  workoutsThisWeek: number | null;
  /** Body weight readings from the last 30 days, in kg. */
  weights: Reading[];
}

export interface DashboardPeriod {
  today: IsoDate;
  weekStart: IsoDate;
  weekEnd: IsoDate;
}

const minutes = (rows: { duration_seconds: unknown; session_date: unknown }[], from: IsoDate, to: IsoDate) => {
  const inRange = rows.filter((r) => (r.session_date as string) >= from && (r.session_date as string) <= to);
  return inRange.length ? Math.round(inRange.reduce((s, r) => s + Number(r.duration_seconds), 0) / 60) : null;
};

/** Loads what the dashboard cards show for today and this week. */
export function useDashboardData(period: DashboardPeriod | null) {
  const today = period?.today;
  const weekStart = period?.weekStart;
  const weekEnd = period?.weekEnd;
  const [data, setData] = useState<DashboardData | null>(null);

  useEffect(() => {
    if (!today || !weekStart || !weekEnd) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    const from = weekStart < today ? weekStart : today;
    Promise.all([
      supabase
        .from("food_diary_entries")
        .select(DIARY_COLUMNS)
        .eq("entry_date", today)
        .is("deleted_at", null)
        .order("logged_at"),
      supabase
        .from("nutrition_targets")
        .select("calories_kcal, protein_g, carbs_g, fat_g")
        .lte("effective_from", today)
        .is("deleted_at", null)
        .order("effective_from", { ascending: false })
        .limit(1),
      supabase
        .from("goals")
        .select(GOAL_COLUMNS)
        .in("status", ["active", "paused"])
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("daily_steps")
        .select("steps")
        .eq("step_date", today)
        .eq("is_preferred", true)
        .is("deleted_at", null),
      supabase
        .from("cardio_sessions")
        .select("duration_seconds, session_date")
        .gte("session_date", from)
        .lte("session_date", weekEnd > today ? weekEnd : today)
        .is("deleted_at", null),
      supabase
        .from("workout_sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "completed")
        .gte("session_date", weekStart)
        .lte("session_date", weekEnd)
        .is("deleted_at", null),
      supabase
        .from("body_measurements")
        .select("measured_on, value")
        .eq("measurement_type", "body_weight")
        .gte("measured_on", addDays(today, -29))
        .lte("measured_on", today)
        .is("deleted_at", null)
        .order("measured_on"),
    ]).then(([entries, target, goals, steps, cardio, workouts, weights]) => {
      if (cancelled) return;
      if (entries.error || target.error || goals.error) {
        toast.error("Couldn't load everything on your dashboard. Check your connection and refresh.");
      }
      const t = target.data?.[0];
      const cardioRows = cardio.data ?? [];
      setData({
        entries: (entries.data ?? []).map((r) => toDiaryEntry(r as Record<string, unknown>)),
        target: t
          ? {
              calories_kcal: Number(t.calories_kcal),
              protein_g: Number(t.protein_g),
              carbs_g: Number(t.carbs_g),
              fat_g: Number(t.fat_g),
            }
          : null,
        goals: ((goals.data ?? []) as GoalRow[]).map((g) => ({
          ...g,
          target_value: g.target_value == null ? null : Number(g.target_value),
        })),
        stepsToday: steps.data?.length ? Math.max(...steps.data.map((r) => r.steps as number)) : null,
        cardioMinutesToday: minutes(cardioRows, today, today),
        cardioMinutesThisWeek: minutes(cardioRows, weekStart, weekEnd),
        workoutsThisWeek: workouts.error ? null : (workouts.count ?? 0),
        weights: (weights.data ?? []).map((r) => ({ date: r.measured_on as string, value: Number(r.value) })),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [today, weekStart, weekEnd]);

  return data;
}
