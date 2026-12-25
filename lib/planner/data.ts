import { z } from "zod";
import { allergens } from "@/lib/starter/ingredients";
import { difficulties, recipeCategories } from "@/lib/domain/recipes";
import { defaultTolerances, type PlannerSettings } from "@/lib/domain/planner";

export const PREFERENCE_COLUMNS =
  "meals_per_day, weekly_budget_aud, preferred_ingredients, disliked_ingredients, allergens, preferred_proteins, max_difficulty, max_cook_minutes, servings, available_ingredients, preferred_supermarket_ids, repetition, accuracy_priority, budget_mode, excluded_recipe_ids, kcal_tolerance_pct, protein_over_pct, macro_tolerance_pct";

/** Everything on the planner's settings form (§9), as the app uses it. */
export interface PlannerPreferences extends PlannerSettings {
  weeklyBudgetAud: number | null;
  servings: number;
  preferredSupermarketIds: string[];
}

export const defaultPreferences: PlannerPreferences = {
  mealsPerDay: 4,
  allergens: [],
  disliked: [],
  preferred: [],
  preferredProteins: [],
  available: [],
  maxDifficulty: "medium",
  maxMinutes: null,
  excludedRecipeIds: [],
  priority: "balanced",
  tolerances: defaultTolerances,
  budgetMode: false,
  weeklyBudgetAud: null,
  servings: 1,
  preferredSupermarketIds: [],
};

const num = (v: unknown, d: number) => (v === null || v === undefined ? d : Number(v));

export function toPreferences(r: Record<string, unknown> | null): PlannerPreferences {
  if (!r) return defaultPreferences;
  return {
    mealsPerDay: num(r.meals_per_day, 4),
    allergens: (r.allergens as string[]) ?? [],
    disliked: (r.disliked_ingredients as string[]) ?? [],
    preferred: (r.preferred_ingredients as string[]) ?? [],
    preferredProteins: (r.preferred_proteins as string[]) ?? [],
    available: (r.available_ingredients as string[]) ?? [],
    maxDifficulty: (r.max_difficulty as PlannerSettings["maxDifficulty"]) ?? "medium",
    maxMinutes: r.max_cook_minutes === null || r.max_cook_minutes === undefined ? null : Number(r.max_cook_minutes),
    excludedRecipeIds: (r.excluded_recipe_ids as string[]) ?? [],
    priority: (r.accuracy_priority as PlannerSettings["priority"]) ?? "balanced",
    tolerances: {
      kcalPct: num(r.kcal_tolerance_pct, defaultTolerances.kcalPct),
      proteinOverPct: num(r.protein_over_pct, defaultTolerances.proteinOverPct),
      macroPct: num(r.macro_tolerance_pct, defaultTolerances.macroPct),
    },
    budgetMode: !!r.budget_mode,
    weeklyBudgetAud:
      r.weekly_budget_aud === null || r.weekly_budget_aud === undefined ? null : Number(r.weekly_budget_aud),
    servings: num(r.servings, 1),
    preferredSupermarketIds: (r.preferred_supermarket_ids as string[]) ?? [],
  };
}

const wordList = z.array(z.string().trim().min(1).max(60)).max(50);

export const preferencesSchema = z.object({
  mealsPerDay: z.number().int().min(1).max(8),
  allergens: z.array(z.enum(allergens)),
  disliked: wordList,
  preferred: wordList,
  preferredProteins: z.array(z.enum(recipeCategories)),
  available: wordList,
  maxDifficulty: z.enum(difficulties),
  maxMinutes: z.number().int().min(5).max(1440).nullable(),
  priority: z.enum(["balanced", "protein", "calories"]),
  tolerances: z.object({
    kcalPct: z.number().min(1).max(25),
    proteinOverPct: z.number().min(1).max(50),
    macroPct: z.number().min(1).max(50),
  }),
  budgetMode: z.boolean(),
  weeklyBudgetAud: z.number().min(0).max(5000).nullable(),
  servings: z.number().int().min(1).max(20),
});
export type PreferencesInput = z.infer<typeof preferencesSchema>;

/** "chicken, rice ,  oats" → ["chicken", "rice", "oats"]. */
export const splitList = (s: string) =>
  [
    ...new Set(
      s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ].slice(0, 50);
