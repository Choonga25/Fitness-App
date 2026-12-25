"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { usePrices } from "@/components/prices/use-prices";
import { choosePrice, type CostFood, type PriceOption } from "@/lib/domain/costs";
import { todayIn } from "@/lib/domain/dates";
import type { IngredientOverride } from "@/lib/domain/recipes";
import {
  asCategory,
  buildShoppingItems,
  isOnHand,
  needsFromMeals,
  type ListRecipeLine,
  type ShoppingCategory,
} from "@/lib/domain/shopping";
import { RECIPE_LINE_COLUMNS, toRecipeLine } from "@/lib/recipes/data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface PlanOption {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
}

export interface ListItem {
  id: string;
  foodId: string | null;
  food: (CostFood & { each_label: string | null }) | null;
  groceryProductId: string | null;
  name: string;
  category: ShoppingCategory;
  quantity: number | null;
  unit: string | null;
  packs: number | null;
  consumedAud: number | null;
  purchaseAud: number | null;
  purchased: boolean;
  alreadyOwned: boolean;
  custom: boolean;
  sortOrder: number;
}

export interface ShoppingList {
  id: string;
  name: string;
  mealPlanId: string | null;
  supermarketId: string | null;
  dateFrom: string | null;
  dateTo: string | null;
  status: "active" | "completed" | "archived";
  createdAt: string;
  items: ListItem[];
}

const LIST_COLUMNS =
  "id, name, meal_plan_id, supermarket_id, date_from, date_to, status, created_at, shopping_list_items(id, food_id, grocery_product_id, name, category, quantity, unit, packs_needed, consumed_cost_aud, purchase_cost_aud, is_purchased, already_owned, is_custom, sort_order, deleted_at, foods(id, name, density_g_per_ml, each_g, each_label))";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function toList(r: Record<string, unknown>): ShoppingList {
  const items = ((r.shopping_list_items as Record<string, unknown>[] | null) ?? [])
    .filter((i) => !i.deleted_at)
    .map((i): ListItem => {
      const f = i.foods as Record<string, unknown> | null;
      return {
        id: i.id as string,
        foodId: (i.food_id as string | null) ?? null,
        food: f
          ? {
              id: f.id as string,
              name: f.name as string,
              density_g_per_ml: num(f.density_g_per_ml),
              each_g: num(f.each_g),
              each_label: (f.each_label as string | null) ?? null,
            }
          : null,
        groceryProductId: (i.grocery_product_id as string | null) ?? null,
        name: i.name as string,
        category: asCategory(i.category as string),
        quantity: num(i.quantity),
        unit: (i.unit as string | null) ?? null,
        packs: num(i.packs_needed),
        consumedAud: num(i.consumed_cost_aud),
        purchaseAud: num(i.purchase_cost_aud),
        purchased: !!i.is_purchased,
        alreadyOwned: !!i.already_owned,
        custom: !!i.is_custom,
        sortOrder: Number(i.sort_order ?? 0),
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  return {
    id: r.id as string,
    name: r.name as string,
    mealPlanId: (r.meal_plan_id as string | null) ?? null,
    supermarketId: (r.supermarket_id as string | null) ?? null,
    dateFrom: (r.date_from as string | null) ?? null,
    dateTo: (r.date_to as string | null) ?? null,
    status: r.status as ShoppingList["status"],
    createdAt: r.created_at as string,
    items,
  };
}

/** Saved shopping lists, saved meal plans, on-hand ingredients and grocery prices (§11). */
export function useShoppingData(timezone: string) {
  const { data: prices } = usePrices();
  const [base, setBase] = useState<{
    today: string;
    plans: PlanOption[];
    lists: ShoppingList[];
    onHand: string[];
  } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    const today = todayIn(timezone);
    (async () => {
      const [plans, lists, prefs] = await Promise.all([
        supabase
          .from("meal_plans")
          .select("id, name, start_date, end_date")
          .is("deleted_at", null)
          .order("start_date", { ascending: false })
          .limit(200),
        supabase
          .from("shopping_lists")
          .select(LIST_COLUMNS)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase.from("meal_plan_preferences").select("available_ingredients").maybeSingle(),
      ]);
      if (cancelled) return;
      if (lists.error || plans.error)
        toast.error("Couldn't load your shopping lists. Check your connection and refresh.");
      setBase({
        today,
        plans: (plans.data ?? []) as PlanOption[],
        lists: ((lists.data ?? []) as Record<string, unknown>[]).map(toList),
        onHand: (prefs.data?.available_ingredients as string[] | undefined) ?? [],
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [timezone, version]);

  /** The price used for a food on a list: your own first, then the list's supermarket, then your preferred ones. */
  const priceForStore = useCallback(
    (storeId: string | null) =>
      (foodId: string): PriceOption | null =>
        prices
          ? choosePrice(prices.options.get(foodId) ?? [], storeId ? [storeId, ...prices.preferred] : prices.preferred)
          : null,
    [prices],
  );

  return { data: base && prices ? { ...base, prices } : null, reload, priceForStore };
}

/**
 * Works out the items a saved plan needs between two dates: every planned
 * meal's ingredients at its planned servings, with ingredient swaps, combined
 * and priced. Foods you have on hand start as "already have".
 */
export async function itemsFromPlan(
  planId: string,
  dateFrom: string,
  dateTo: string,
  priceFor: (foodId: string) => PriceOption | null,
  onHand: string[],
) {
  const supabase = getSupabaseBrowserClient();
  const { data: entries, error } = await supabase
    .from("meal_plan_entries")
    .select("recipe_id, servings, ingredient_overrides")
    .eq("meal_plan_id", planId)
    .is("deleted_at", null)
    .gte("plan_date", dateFrom)
    .lte("plan_date", dateTo);
  if (error) throw new Error("load");
  const meals = (entries ?? []).map((e) => ({
    recipeId: (e.recipe_id as string | null) ?? null,
    servings: Number(e.servings),
    overrides: (e.ingredient_overrides as IngredientOverride[] | null) ?? [],
  }));
  const recipeIds = [...new Set(meals.map((m) => m.recipeId).filter((x): x is string => !!x))];
  const overrideFoodIds = [...new Set(meals.flatMap((m) => m.overrides.map((o) => o.food.id)))];
  const [lines, recipes, foods] = await Promise.all([
    recipeIds.length
      ? supabase.from("recipe_ingredients").select(`recipe_id, ${RECIPE_LINE_COLUMNS}`).in("recipe_id", recipeIds)
      : Promise.resolve({ data: [], error: null }),
    recipeIds.length
      ? supabase.from("recipes").select("id, servings").in("id", recipeIds)
      : Promise.resolve({ data: [], error: null }),
    overrideFoodIds.length
      ? supabase.from("foods").select("id, shopping_category").in("id", overrideFoodIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (lines.error || recipes.error) throw new Error("load");
  const byRecipe = new Map<string, ListRecipeLine[]>();
  for (const raw of (lines.data ?? []) as Record<string, unknown>[]) {
    const id = raw.recipe_id as string;
    const l = toRecipeLine(raw);
    byRecipe.set(id, [
      ...(byRecipe.get(id) ?? []),
      { id: l.id, food: l.food, quantity: l.quantity, unit: l.unit, is_optional: l.is_optional },
    ]);
  }
  const servings = new Map(
    ((recipes.data ?? []) as { id: string; servings: number }[]).map((r) => [r.id, Number(r.servings)]),
  );
  const categories = new Map(
    ((foods.data ?? []) as { id: string; shopping_category: string | null }[]).map((f) => [f.id, f.shopping_category]),
  );
  const items = buildShoppingItems(
    needsFromMeals(meals, byRecipe, servings, (id) => categories.get(id)),
    priceFor,
  );
  return { meals: meals.length, items: items.map((i) => ({ ...i, alreadyOwned: isOnHand(i.name, onHand) })) };
}
