"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { usePrices } from "@/components/prices/use-prices";
import { recipeCost, type PriceOption } from "@/lib/domain/costs";
import { todayIn } from "@/lib/domain/dates";
import { activeTargetOn } from "@/lib/domain/energy";
import type { PlanMode, PlannerRecipe, Targets } from "@/lib/domain/planner";
import type { IngredientOverride } from "@/lib/domain/recipes";
import { PREFERENCE_COLUMNS, toPreferences, type PlannerPreferences } from "@/lib/planner/data";
import { RECIPE_COLUMNS, RECIPE_LINE_COLUMNS, toRecipe, toRecipeLine, type RecipeLineRow } from "@/lib/recipes/data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface PlanSummary {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  mode: PlanMode;
  is_favourite: boolean;
  settings: { repeatSlots?: number[] } & Record<string, unknown>;
}

export interface SavedEntry {
  id: string;
  plan_date: string;
  slot: number;
  scheduled_time: string | null;
  recipe_id: string | null;
  recipe_title: string;
  servings: number;
  is_locked: boolean;
  ingredient_overrides: IngredientOverride[];
  energy_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number | null;
  estimated_cost_aud: number | null;
}

export interface PlannerData {
  today: string;
  preferences: PlannerPreferences;
  targets: { effective_from: string; kcal: number; protein: number; carbs: number; fat: number }[];
  recipes: PlannerRecipe[];
  lines: Map<string, RecipeLineRow[]>;
  recipeServings: Map<string, number>;
  plans: PlanSummary[];
  mealCategories: { id: string; name: string }[];
  priceFor: (foodId: string) => PriceOption | null;
}

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** The calorie and macro targets in force on a date (from Goals). */
export function targetsOn(data: Pick<PlannerData, "targets">, date: string): Targets | null {
  const t = activeTargetOn(data.targets, date);
  return t ? { kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat } : null;
}

/** Planner settings, targets, recipes with costs, saved plans and diary meals (§9, §11). */
export function usePlannerData(timezone: string) {
  const { data: prices, priceFor } = usePrices();
  const [base, setBase] = useState<
    (Omit<PlannerData, "recipes" | "priceFor"> & { raw: ReturnType<typeof toRecipe>[] }) | null
  >(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    // Today is worked out here, not while rendering, so the page can be prerendered.
    const today = todayIn(timezone);
    (async () => {
      const [prefs, targets, recipes, lines, plans, meals] = await Promise.all([
        supabase.from("meal_plan_preferences").select(PREFERENCE_COLUMNS).maybeSingle(),
        supabase
          .from("nutrition_targets")
          .select("effective_from, calories_kcal, protein_g, carbs_g, fat_g")
          .is("deleted_at", null)
          .order("effective_from"),
        supabase.from("recipes").select(RECIPE_COLUMNS).is("deleted_at", null).limit(2000),
        supabase.from("recipe_ingredients").select(`recipe_id, ${RECIPE_LINE_COLUMNS}`).limit(20000),
        supabase
          .from("meal_plans")
          .select("id, name, start_date, end_date, mode, is_favourite, settings")
          .is("deleted_at", null)
          .order("start_date", { ascending: false })
          .limit(200),
        supabase.from("meal_categories").select("id, name").is("deleted_at", null).order("sort_order"),
      ]);
      if (cancelled) return;
      if (recipes.error || prefs.error) toast.error("Couldn't load the planner. Check your connection and refresh.");
      const byRecipe = new Map<string, RecipeLineRow[]>();
      for (const raw of (lines.data ?? []) as Record<string, unknown>[]) {
        const id = raw.recipe_id as string;
        byRecipe.set(id, [...(byRecipe.get(id) ?? []), toRecipeLine(raw)]);
      }
      for (const l of byRecipe.values()) l.sort((a, b) => a.sort_order - b.sort_order);
      const raw = ((recipes.data ?? []) as Record<string, unknown>[]).map(toRecipe);
      setBase({
        today,
        preferences: toPreferences(prefs.data as Record<string, unknown> | null),
        targets: ((targets.data ?? []) as Record<string, unknown>[]).map((t) => ({
          effective_from: t.effective_from as string,
          kcal: Number(t.calories_kcal),
          protein: Number(t.protein_g),
          carbs: Number(t.carbs_g),
          fat: Number(t.fat_g),
        })),
        raw,
        lines: byRecipe,
        recipeServings: new Map(raw.map((r) => [r.id, r.servings])),
        plans: (plans.data ?? []) as PlanSummary[],
        mealCategories: (meals.data ?? []) as { id: string; name: string }[],
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [timezone, version]);

  const data: PlannerData | null =
    base && prices
      ? {
          ...base,
          priceFor,
          recipes: base.raw.map((r) => {
            const lines = base.lines.get(r.id) ?? [];
            const cost = recipeCost(
              lines.map((l) => ({ food: l.food, quantity: l.quantity, unit: l.unit, optional: l.is_optional })),
              r.servings,
              priceFor,
            );
            return {
              id: r.id,
              title: r.title,
              categories: r.categories,
              difficulty: r.difficulty,
              totalMinutes:
                r.prep_minutes === null && r.cook_minutes === null
                  ? null
                  : (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0),
              allergens: r.allergens,
              ingredientNames: lines.map((l) => l.food.name),
              kcal: Number(r.energy_kcal_per_serving ?? 0),
              protein: Number(r.protein_g_per_serving ?? 0),
              carbs: Number(r.carbs_g_per_serving ?? 0),
              fat: Number(r.fat_g_per_serving ?? 0),
              fibre: r.fibre_g_per_serving === null ? null : Number(r.fibre_g_per_serving),
              costPerServing: cost.missing.length || !lines.length ? null : cost.perServingAud,
            };
          }),
        }
      : null;

  return { data, reload };
}

/** A saved plan's meals and which of them are already in the diary. */
export async function loadPlanEntries(planId: string) {
  const supabase = getSupabaseBrowserClient();
  const { data } = await supabase
    .from("meal_plan_entries")
    .select(
      "id, plan_date, slot, scheduled_time, recipe_id, recipe_title, servings, is_locked, ingredient_overrides, energy_kcal, protein_g, carbs_g, fat_g, fibre_g, estimated_cost_aud",
    )
    .eq("meal_plan_id", planId)
    .is("deleted_at", null)
    .order("plan_date")
    .order("slot");
  const entries: SavedEntry[] = ((data ?? []) as Record<string, unknown>[]).map((e) => ({
    id: e.id as string,
    plan_date: e.plan_date as string,
    slot: Number(e.slot),
    scheduled_time: e.scheduled_time ? (e.scheduled_time as string).slice(0, 5) : null,
    recipe_id: (e.recipe_id as string | null) ?? null,
    recipe_title: e.recipe_title as string,
    servings: Number(e.servings),
    is_locked: !!e.is_locked,
    ingredient_overrides: (e.ingredient_overrides as IngredientOverride[]) ?? [],
    energy_kcal: n(e.energy_kcal) ?? 0,
    protein_g: n(e.protein_g) ?? 0,
    carbs_g: n(e.carbs_g) ?? 0,
    fat_g: n(e.fat_g) ?? 0,
    fibre_g: n(e.fibre_g),
    estimated_cost_aud: n(e.estimated_cost_aud),
  }));
  const ids = entries.map((e) => e.id);
  const logged = new Set<string>();
  if (ids.length) {
    const { data: diary } = await supabase
      .from("food_diary_entries")
      .select("meal_plan_entry_id")
      .in("meal_plan_entry_id", ids)
      .is("deleted_at", null);
    for (const d of (diary ?? []) as { meal_plan_entry_id: string }[]) logged.add(d.meal_plan_entry_id);
  }
  return { entries, logged };
}
