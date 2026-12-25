"use server";

import { z } from "zod";
import { isIsoDate } from "@/lib/domain/dates";
import { preferencesSchema, type PreferencesInput } from "@/lib/planner/data";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type PlannerResult = { ok: true; id?: string } | { ok: false; error: string };

const expired = { ok: false as const, error: "Your session has expired. Sign in again." };

async function session() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

/** Saves the meal planner settings (§9). */
export async function savePlannerSettings(input: PreferencesInput): Promise<PlannerResult> {
  const parsed = preferencesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the planner settings." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { error } = await supabase.from("meal_plan_preferences").upsert(
    {
      user_id: userId,
      meals_per_day: v.mealsPerDay,
      allergens: v.allergens,
      disliked_ingredients: v.disliked,
      preferred_ingredients: v.preferred,
      preferred_proteins: v.preferredProteins,
      available_ingredients: v.available,
      max_difficulty: v.maxDifficulty,
      max_cook_minutes: v.maxMinutes,
      accuracy_priority: v.priority,
      kcal_tolerance_pct: v.tolerances.kcalPct,
      protein_over_pct: v.tolerances.proteinOverPct,
      macro_tolerance_pct: v.tolerances.macroPct,
      budget_mode: v.budgetMode,
      weekly_budget_aud: v.weeklyBudgetAud,
      servings: v.servings,
    },
    { onConflict: "user_id" },
  );
  if (error) return { ok: false, error: "Couldn't save your settings. Try again." };
  return { ok: true };
}

/** Adds or removes a recipe from the planner's never-suggest list (§9). */
export async function setRecipeExcluded(recipeId: string, excluded: boolean): Promise<PlannerResult> {
  if (!z.uuid().safeParse(recipeId).success) return { ok: false, error: "That recipe wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data } = await supabase
    .from("meal_plan_preferences")
    .select("excluded_recipe_ids")
    .eq("user_id", userId)
    .maybeSingle();
  const current = new Set((data?.excluded_recipe_ids as string[] | undefined) ?? []);
  if (excluded) current.add(recipeId);
  else current.delete(recipeId);
  const { error } = await supabase
    .from("meal_plan_preferences")
    .upsert({ user_id: userId, excluded_recipe_ids: [...current] }, { onConflict: "user_id" });
  if (error) return { ok: false, error: "Couldn't update the recipe. Try again." };
  return { ok: true };
}

const mealSchema = z.object({
  slot: z.number().int().min(1).max(8),
  slotLabel: z.string().max(40),
  recipeId: z.uuid(),
  title: z.string().min(1).max(200),
  servings: z.number().min(0.25).max(10),
  locked: z.boolean(),
  kcal: z.number().min(0),
  protein: z.number().min(0),
  carbs: z.number().min(0),
  fat: z.number().min(0),
  fibre: z.number().min(0).nullable(),
  costAud: z.number().min(0).nullable(),
});

const dayPlanSchema = z.object({
  date: z.string().refine(isIsoDate),
  meals: z.array(mealSchema).min(1).max(8),
  settings: z.record(z.string(), z.unknown()),
  summary: z.record(z.string(), z.unknown()),
});
export type DayPlanInput = z.infer<typeof dayPlanSchema>;

/**
 * Saves a single-day plan, replacing any earlier single-day plan for that
 * date. Each entry keeps a copy of its nutrition, so later recipe edits don't
 * rewrite the plan (§9).
 */
export async function saveDayPlan(input: DayPlanInput): Promise<PlannerResult> {
  const parsed = dayPlanSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the plan and try again." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;

  const { data: existing } = await supabase
    .from("meal_plans")
    .select("id")
    .eq("start_date", v.date)
    .eq("end_date", v.date)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();

  let planId = existing?.id as string | undefined;
  if (planId) {
    const upd = await supabase
      .from("meal_plans")
      .update({ settings: v.settings, solver_summary: v.summary })
      .eq("id", planId);
    const del = await supabase.from("meal_plan_entries").delete().eq("meal_plan_id", planId);
    if (upd.error || del.error) return { ok: false, error: "Couldn't save the plan. Try again." };
  } else {
    const { data, error } = await supabase
      .from("meal_plans")
      .insert({
        name: `Day plan ${v.date}`,
        start_date: v.date,
        end_date: v.date,
        mode: "variety",
        settings: v.settings,
        solver_summary: v.summary,
        status: "active",
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: "Couldn't save the plan. Try again." };
    planId = data.id as string;
  }

  const { error } = await supabase.from("meal_plan_entries").insert(
    v.meals.map((m) => ({
      meal_plan_id: planId,
      plan_date: v.date,
      slot: m.slot,
      slot_label: m.slotLabel,
      recipe_id: m.recipeId,
      recipe_title: m.title,
      servings: m.servings,
      is_locked: m.locked,
      energy_kcal: m.kcal,
      protein_g: m.protein,
      carbs_g: m.carbs,
      fat_g: m.fat,
      fibre_g: m.fibre,
      estimated_cost_aud: m.costAud,
    })),
  );
  if (error) return { ok: false, error: "Couldn't save the plan. Try again." };
  return { ok: true, id: planId };
}
