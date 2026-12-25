"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { FitnessGoal } from "@/lib/domain/energy";
import type { GoalStatus, GoalType } from "@/lib/domain/goals";
import { NUTRITION_TARGET_COLUMNS, type NutritionTargetRow } from "@/lib/nutrition/targets";

export interface GoalsData {
  profile: { date_of_birth: string | null; sex_for_calculation: "male" | "female" | null; height_cm: number | null };
  latestWeightKg: number | null;
  latestBodyFatPercent: number | null;
  targets: NutritionTargetRow[];
  goals: GoalRow[];
  progress: ProgressData;
}

export interface GoalRow {
  id: string;
  goal_type: GoalType;
  fitness_goal: FitnessGoal | null;
  title: string;
  target_value: number | null;
  unit: string | null;
  start_date: string;
  target_date: string | null;
  status: GoalStatus;
  supersedes_id: string | null;
  completed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** What goal progress is measured against. null means no data, never zero. */
export interface ProgressData {
  weights: { date: string; value: number }[];
  bodyFats: { date: string; value: number }[];
  stepsToday: number | null;
  cardioMinutesThisWeek: number | null;
  cardioMinutesToday: number | null;
  workoutsThisWeek: number | null;
}

async function readings(type: "body_weight" | "body_fat_percent") {
  const { data } = await getSupabaseBrowserClient()
    .from("body_measurements")
    .select("measured_on, value")
    .eq("measurement_type", type)
    .is("deleted_at", null)
    .order("measured_on", { ascending: true })
    .limit(2000);
  return (data ?? []).map((r) => ({ date: r.measured_on as string, value: Number(r.value) }));
}

export const GOAL_COLUMNS =
  "id, goal_type, fitness_goal, title, target_value, unit, start_date, target_date, status, supersedes_id, completed_at, notes, created_at, updated_at";

async function latestMeasurement(type: "body_weight" | "body_fat_percent"): Promise<number | null> {
  const { data } = await getSupabaseBrowserClient()
    .from("body_measurements")
    .select("value")
    .eq("measurement_type", type)
    .is("deleted_at", null)
    .order("measured_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? Number(data.value) : null;
}

/** Loads what the calculator and target history need. */
export function useGoalsData(period: { today: string; weekStart: string; weekEnd: string } | null) {
  const today = period?.today;
  const weekStart = period?.weekStart;
  const weekEnd = period?.weekEnd;
  const [data, setData] = useState<GoalsData | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    // Wait until preferences say which day and week it is.
    if (!today || !weekStart || !weekEnd) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase.from("profiles").select("date_of_birth, sex_for_calculation, height_cm").maybeSingle(),
      latestMeasurement("body_weight"),
      latestMeasurement("body_fat_percent"),
      supabase
        .from("nutrition_targets")
        .select(NUTRITION_TARGET_COLUMNS)
        .is("deleted_at", null)
        .order("effective_from", { ascending: false }),
      supabase.from("goals").select(GOAL_COLUMNS).is("deleted_at", null).order("created_at", { ascending: false }),
      readings("body_weight"),
      readings("body_fat_percent"),
      supabase
        .from("daily_steps")
        .select("steps")
        .eq("step_date", today)
        .eq("is_preferred", true)
        .is("deleted_at", null),
      supabase
        .from("cardio_sessions")
        .select("duration_seconds, session_date")
        .gte("session_date", weekStart)
        .lte("session_date", weekEnd)
        .is("deleted_at", null),
      supabase
        .from("workout_sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "completed")
        .gte("session_date", weekStart)
        .lte("session_date", weekEnd)
        .is("deleted_at", null),
    ]).then(([profile, weight, bodyFat, targets, goals, weights, bodyFats, steps, cardio, workouts]) => {
      if (cancelled) return;
      if (profile.error || targets.error || goals.error)
        toast.error("Couldn't load your goals. Check your connection and refresh.");
      setData({
        profile: {
          date_of_birth: profile.data?.date_of_birth ?? null,
          sex_for_calculation: profile.data?.sex_for_calculation ?? null,
          height_cm: profile.data?.height_cm != null ? Number(profile.data.height_cm) : null,
        },
        latestWeightKg: weight,
        latestBodyFatPercent: bodyFat,
        targets: ((targets.data ?? []) as NutritionTargetRow[]).map((t) => ({
          ...t,
          protein_g: Number(t.protein_g),
          carbs_g: Number(t.carbs_g),
          fat_g: Number(t.fat_g),
        })),
        goals: ((goals.data ?? []) as GoalRow[]).map((g) => ({
          ...g,
          target_value: g.target_value == null ? null : Number(g.target_value),
        })),
        progress: {
          weights,
          bodyFats,
          // Missing data stays null: no steps logged is not "0 steps".
          stepsToday: steps.data?.length ? Math.max(...steps.data.map((r) => r.steps as number)) : null,
          cardioMinutesThisWeek: cardio.data?.length
            ? Math.round(cardio.data.reduce((sum, r) => sum + (r.duration_seconds as number), 0) / 60)
            : null,
          cardioMinutesToday: cardio.data?.some((r) => r.session_date === today)
            ? Math.round(
                cardio.data
                  .filter((r) => r.session_date === today)
                  .reduce((sum, r) => sum + (r.duration_seconds as number), 0) / 60,
              )
            : null,
          workoutsThisWeek: workouts.error ? null : (workouts.count ?? 0) || null,
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, [version, today, weekStart, weekEnd]);

  return { data, reload };
}
