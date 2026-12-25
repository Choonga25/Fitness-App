"use server";

import { z } from "zod";
import { isIsoDate } from "@/lib/domain/dates";
import { recipeNutrition } from "@/lib/domain/recipes";
import type { DataQuality } from "@/lib/food/types";
import { preferencesSchema, type PreferencesInput } from "@/lib/planner/data";
import { RECIPE_LINE_COLUMNS, toRecipeLine, worstQuality } from "@/lib/recipes/data";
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

const foodSnapshot = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  density_g_per_ml: z.number().positive().nullable(),
  each_g: z.number().positive().nullable(),
  each_label: z.string().max(40).nullable(),
  allergens: z.array(z.string().max(40)).max(20),
  contains_meat: z.boolean(),
  energy_kcal: z.number().min(0).nullable(),
  protein_g: z.number().min(0).nullable(),
  carbs_g: z.number().min(0).nullable(),
  fat_g: z.number().min(0).nullable(),
  fibre_g: z.number().min(0).nullable(),
  sugar_g: z.number().min(0).nullable(),
  sodium_mg: z.number().min(0).nullable(),
});

const entrySchema = z.object({
  id: z.uuid(),
  date: z.string().refine(isIsoDate),
  slot: z.number().int().min(1).max(8),
  slotLabel: z.string().max(40),
  scheduledTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
  recipeId: z.uuid(),
  title: z.string().min(1).max(200),
  servings: z.number().min(0.25).max(10),
  locked: z.boolean(),
  overrides: z
    .array(
      z.object({
        lineId: z.uuid(),
        quantity: z.number().positive().max(100000),
        unit: z.enum(["g", "ml", "each"]),
        food: foodSnapshot,
      }),
    )
    .max(40),
  kcal: z.number().min(0),
  protein: z.number().min(0),
  carbs: z.number().min(0),
  fat: z.number().min(0),
  fibre: z.number().min(0).nullable(),
  costAud: z.number().min(0).nullable(),
});

const planSchema = z
  .object({
    planId: z.uuid().nullable(),
    name: z.string().trim().min(1).max(120),
    startDate: z.string().refine(isIsoDate),
    endDate: z.string().refine(isIsoDate),
    mode: z.enum(["variety", "meal_prep", "mixed"]),
    settings: z.record(z.string(), z.unknown()),
    summary: z.record(z.string(), z.unknown()),
    entries: z
      .array(entrySchema)
      .min(1)
      .max(8 * 63),
  })
  .refine((v) => v.endDate >= v.startDate, "The end date is before the start date.");
export type PlanInput = z.infer<typeof planSchema>;
export type PlanEntryInput = z.infer<typeof entrySchema>;

/**
 * Saves a meal plan (§9). Entries keep their ids between saves, so meals
 * already logged to the diary stay linked, and each keeps a copy of its
 * nutrition so later recipe edits don't rewrite the plan.
 */
export async function savePlan(input: PlanInput): Promise<PlannerResult> {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the plan and try again." };
  const v = parsed.data;
  if (v.entries.some((e) => e.date < v.startDate || e.date > v.endDate))
    return { ok: false, error: "Check the plan and try again." };
  const { supabase, userId } = await session();
  if (!userId) return expired;

  let planId = v.planId;
  const fields = {
    name: v.name,
    start_date: v.startDate,
    end_date: v.endDate,
    mode: v.mode,
    settings: v.settings,
    solver_summary: v.summary,
  };
  if (planId) {
    const { data, error } = await supabase.from("meal_plans").update(fields).eq("id", planId).select("id");
    if (error || !data?.length) return { ok: false, error: "Couldn't save the plan. Try again." };
  } else {
    const { data, error } = await supabase
      .from("meal_plans")
      .insert({ ...fields, status: "active" })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: "Couldn't save the plan. Try again." };
    planId = data.id as string;
  }

  const keep = v.entries.map((e) => e.id);
  const del = await supabase
    .from("meal_plan_entries")
    .delete()
    .eq("meal_plan_id", planId)
    .not("id", "in", `(${keep.join(",")})`);
  const { error } = await supabase.from("meal_plan_entries").upsert(
    v.entries.map((e) => ({
      id: e.id,
      meal_plan_id: planId,
      plan_date: e.date,
      slot: e.slot,
      slot_label: e.slotLabel,
      scheduled_time: e.scheduledTime,
      recipe_id: e.recipeId,
      recipe_title: e.title,
      servings: e.servings,
      is_locked: e.locked,
      ingredient_overrides: e.overrides,
      energy_kcal: e.kcal,
      protein_g: e.protein,
      carbs_g: e.carbs,
      fat_g: e.fat,
      fibre_g: e.fibre,
      estimated_cost_aud: e.costAud,
      deleted_at: null,
    })),
    { onConflict: "id" },
  );
  if (error || del.error) return { ok: false, error: "Couldn't save the plan. Try again." };
  return { ok: true, id: planId };
}

/** Marks a plan as a favourite, or not (§9). */
export async function setPlanFavourite(planId: string, favourite: boolean): Promise<PlannerResult> {
  if (!z.uuid().safeParse(planId).success) return { ok: false, error: "That plan wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("meal_plans")
    .update({ is_favourite: favourite })
    .eq("id", planId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't update the plan." };
  return { ok: true };
}

/** Removes a plan. Meals already logged stay in the diary. */
export async function deletePlan(planId: string): Promise<PlannerResult> {
  if (!z.uuid().safeParse(planId).success) return { ok: false, error: "That plan wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("meal_plans")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", planId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't delete the plan." };
  return { ok: true };
}

const dayMs = 86400000;
const shift = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);

/** Copies a plan to start on a new date, keeping its meals, servings and times (§9). */
export async function duplicatePlan(planId: string, startDate: string): Promise<PlannerResult> {
  if (!z.uuid().safeParse(planId).success || !isIsoDate(startDate)) return { ok: false, error: "Choose a start date." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data: plan } = await supabase
    .from("meal_plans")
    .select(
      "id, name, start_date, end_date, mode, settings, solver_summary, meal_plan_entries(plan_date, slot, slot_label, scheduled_time, recipe_id, recipe_title, servings, is_locked, ingredient_overrides, energy_kcal, protein_g, carbs_g, fat_g, fibre_g, estimated_cost_aud, deleted_at)",
    )
    .eq("id", planId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!plan) return { ok: false, error: "That plan wasn't found." };
  const offset = Math.round((Date.parse(startDate) - Date.parse(plan.start_date as string)) / dayMs);
  const { data: copy, error } = await supabase
    .from("meal_plans")
    .insert({
      name: `${plan.name} (copy)`.slice(0, 120),
      start_date: startDate,
      end_date: shift(plan.end_date as string, offset),
      mode: plan.mode,
      settings: plan.settings,
      solver_summary: plan.solver_summary,
      status: "active",
      duplicated_from_id: plan.id,
    })
    .select("id")
    .single();
  if (error || !copy) return { ok: false, error: "Couldn't copy the plan. Try again." };
  const entries = ((plan.meal_plan_entries ?? []) as Record<string, unknown>[]).filter((e) => !e.deleted_at);
  if (entries.length) {
    const { error: e2 } = await supabase.from("meal_plan_entries").insert(
      entries.map((e) => {
        const row: Record<string, unknown> = {
          ...e,
          meal_plan_id: copy.id,
          plan_date: shift(e.plan_date as string, offset),
        };
        delete row.deleted_at;
        return row;
      }),
    );
    if (e2) return { ok: false, error: "Couldn't copy the plan. Try again." };
  }
  return { ok: true, id: copy.id as string };
}

/**
 * Logs a saved planned meal into the food diary on its planned date, with
 * the nutrition the plan shows. The diary entry links back to the plan, so
 * planned and eaten meals stay separate (§7, §9).
 */
export async function logPlannedMeal(entryId: string, mealCategoryId: string): Promise<PlannerResult> {
  if (!z.uuid().safeParse(entryId).success || !z.uuid().safeParse(mealCategoryId).success)
    return { ok: false, error: "Choose a meal." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data: e } = await supabase
    .from("meal_plan_entries")
    .select(
      "id, plan_date, recipe_id, recipe_title, servings, ingredient_overrides, energy_kcal, protein_g, carbs_g, fat_g, fibre_g, deleted_at",
    )
    .eq("id", entryId)
    .maybeSingle();
  if (!e || e.deleted_at) return { ok: false, error: "Save the plan first, then log the meal." };
  // Same rule as logging a recipe: the weakest ingredient source sets the label,
  // and a swapped ingredient makes the whole meal an estimate.
  let quality: DataQuality = "estimate";
  if (e.recipe_id && !((e.ingredient_overrides as unknown[]) ?? []).length) {
    const { data: lines } = await supabase
      .from("recipe_ingredients")
      .select(RECIPE_LINE_COLUMNS)
      .eq("recipe_id", e.recipe_id);
    const rows = ((lines ?? []) as Record<string, unknown>[]).map(toRecipeLine);
    const nut = recipeNutrition(
      rows.map((l) => ({ food: l.food, quantity: l.quantity, unit: l.unit, optional: l.is_optional })),
      1,
    );
    if (rows.length && !nut.incomplete.length)
      quality = worstQuality(rows.filter((l) => !l.is_optional).map((l) => l.food.data_quality));
  }
  const { error } = await supabase.from("food_diary_entries").insert({
    user_id: userId,
    entry_date: e.plan_date,
    meal_category_id: mealCategoryId,
    recipe_id: e.recipe_id,
    meal_plan_entry_id: e.id,
    quantity: e.servings,
    unit: "serving",
    food_name: e.recipe_title,
    data_quality: quality,
    source: "recipe",
    energy_kcal: e.energy_kcal,
    protein_g: e.protein_g,
    carbs_g: e.carbs_g,
    fat_g: e.fat_g,
    fibre_g: e.fibre_g,
  });
  if (error) return { ok: false, error: "Couldn't add it to your diary. Try again." };
  return { ok: true };
}
