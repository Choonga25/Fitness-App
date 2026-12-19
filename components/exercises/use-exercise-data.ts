"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { EXERCISE_COLUMNS, toExerciseRow, type ExerciseRow, type MuscleGroup } from "@/lib/domain/exercises";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface ExerciseData {
  muscles: MuscleGroup[];
  /** Built-in and own exercises, including built-ins the owner has replaced. */
  exercises: ExerciseRow[];
}

/** Loads the muscle groups and every exercise the owner can see. */
export function useExerciseData() {
  const [data, setData] = useState<ExerciseData | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from("muscle_groups")
        .select("id, slug, name, body_region, diagram_region_ids, sort_order")
        .order("sort_order"),
      supabase.from("exercises").select(EXERCISE_COLUMNS).is("deleted_at", null).order("name").limit(2000),
    ]).then(([muscles, exercises]) => {
      if (cancelled) return;
      if (muscles.error || exercises.error)
        toast.error("Couldn't load the exercise library. Check your connection and refresh.");
      setData({
        muscles: (muscles.data ?? []) as MuscleGroup[],
        exercises: (exercises.data ?? []).map((r) => toExerciseRow(r as Record<string, unknown>)),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  return { data, reload };
}
