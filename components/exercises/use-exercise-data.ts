"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { ExerciseRow, MuscleGroup } from "@/lib/domain/exercises";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface ExerciseData {
  muscles: MuscleGroup[];
  /** Built-in and own exercises, including built-ins the owner has replaced. */
  exercises: ExerciseRow[];
}

export const EXERCISE_COLUMNS =
  "id, user_id, based_on_id, name, aliases, equipment, tracking_type, is_unilateral, instructions, is_archived, exercise_muscles(muscle_group_id, role)";

export function toExerciseRow(raw: Record<string, unknown>): ExerciseRow {
  const links = (raw.exercise_muscles ?? []) as { muscle_group_id: string; role: "primary" | "secondary" }[];
  return {
    id: raw.id as string,
    user_id: (raw.user_id as string | null) ?? null,
    based_on_id: (raw.based_on_id as string | null) ?? null,
    name: raw.name as string,
    aliases: (raw.aliases as string[] | null) ?? [],
    equipment: raw.equipment as ExerciseRow["equipment"],
    tracking_type: raw.tracking_type as ExerciseRow["tracking_type"],
    is_unilateral: Boolean(raw.is_unilateral),
    instructions: (raw.instructions as string | null) ?? null,
    is_archived: Boolean(raw.is_archived),
    primary: links.filter((l) => l.role === "primary").map((l) => l.muscle_group_id),
    secondary: links.filter((l) => l.role === "secondary").map((l) => l.muscle_group_id),
  };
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
