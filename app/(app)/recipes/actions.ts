"use server";

import { z } from "zod";
import { isIsoDate } from "@/lib/domain/dates";
import {
  gramsFor,
  isVegetarian,
  recipeAllergens,
  recipeInputSchema,
  recipeNutrition,
  type IngredientUnit,
} from "@/lib/domain/recipes";
import {
  INGREDIENT_FOOD_COLUMNS,
  RECIPE_COLUMNS,
  RECIPE_LINE_COLUMNS,
  toLineFood,
  toRecipe,
  toRecipeLine,
  worstQuality,
  type LineFood,
} from "@/lib/recipes/data";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type RecipeResult = { ok: true; id?: string } | { ok: false; error: string };

const expired = { ok: false as const, error: "Your session has expired. Sign in again." };
const fail = (error: string): RecipeResult => ({ ok: false, error });

async function session() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

type Supabase = Awaited<ReturnType<typeof session>>["supabase"];

/** The recipe's stored totals, worked out from its ingredients (§10). */
function computed(
  lines: { food: LineFood; quantity: number; unit: IngredientUnit; is_optional: boolean }[],
  servings: number,
) {
  const nut = recipeNutrition(
    lines.map((l) => ({ food: l.food, quantity: l.quantity, unit: l.unit, optional: l.is_optional })),
    servings,
  );
  const p = nut.perServing;
  return {
    energy_kcal_per_serving: p.energy_kcal,
    protein_g_per_serving: p.protein_g,
    carbs_g_per_serving: p.carbs_g,
    fat_g_per_serving: p.fat_g,
    fibre_g_per_serving: p.fibre_g,
    sugar_g_per_serving: p.sugar_g,
    sodium_mg_per_serving: p.sodium_mg,
    nutrition_incomplete: nut.incomplete.length > 0 || nut.unconverted.length > 0,
    nutrition_calculated_at: new Date().toISOString(),
    allergens: recipeAllergens(lines.map((l) => ({ food: l.food }))),
    is_vegetarian: isVegetarian(lines.map((l) => ({ food: l.food, optional: l.is_optional }))),
  };
}

async function loadFoods(supabase: Supabase, ids: string[]) {
  const { data } = await supabase
    .from("foods")
    .select(INGREDIENT_FOOD_COLUMNS)
    .in("id", [...new Set(ids)]);
  return new Map(((data ?? []) as Record<string, unknown>[]).map((f) => [f.id as string, toLineFood(f)]));
}

/** Creates or updates one of your own recipes, with its ingredients and recalculated nutrition. */
export async function saveRecipe(raw: unknown): Promise<RecipeResult> {
  const parsed = recipeInputSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the recipe details.");
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const v = parsed.data;

  const foods = await loadFoods(
    supabase,
    v.ingredients.map((i) => i.food_id),
  );
  const lines = v.ingredients.map((i) => ({ ...i, food: foods.get(i.food_id) }));
  const missing = lines.find((l) => !l.food);
  if (missing) return fail("One of the ingredients is no longer available. Remove it and try again.");
  const known = lines as ((typeof lines)[number] & { food: LineFood })[];
  const unconvertible = known.find((l) => gramsFor(l.food, l.quantity, l.unit) === null);
  if (unconvertible) return fail(`Enter ${unconvertible.food.name} in grams or millilitres.`);

  const { data: existing } = await supabase.from("recipes").select("id, user_id").eq("id", v.id).maybeSingle();
  if (existing && existing.user_id !== userId)
    return fail("Built-in recipes can't be changed. Make a copy to edit it.");

  const row = {
    title: v.title,
    description: v.description || null,
    categories: v.categories,
    tags: v.tags,
    servings: v.servings,
    prep_minutes: v.prep_minutes,
    cook_minutes: v.cook_minutes,
    difficulty: v.difficulty,
    instructions: v.instructions,
    equipment: v.equipment,
    storage_instructions: v.storage_instructions || null,
    reheating_instructions: v.reheating_instructions || null,
    substitutions: v.substitutions,
    meal_prep_friendly: v.meal_prep_friendly,
    ...computed(known, v.servings),
  };
  const saved = existing
    ? await supabase.from("recipes").update(row).eq("id", v.id).eq("user_id", userId)
    : await supabase.from("recipes").insert({ ...row, id: v.id, user_id: userId });
  if (saved.error) return fail("Couldn't save the recipe. Try again.");

  // Replace the ingredient list.
  const del = await supabase.from("recipe_ingredients").delete().eq("recipe_id", v.id);
  if (del.error) return fail("Couldn't save the ingredients. Try again.");
  const ins = await supabase.from("recipe_ingredients").insert(
    known.map((l, i) => ({
      user_id: userId,
      recipe_id: v.id,
      food_id: l.food_id,
      quantity: l.quantity,
      unit: l.unit,
      amount_g: Math.round((gramsFor(l.food, l.quantity, l.unit) ?? 0) * 100) / 100,
      raw_or_cooked: l.food.raw_or_cooked,
      preparation_note: l.preparation_note || null,
      is_optional: l.is_optional,
      sort_order: i,
    })),
  );
  if (ins.error) return fail("Couldn't save the ingredients. Try again.");
  return { ok: true, id: v.id };
}

/** Copies a recipe (built-in or your own) into a new recipe of your own that you can edit. */
export async function copyRecipe(recipeId: unknown): Promise<RecipeResult> {
  const id = z.uuid().safeParse(recipeId);
  if (!id.success) return fail("Choose a recipe.");
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const [{ data: r }, { data: lines }] = await Promise.all([
    supabase.from("recipes").select(RECIPE_COLUMNS).eq("id", id.data).is("deleted_at", null).maybeSingle(),
    supabase.from("recipe_ingredients").select(RECIPE_LINE_COLUMNS).eq("recipe_id", id.data).order("sort_order"),
  ]);
  if (!r) return fail("That recipe is no longer available.");
  const recipe = toRecipe(r as Record<string, unknown>);
  const newId = crypto.randomUUID();
  const { id: _old, user_id: _owner, attribution: _a, based_on_id: _b, ...rest } = recipe;
  void _old;
  void _owner;
  void _a;
  void _b;
  const ins = await supabase.from("recipes").insert({
    ...rest,
    id: newId,
    user_id: userId,
    title: `${recipe.title} (my version)`.slice(0, 160),
    based_on_id: recipe.id,
    nutrition_calculated_at: new Date().toISOString(),
  });
  if (ins.error) return fail("Couldn't copy the recipe. Try again.");
  const rows = ((lines ?? []) as Record<string, unknown>[]).map(toRecipeLine);
  if (rows.length) {
    const li = await supabase.from("recipe_ingredients").insert(
      rows.map((l) => ({
        user_id: userId,
        recipe_id: newId,
        food_id: l.food_id,
        quantity: l.quantity,
        unit: l.unit,
        amount_g: l.amount_g,
        raw_or_cooked: l.raw_or_cooked,
        preparation_note: l.preparation_note,
        is_optional: l.is_optional,
        sort_order: l.sort_order,
      })),
    );
    if (li.error) {
      await supabase.from("recipes").delete().eq("id", newId);
      return fail("Couldn't copy the recipe. Try again.");
    }
  }
  return { ok: true, id: newId };
}

/** Removes one of your own recipes. Diary entries keep their own copy of the nutrition. */
export async function deleteRecipe(recipeId: unknown): Promise<RecipeResult> {
  const id = z.uuid().safeParse(recipeId);
  if (!id.success) return fail("Choose a recipe.");
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("recipes")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  if (error || !data) return fail("Only your own recipes can be deleted.");
  return { ok: true };
}

export async function setRecipeFavourite(recipeId: unknown, favourite: boolean): Promise<RecipeResult> {
  const id = z.uuid().safeParse(recipeId);
  if (!id.success) return fail("Choose a recipe.");
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { error } = favourite
    ? await supabase
        .from("recipe_favourites")
        .upsert({ user_id: userId, recipe_id: id.data }, { onConflict: "user_id,recipe_id" })
    : await supabase.from("recipe_favourites").delete().eq("recipe_id", id.data).eq("user_id", userId);
  if (error) return fail("Couldn't update your favourites. Try again.");
  return { ok: true };
}

const logRecipeSchema = z.object({
  recipeId: z.uuid(),
  servings: z.number().positive("Enter how many servings you ate.").max(50),
  entryDate: z.string().refine(isIsoDate, "Choose a date."),
  mealCategoryId: z.uuid("Choose a meal."),
});

/**
 * Logs servings of a recipe to the food diary. The entry keeps its own copy
 * of the nutrition, so editing the recipe later never changes the diary (§7).
 */
export async function logRecipe(raw: unknown): Promise<RecipeResult> {
  const parsed = logRecipeSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const v = parsed.data;
  const [{ data: r }, { data: lines }] = await Promise.all([
    supabase.from("recipes").select(RECIPE_COLUMNS).eq("id", v.recipeId).is("deleted_at", null).maybeSingle(),
    supabase.from("recipe_ingredients").select(RECIPE_LINE_COLUMNS).eq("recipe_id", v.recipeId),
  ]);
  if (!r) return fail("That recipe is no longer available.");
  const recipe = toRecipe(r as Record<string, unknown>);
  const rows = ((lines ?? []) as Record<string, unknown>[]).map(toRecipeLine);
  const nut = recipeNutrition(
    rows.map((l) => ({ food: l.food, quantity: l.quantity, unit: l.unit, optional: l.is_optional })),
    recipe.servings,
  );
  const scale = (x: number | null) => (x === null ? null : Math.round(x * v.servings * 100) / 100);
  const gramsPerServing = nut.totalGrams / recipe.servings;
  const { error } = await supabase.from("food_diary_entries").insert({
    user_id: userId,
    entry_date: v.entryDate,
    meal_category_id: v.mealCategoryId,
    recipe_id: recipe.id,
    quantity: v.servings,
    unit: "serving",
    amount_g: Math.round(gramsPerServing * v.servings * 100) / 100,
    raw_or_cooked: null,
    food_name: recipe.title,
    brand: null,
    data_quality: nut.incomplete.length
      ? "estimate"
      : worstQuality(rows.filter((l) => !l.is_optional).map((l) => l.food.data_quality)),
    source: "recipe",
    energy_kcal: scale(nut.perServing.energy_kcal),
    protein_g: scale(nut.perServing.protein_g),
    carbs_g: scale(nut.perServing.carbs_g),
    fat_g: scale(nut.perServing.fat_g),
    fibre_g: scale(nut.perServing.fibre_g),
    sugar_g: scale(nut.perServing.sugar_g),
    sodium_mg: scale(nut.perServing.sodium_mg),
  });
  if (error) return fail("Couldn't add it to your diary. Try again.");
  return { ok: true };
}
