/**
 * Recipe rows as the app reads them (PROJECT_SPEC.md §10).
 */
import type { IngredientFood, IngredientUnit, RecipeCategory, Difficulty } from "@/lib/domain/recipes";
import type { DataQuality } from "@/lib/food/types";

export const RECIPE_COLUMNS =
  "id, user_id, title, description, categories, tags, servings, prep_minutes, cook_minutes, difficulty, instructions, equipment, storage_instructions, reheating_instructions, substitutions, meal_prep_friendly, energy_kcal_per_serving, protein_g_per_serving, carbs_g_per_serving, fat_g_per_serving, fibre_g_per_serving, sugar_g_per_serving, sodium_mg_per_serving, nutrition_incomplete, allergens, is_vegetarian, attribution, based_on_id";

export const INGREDIENT_FOOD_COLUMNS =
  "id, user_id, name, source, data_quality, density_g_per_ml, each_g, each_label, allergens, contains_meat, shopping_category, energy_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg, raw_or_cooked";

export const RECIPE_LINE_COLUMNS = `id, food_id, quantity, unit, amount_g, raw_or_cooked, preparation_note, is_optional, sort_order, foods(${INGREDIENT_FOOD_COLUMNS})`;

export interface Recipe {
  id: string;
  user_id: string | null;
  title: string;
  description: string | null;
  categories: RecipeCategory[];
  tags: string[];
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  difficulty: Difficulty;
  instructions: string[];
  equipment: string[];
  storage_instructions: string | null;
  reheating_instructions: string | null;
  substitutions: { ingredient: string; swap: string }[];
  meal_prep_friendly: boolean;
  energy_kcal_per_serving: number | null;
  protein_g_per_serving: number | null;
  carbs_g_per_serving: number | null;
  fat_g_per_serving: number | null;
  fibre_g_per_serving: number | null;
  sugar_g_per_serving: number | null;
  sodium_mg_per_serving: number | null;
  nutrition_incomplete: boolean;
  allergens: string[];
  is_vegetarian: boolean;
  attribution: string | null;
  based_on_id: string | null;
}

export interface LineFood extends IngredientFood {
  user_id: string | null;
  source: string;
  data_quality: DataQuality;
  shopping_category: string | null;
  raw_or_cooked: "raw" | "cooked" | "as_sold" | null;
}

export interface RecipeLineRow {
  id: string;
  food_id: string;
  quantity: number;
  unit: IngredientUnit;
  amount_g: number | null;
  raw_or_cooked: "raw" | "cooked" | "as_sold" | null;
  preparation_note: string | null;
  is_optional: boolean;
  sort_order: number;
  food: LineFood;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function toRecipe(r: Record<string, unknown>): Recipe {
  return {
    ...(r as unknown as Recipe),
    servings: Number(r.servings),
    categories: (r.categories as RecipeCategory[]) ?? [],
    tags: (r.tags as string[]) ?? [],
    instructions: (r.instructions as string[]) ?? [],
    equipment: (r.equipment as string[]) ?? [],
    substitutions: (r.substitutions as Recipe["substitutions"]) ?? [],
    allergens: (r.allergens as string[]) ?? [],
    energy_kcal_per_serving: num(r.energy_kcal_per_serving),
    protein_g_per_serving: num(r.protein_g_per_serving),
    carbs_g_per_serving: num(r.carbs_g_per_serving),
    fat_g_per_serving: num(r.fat_g_per_serving),
    fibre_g_per_serving: num(r.fibre_g_per_serving),
    sugar_g_per_serving: num(r.sugar_g_per_serving),
    sodium_mg_per_serving: num(r.sodium_mg_per_serving),
  };
}

export function toLineFood(f: Record<string, unknown>): LineFood {
  return {
    id: f.id as string,
    user_id: (f.user_id as string | null) ?? null,
    name: f.name as string,
    source: f.source as string,
    data_quality: f.data_quality as DataQuality,
    density_g_per_ml: num(f.density_g_per_ml),
    each_g: num(f.each_g),
    each_label: (f.each_label as string | null) ?? null,
    allergens: (f.allergens as string[]) ?? [],
    contains_meat: Boolean(f.contains_meat),
    shopping_category: (f.shopping_category as string | null) ?? null,
    raw_or_cooked: (f.raw_or_cooked as LineFood["raw_or_cooked"]) ?? null,
    energy_kcal: num(f.energy_kcal),
    protein_g: num(f.protein_g),
    carbs_g: num(f.carbs_g),
    fat_g: num(f.fat_g),
    fibre_g: num(f.fibre_g),
    sugar_g: num(f.sugar_g),
    sodium_mg: num(f.sodium_mg),
  };
}

export function toRecipeLine(r: Record<string, unknown>): RecipeLineRow {
  return {
    id: r.id as string,
    food_id: r.food_id as string,
    quantity: Number(r.quantity),
    unit: r.unit as IngredientUnit,
    amount_g: num(r.amount_g),
    raw_or_cooked: (r.raw_or_cooked as RecipeLineRow["raw_or_cooked"]) ?? null,
    preparation_note: (r.preparation_note as string | null) ?? null,
    is_optional: Boolean(r.is_optional),
    sort_order: Number(r.sort_order ?? 0),
    food: toLineFood(r.foods as Record<string, unknown>),
  };
}

/** The least certain data quality among the ingredients, for diary entries (§7). */
export function worstQuality(qualities: readonly DataQuality[]): DataQuality {
  if (qualities.includes("estimate")) return "estimate";
  if (qualities.includes("user_entered")) return "user_entered";
  return "verified";
}
