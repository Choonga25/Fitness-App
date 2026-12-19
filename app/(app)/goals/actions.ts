"use server";

import { calculate, overriddenFields, safetyFlags, suggestionFor, type Sex } from "@/lib/domain/energy";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/domain/dates";
import { canChangeStatus, defaultGoalTitle, goalInputSchema, goalTypeInfo, type GoalStatus } from "@/lib/domain/goals";
import { saveTargetsSchema } from "@/lib/nutrition/targets";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type SaveTargetsResult = { ok: true; id: string } | { ok: false; error: string };

/**
 * Saves dated calorie and macro targets (§8, §25). Earlier dates are never
 * changed, so the history is kept. Saving again for the same start date
 * replaces that day's targets. Everything is recalculated here rather than
 * trusted from the browser.
 */
export async function saveNutritionTargets(raw: unknown): Promise<SaveTargetsResult> {
  const parsed = saveTargetsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the values entered." };
  const { effectiveFrom, targets, calculator, notes } = parsed.data;

  const supabase = await getSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { ok: false, error: "Your session has expired. Sign in again." };

  const result = calculator ? calculate(calculator) : null;
  let sex: Sex | null = calculator?.sex ?? null;
  if (!sex) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("sex_for_calculation")
      .eq("user_id", userId)
      .maybeSingle();
    sex = (profile?.sex_for_calculation as Sex | null) ?? null;
  }

  const flags = safetyFlags(targets, {
    sex,
    bmr: result?.bmr,
    tdee: result?.tdee,
    weightKg: calculator?.weightKg,
  });

  const row = {
    user_id: userId,
    effective_from: effectiveFrom,
    calories_kcal: targets.caloriesKcal,
    protein_g: targets.proteinG,
    carbs_g: targets.carbsG,
    fat_g: targets.fatG,
    method: result?.method ?? "manual",
    calculation_inputs: calculator && result ? { ...calculator, bmr: result.bmr, tdee: result.tdee } : null,
    manual_overrides: overriddenFields(
      calculator && result ? suggestionFor(calculator, result, targets.caloriesKcal) : null,
      targets,
    ),
    safety_flags: flags,
    notes: notes || null,
  };

  const { data: existing, error: findError } = await supabase
    .from("nutrition_targets")
    .select("id")
    .eq("effective_from", effectiveFrom)
    .is("deleted_at", null)
    .maybeSingle();
  if (findError) return { ok: false, error: "Couldn't save your targets. Try again." };

  const write = existing
    ? supabase.from("nutrition_targets").update(row).eq("id", existing.id).select("id").single()
    : supabase.from("nutrition_targets").insert(row).select("id").single();
  const { data: saved, error } = await write;
  if (error || !saved) return { ok: false, error: "Couldn't save your targets. Try again." };

  if (calculator) {
    // Keep the calculation details on the profile for next time.
    await supabase
      .from("profiles")
      .update({ sex_for_calculation: calculator.sex, height_cm: calculator.heightCm })
      .eq("user_id", userId);
  }

  return { ok: true, id: saved.id };
}

/** Removes a target that hasn't started yet. Past targets stay as history. */
export async function deleteFutureTarget(id: string): Promise<SaveTargetsResult> {
  const supabase = await getSupabaseServerClient();
  const { data: prefs } = await supabase.from("user_preferences").select("timezone").maybeSingle();
  const today = todayIn(prefs?.timezone ?? DEFAULT_TIMEZONE);
  const { data, error } = await supabase
    .from("nutrition_targets")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .gt("effective_from", today)
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Only targets that haven't started yet can be removed." };
  return { ok: true, id: data.id };
}

export type GoalActionResult = { ok: true; id: string } | { ok: false; error: string };

/**
 * Starts a goal (§25). For every type except milestones this replaces the
 * open goal of the same type, which is kept as history.
 */
export async function startGoal(raw: unknown): Promise<GoalActionResult> {
  const parsed = goalInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the values entered." };
  const g = parsed.data;
  const info = goalTypeInfo[g.goalType];
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("start_goal", {
    p_goal_type: g.goalType,
    p_title: g.title || defaultGoalTitle(g),
    p_start_date: g.startDate,
    p_fitness_goal: g.goalType === "fitness_goal" ? g.fitnessGoal : null,
    p_target_value: info.progress === "none" && g.goalType !== "milestone" ? null : g.targetValue,
    p_unit: g.goalType === "milestone" ? g.targetUnit || null : info.unit,
    p_target_date: g.targetDate,
    p_notes: g.notes || null,
  });
  if (error || !data) return { ok: false, error: "Couldn't save the goal. Try again." };
  return { ok: true, id: data as string };
}

/** Pauses, resumes, completes or cancels a goal. Changed and finished goals stay as history. */
export async function changeGoalStatus(id: string, to: GoalStatus): Promise<GoalActionResult> {
  const supabase = await getSupabaseServerClient();
  const { data: goal } = await supabase
    .from("goals")
    .select("status")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!goal) return { ok: false, error: "That goal no longer exists." };
  if (!canChangeStatus(goal.status as GoalStatus, to)) return { ok: false, error: "That goal can't be changed now." };
  const { error } = await supabase
    .from("goals")
    .update({ status: to, completed_at: to === "completed" ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("status", goal.status);
  if (error) return { ok: false, error: "Couldn't update the goal. Try again." };
  return { ok: true, id };
}
