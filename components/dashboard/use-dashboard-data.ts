"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { addDays, isoWeekday, type IsoDate } from "@/lib/domain/dates";
import type { Reading } from "@/lib/domain/dashboard";
import { DIARY_COLUMNS, toDiaryEntry, type DiaryEntry } from "@/lib/nutrition/diary";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { GOAL_COLUMNS, type GoalRow } from "@/components/goals/use-goals-data";
import { exerciseCaloriesFrom, type ExerciseCalories } from "@/components/diary/use-diary-data";

export interface DashboardData {
  entries: DiaryEntry[];
  target: { calories_kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null;
  /** Active and paused goals. */
  goals: GoalRow[];
  /** null means nothing was recorded, never zero (§23). */
  stepsToday: number | null;
  cardioMinutesToday: number | null;
  cardioMinutesThisWeek: number | null;
  /** Cardio calories logged today (§16). */
  exercise: ExerciseCalories;
  workoutsThisWeek: number | null;
  /** Today's planned workout and whether it's started or done (§6, §12). */
  todayWorkout: TodayWorkout;
  /** Body weight readings from the last 30 days, in kg. */
  weights: Reading[];
}

export interface TodayWorkout {
  /** "none" when there's no active programme. */
  plan: "workout" | "rest" | "none";
  name: string | null;
  status: "not_started" | "in_progress" | "completed";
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

type Raw = Record<string, unknown>;
const templateName = (t: unknown) => {
  const row = (Array.isArray(t) ? t[0] : t) as Raw | null | undefined;
  return row && !row.deleted_at ? (row.name as string) : null;
};

/** What today holds: a day changed for this week wins over the programme's weekly pattern. */
function todayWorkout(today: IsoDate, programme: Raw | null, scheduled: Raw | null, sessions: Raw[]): TodayWorkout {
  let plan: TodayWorkout["plan"] = "none";
  let name: string | null = null;
  if (scheduled) {
    name = templateName(scheduled.workout_templates);
    plan = scheduled.is_rest_day || !name ? "rest" : "workout";
  } else if (programme) {
    const day = ((programme.programme_schedule ?? []) as Raw[]).find((d) => d.weekday === isoWeekday(today));
    name = day ? templateName(day.workout_templates) : null;
    plan = !day || day.is_rest_day || !name ? "rest" : "workout";
  }
  const done = sessions.find((x) => x.status === "completed");
  const going = sessions.find((x) => x.status === "in_progress");
  if (going) return { plan, name: name ?? (going.name as string), status: "in_progress" };
  if (done || scheduled?.status === "completed")
    return { plan, name: name ?? ((done?.name as string) || null), status: "completed" };
  return { plan, name, status: "not_started" };
}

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
        .select("duration_seconds, session_date, calories_kcal, calories_source")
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
      supabase
        .from("training_programmes")
        .select("id, programme_schedule(weekday, is_rest_day, workout_templates(name, deleted_at))")
        .eq("is_active", true)
        .is("deleted_at", null)
        .limit(1),
      supabase
        .from("scheduled_workouts")
        .select("is_rest_day, status, workout_templates(name, deleted_at)")
        .eq("scheduled_date", today)
        .is("deleted_at", null)
        .limit(1),
      supabase
        .from("workout_sessions")
        .select("name, status")
        .eq("session_date", today)
        .in("status", ["in_progress", "completed"])
        .is("deleted_at", null)
        .order("started_at", { ascending: false }),
    ]).then(([entries, target, goals, steps, cardio, workouts, weights, programme, scheduled, sessions]) => {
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
        exercise: exerciseCaloriesFrom(cardioRows.filter((r) => r.session_date === today)),
        cardioMinutesThisWeek: minutes(cardioRows, weekStart, weekEnd),
        workoutsThisWeek: workouts.error ? null : (workouts.count ?? 0),
        weights: (weights.data ?? []).map((r) => ({ date: r.measured_on as string, value: Number(r.value) })),
        todayWorkout: todayWorkout(
          today,
          (programme.data?.[0] as Raw | undefined) ?? null,
          (scheduled.data?.[0] as Raw | undefined) ?? null,
          (sessions.data ?? []) as Raw[],
        ),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [today, weekStart, weekEnd]);

  return data;
}
