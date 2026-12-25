"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { usePrices } from "@/components/prices/use-prices";
import { recipeCost } from "@/lib/domain/costs";
import { todayIn } from "@/lib/domain/dates";
import { activeTargetOn } from "@/lib/domain/energy";
import type { PlannerRecipe, Targets } from "@/lib/domain/planner";
import { PREFERENCE_COLUMNS, toPreferences, type PlannerPreferences } from "@/lib/planner/data";
import { RECIPE_COLUMNS, RECIPE_LINE_COLUMNS, toRecipe, toRecipeLine } from "@/lib/recipes/data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface SavedEntry {
  slot: number;
  slot_label: string | null;
  recipe_id: string | null;
  recipe_title: string;
  servings: number;
  is_locked: boolean;
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fibre_g: number | null;
  estimated_cost_aud: number | null;
}

interface Loaded {
  date: string;
  preferences: PlannerPreferences;
  targets: Targets | null;
  recipes: PlannerRecipe[];
}

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Planner settings, today's targets and every recipe with its cost per serving (§9, §11). */
export function usePlannerData(requested: string | null, timezone: string) {
  const { data: prices, priceFor } = usePrices();
  const [base, setBase] = useState<(Omit<Loaded, "recipes" | "date"> & { raw: RawRecipe[]; date: string }) | null>(
    null,
  );
  const [saved, setSaved] = useState<{ date: string; entries: SavedEntry[] } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    // Today is worked out here, not while rendering, so the page can be prerendered.
    const date = requested ?? todayIn(timezone);
    (async () => {
      const [prefs, targets, recipes, lines] = await Promise.all([
        supabase.from("meal_plan_preferences").select(PREFERENCE_COLUMNS).maybeSingle(),
        supabase
          .from("nutrition_targets")
          .select("effective_from, calories_kcal, protein_g, carbs_g, fat_g")
          .lte("effective_from", date)
          .is("deleted_at", null)
          .order("effective_from", { ascending: false })
          .limit(1),
        supabase.from("recipes").select(RECIPE_COLUMNS).is("deleted_at", null).limit(2000),
        supabase.from("recipe_ingredients").select(`recipe_id, ${RECIPE_LINE_COLUMNS}`).limit(20000),
      ]);
      if (cancelled) return;
      if (recipes.error || prefs.error) toast.error("Couldn't load the planner. Check your connection and refresh.");
      const t = activeTargetOn(
        (targets.data ?? []) as {
          effective_from: string;
          calories_kcal: number;
          protein_g: number;
          carbs_g: number;
          fat_g: number;
        }[],
        date,
      );
      const byRecipe = new Map<string, ReturnType<typeof toRecipeLine>[]>();
      for (const raw of (lines.data ?? []) as Record<string, unknown>[]) {
        const id = raw.recipe_id as string;
        byRecipe.set(id, [...(byRecipe.get(id) ?? []), toRecipeLine(raw)]);
      }
      setBase({
        date,
        preferences: toPreferences(prefs.data as Record<string, unknown> | null),
        targets: t
          ? {
              kcal: Number(t.calories_kcal),
              protein: Number(t.protein_g),
              carbs: Number(t.carbs_g),
              fat: Number(t.fat_g),
            }
          : null,
        raw: ((recipes.data ?? []) as Record<string, unknown>[]).map((r) => {
          const recipe = toRecipe(r);
          return { recipe, lines: byRecipe.get(recipe.id) ?? [] };
        }),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [requested, timezone, version]);

  const date = base?.date ?? null;
  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("meal_plans")
      .select(
        "id, meal_plan_entries(slot, slot_label, recipe_id, recipe_title, servings, is_locked, energy_kcal, protein_g, carbs_g, fat_g, fibre_g, estimated_cost_aud, deleted_at)",
      )
      .eq("start_date", date)
      .eq("end_date", date)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const entries = ((data?.meal_plan_entries ?? []) as (Record<string, unknown> & { deleted_at: string | null })[])
          .filter((e) => !e.deleted_at)
          .map((e) => ({
            slot: Number(e.slot),
            slot_label: (e.slot_label as string | null) ?? null,
            recipe_id: (e.recipe_id as string | null) ?? null,
            recipe_title: e.recipe_title as string,
            servings: Number(e.servings),
            is_locked: !!e.is_locked,
            energy_kcal: n(e.energy_kcal),
            protein_g: n(e.protein_g),
            carbs_g: n(e.carbs_g),
            fat_g: n(e.fat_g),
            fibre_g: n(e.fibre_g),
            estimated_cost_aud: n(e.estimated_cost_aud),
          }))
          .sort((a, b) => a.slot - b.slot);
        setSaved({ date, entries });
      });
    return () => {
      cancelled = true;
    };
  }, [date, version]);

  const data: Loaded | null =
    base && prices
      ? {
          date: base.date,
          preferences: base.preferences,
          targets: base.targets,
          recipes: base.raw.map(({ recipe: r, lines }) => {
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

  return { data, saved: saved?.date === date ? saved.entries : null, reload };
}

interface RawRecipe {
  recipe: ReturnType<typeof toRecipe>;
  lines: ReturnType<typeof toRecipeLine>[];
}
