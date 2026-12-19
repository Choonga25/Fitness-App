"use server";

import { exerciseInputSchema } from "@/lib/domain/exercises";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type ExerciseResult = { ok: true; id: string } | { ok: false; error: string };

/**
 * Saves a custom exercise, changes to the owner's own exercise, or the
 * owner's version of a built-in one (§13). Built-in rows are never changed.
 */
export async function saveExercise(
  raw: unknown,
  target: { id?: string | null; basedOnId?: string | null } = {},
): Promise<ExerciseResult> {
  const parsed = exerciseInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details entered." };
  const v = parsed.data;
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("save_exercise", {
    p_name: v.name,
    p_equipment: v.equipment,
    p_tracking_type: v.tracking_type,
    p_is_unilateral: v.is_unilateral,
    p_instructions: v.instructions,
    p_primary: v.primary,
    p_secondary: v.secondary,
    p_id: target.id ?? null,
    p_based_on_id: target.id ? null : (target.basedOnId ?? null),
  });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "You already have an exercise with that name." };
    if (error.code === "42501") return { ok: false, error: "Your session has expired, or that exercise isn't yours." };
    return { ok: false, error: "Couldn't save the exercise. Try again." };
  }
  return { ok: true, id: data as string };
}

/**
 * Removes the owner's exercise from the library. For a version of a built-in
 * exercise, the built-in one shows again. Logged workouts keep their own copy
 * of the exercise, so history is unchanged.
 */
export async function removeExercise(id: string): Promise<ExerciseResult> {
  const supabase = await getSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { ok: false, error: "Your session has expired. Sign in again." };
  const { data, error } = await supabase
    .from("exercises")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't remove the exercise. Try again." };
  return { ok: true, id };
}
