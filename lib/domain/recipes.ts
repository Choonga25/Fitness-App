/**
 * Recipe nutrition (PROJECT_SPEC.md §10). Recipe values are always calculated
 * from the ingredient foods' documented per-100 g values, never typed in, and
 * recalculated whenever a quantity changes.
 */
import { z } from "zod";
import type { NutrientValues } from "./nutrition";

export const recipeCategories = [
  "breakfast",
  "chicken",
  "beef",
  "turkey",
  "seafood",
  "vegetarian",
  "pasta",
  "rice_bowl",
  "wrap",
  "burger",
  "dessert",
  "shake",
  "snack",
  "meal_prep",
] as const;
export type RecipeCategory = (typeof recipeCategories)[number];

export const recipeCategoryLabels: Record<RecipeCategory, string> = {
  breakfast: "High-protein breakfasts",
  chicken: "Chicken meals",
  beef: "Beef meals",
  turkey: "Turkey meals",
  seafood: "Seafood meals",
  vegetarian: "High-protein vegetarian",
  pasta: "Pasta",
  rice_bowl: "Rice bowls",
  wrap: "Wraps",
  burger: "Burgers",
  dessert: "High-protein desserts",
  shake: "Protein shakes",
  snack: "Low-calorie snacks",
  meal_prep: "Meal prep",
};

export const difficulties = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof difficulties)[number];

export const ingredientUnits = ["g", "ml", "each"] as const;
export type IngredientUnit = (typeof ingredientUnits)[number];

/** Per-100 g values of an ingredient food, plus what's needed to convert units. */
export interface IngredientFood extends NutrientValues {
  id: string;
  name: string;
  density_g_per_ml: number | null;
  each_g: number | null;
  each_label: string | null;
  allergens: string[];
  contains_meat: boolean;
}

export interface RecipeLine {
  food: IngredientFood;
  quantity: number;
  unit: IngredientUnit;
  optional?: boolean;
}

/** Grams for a quantity, or null when the unit can't be converted for this food. */
export function gramsFor(
  food: Pick<IngredientFood, "density_g_per_ml" | "each_g">,
  quantity: number,
  unit: IngredientUnit,
) {
  if (!(quantity > 0)) return null;
  if (unit === "g") return quantity;
  if (unit === "ml") return quantity * (food.density_g_per_ml ?? 1);
  return food.each_g ? quantity * food.each_g : null;
}

const NUTRIENT_KEYS = ["energy_kcal", "protein_g", "carbs_g", "fat_g", "fibre_g", "sugar_g", "sodium_mg"] as const;

export interface RecipeNutrition {
  total: NutrientValues;
  perServing: NutrientValues;
  /** Ingredients whose amount couldn't be worked out, so totals leave them out. */
  unconverted: string[];
  /** Nutrients that are missing for at least one ingredient, so they read low. */
  incomplete: (typeof NUTRIENT_KEYS)[number][];
  totalGrams: number;
}

/**
 * Totals and per-serving values for a recipe. Optional ingredients are left
 * out, matching the recipe as written. Values are rounded to 1 decimal place.
 */
export function recipeNutrition(lines: readonly RecipeLine[], servings: number): RecipeNutrition {
  const total = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<(typeof NUTRIENT_KEYS)[number], number>;
  const incomplete = new Set<(typeof NUTRIENT_KEYS)[number]>();
  const unconverted: string[] = [];
  let totalGrams = 0;
  for (const line of lines) {
    if (line.optional) continue;
    const grams = gramsFor(line.food, line.quantity, line.unit);
    if (grams === null) {
      unconverted.push(line.food.name);
      continue;
    }
    totalGrams += grams;
    for (const k of NUTRIENT_KEYS) {
      const per100 = line.food[k];
      if (per100 === null) incomplete.add(k);
      else total[k] += (per100 * grams) / 100;
    }
  }
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const s = servings > 0 ? servings : 1;
  return {
    total: Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, round1(total[k])])) as NutrientValues,
    perServing: Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, round1(total[k] / s)])) as NutrientValues,
    unconverted,
    incomplete: NUTRIENT_KEYS.filter((k) => incomplete.has(k)),
    totalGrams: Math.round(totalGrams),
  };
}

/** Allergens in the recipe's ingredients, optional ones included (they might be added). */
export function recipeAllergens(lines: readonly Pick<RecipeLine, "food">[]): string[] {
  return [...new Set(lines.flatMap((l) => l.food.allergens))].sort();
}

export const isVegetarian = (lines: readonly Pick<RecipeLine, "food" | "optional">[]) =>
  lines.every((l) => l.optional || !l.food.contains_meat);

/** kJ to kcal, the conversion used for food labels in Australia. */
export const kjToKcal = (kj: number) => kj / 4.184;

/** Ingredient quantities for a different number of servings. */
export function scaleLines<T extends { quantity: number }>(lines: readonly T[], from: number, to: number): T[] {
  const factor = from > 0 && to > 0 ? to / from : 1;
  return lines.map((l) => ({ ...l, quantity: Math.round(l.quantity * factor * 100) / 100 }));
}

export interface RecipeFilters {
  search: string;
  category: RecipeCategory | "all";
  maxMinutes: number | null;
  minProtein: number | null;
  maxKcal: number | null;
  excludeAllergens: string[];
  vegetarian: boolean;
  favouritesOnly: boolean;
  mealPrepOnly: boolean;
}

export const defaultRecipeFilters: RecipeFilters = {
  search: "",
  category: "all",
  maxMinutes: null,
  minProtein: null,
  maxKcal: null,
  excludeAllergens: [],
  vegetarian: false,
  favouritesOnly: false,
  mealPrepOnly: false,
};

export interface RecipeSummary {
  id: string;
  title: string;
  description: string | null;
  categories: string[];
  tags: string[];
  prep_minutes: number | null;
  cook_minutes: number | null;
  energy_kcal_per_serving: number | null;
  protein_g_per_serving: number | null;
  allergens: string[];
  vegetarian: boolean;
  meal_prep_friendly: boolean;
  favourite: boolean;
  ingredientNames: string[];
}

export function filterRecipes(recipes: readonly RecipeSummary[], f: RecipeFilters): RecipeSummary[] {
  const words = f.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return recipes.filter((r) => {
    if (f.category !== "all" && !r.categories.includes(f.category)) return false;
    if (f.favouritesOnly && !r.favourite) return false;
    if (f.mealPrepOnly && !r.meal_prep_friendly) return false;
    if (f.vegetarian && !r.vegetarian) return false;
    if (f.excludeAllergens.some((a) => r.allergens.includes(a))) return false;
    const minutes = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0);
    if (f.maxMinutes !== null && minutes > f.maxMinutes) return false;
    if (f.minProtein !== null && (r.protein_g_per_serving ?? 0) < f.minProtein) return false;
    if (f.maxKcal !== null && (r.energy_kcal_per_serving ?? Infinity) > f.maxKcal) return false;
    if (words.length) {
      const hay = [r.title, r.description ?? "", ...r.tags, ...r.ingredientNames].join(" ").toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

export const recipeIngredientSchema = z.object({
  food_id: z.uuid(),
  quantity: z.number().positive().max(100000),
  unit: z.enum(ingredientUnits),
  preparation_note: z.string().trim().max(200).nullable(),
  is_optional: z.boolean(),
});

export const recipeInputSchema = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1, "Give the recipe a name.").max(160),
  description: z.string().trim().max(1000).nullable(),
  categories: z.array(z.enum(recipeCategories)).max(14),
  tags: z.array(z.string().trim().min(1).max(40)).max(20),
  servings: z.number().positive().max(100),
  prep_minutes: z.number().int().min(0).max(1440).nullable(),
  cook_minutes: z.number().int().min(0).max(1440).nullable(),
  difficulty: z.enum(difficulties),
  instructions: z.array(z.string().trim().min(1).max(1000)).max(40),
  equipment: z.array(z.string().trim().min(1).max(80)).max(30),
  storage_instructions: z.string().trim().max(500).nullable(),
  reheating_instructions: z.string().trim().max(500).nullable(),
  substitutions: z
    .array(z.object({ ingredient: z.string().trim().min(1).max(80), swap: z.string().trim().min(1).max(200) }))
    .max(20),
  meal_prep_friendly: z.boolean(),
  ingredients: z.array(recipeIngredientSchema).min(1, "Add at least one ingredient.").max(60),
});
export type RecipeInput = z.infer<typeof recipeInputSchema>;

/** A replacement ingredient in a planned meal (§9 "replace individual ingredients"). */
export interface IngredientOverride {
  lineId: string;
  quantity: number;
  unit: IngredientUnit;
  food: IngredientFood;
}

/** Recipe lines with any replacements applied. */
export function applyOverrides<L extends { id: string; food: IngredientFood; quantity: number; unit: IngredientUnit }>(
  lines: L[],
  overrides: IngredientOverride[],
): L[] {
  const byLine = new Map(overrides.map((o) => [o.lineId, o]));
  return lines.map((l) => {
    const o = byLine.get(l.id);
    return o ? { ...l, food: o.food, quantity: o.quantity, unit: o.unit } : l;
  });
}
