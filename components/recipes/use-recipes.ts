"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { RecipeSummary } from "@/lib/domain/recipes";
import {
  RECIPE_COLUMNS,
  RECIPE_LINE_COLUMNS,
  toRecipe,
  toRecipeLine,
  type Recipe,
  type RecipeLineRow,
} from "@/lib/recipes/data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface RecipeListItem extends RecipeSummary {
  recipe: Recipe;
  mine: boolean;
}

/** Every built-in and own recipe, with favourites and ingredient names for search (§10). */
export function useRecipeList() {
  const [data, setData] = useState<{ userId: string; recipes: RecipeListItem[] } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    (async () => {
      const [claims, recipes, favs, lines] = await Promise.all([
        supabase.auth.getClaims(),
        supabase.from("recipes").select(RECIPE_COLUMNS).is("deleted_at", null).order("title").limit(2000),
        supabase.from("recipe_favourites").select("recipe_id"),
        supabase.from("recipe_ingredients").select("recipe_id, foods(name)").limit(20000),
      ]);
      if (cancelled) return;
      if (recipes.error) toast.error("Couldn't load recipes. Check your connection and refresh.");
      const userId = (claims.data?.claims?.sub as string | undefined) ?? "";
      const favourite = new Set(((favs.data ?? []) as { recipe_id: string }[]).map((f) => f.recipe_id));
      const names = new Map<string, string[]>();
      for (const l of (lines.data ?? []) as unknown as { recipe_id: string; foods: { name: string } | null }[])
        if (l.foods) names.set(l.recipe_id, [...(names.get(l.recipe_id) ?? []), l.foods.name]);
      setData({
        userId,
        recipes: ((recipes.data ?? []) as Record<string, unknown>[]).map((raw) => {
          const r = toRecipe(raw);
          return {
            recipe: r,
            mine: r.user_id === userId,
            id: r.id,
            title: r.title,
            description: r.description,
            categories: r.categories,
            tags: r.tags,
            prep_minutes: r.prep_minutes,
            cook_minutes: r.cook_minutes,
            energy_kcal_per_serving: r.energy_kcal_per_serving,
            protein_g_per_serving: r.protein_g_per_serving,
            allergens: r.allergens,
            vegetarian: r.is_vegetarian,
            meal_prep_friendly: r.meal_prep_friendly,
            favourite: favourite.has(r.id),
            ingredientNames: names.get(r.id) ?? [],
          };
        }),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [version]);

  return { data, reload };
}

/** One recipe with its ingredient lines and foods. */
export function useRecipe(id: string | null) {
  const [state, setState] = useState<{ id: string; recipe: Recipe | null; lines: RecipeLineRow[] } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase.from("recipes").select(RECIPE_COLUMNS).eq("id", id).is("deleted_at", null).maybeSingle(),
      supabase.from("recipe_ingredients").select(RECIPE_LINE_COLUMNS).eq("recipe_id", id).order("sort_order"),
    ]).then(([r, l]) => {
      if (cancelled) return;
      setState({
        id,
        recipe: r.data ? toRecipe(r.data as Record<string, unknown>) : null,
        lines: ((l.data ?? []) as Record<string, unknown>[]).map(toRecipeLine),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [id, version]);
  return { data: id && state?.id === id ? state : null, reload };
}
