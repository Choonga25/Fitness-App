import type { FoodRow, NutrientKey } from "./types";

export const nutrientLabels: Record<NutrientKey, { label: string; unit: string; decimals: number }> = {
  energy_kcal: { label: "Energy", unit: "kcal", decimals: 0 },
  protein_g: { label: "Protein", unit: "g", decimals: 1 },
  carbs_g: { label: "Carbohydrates", unit: "g", decimals: 1 },
  fat_g: { label: "Fat", unit: "g", decimals: 1 },
  fibre_g: { label: "Fibre", unit: "g", decimals: 1 },
  sugar_g: { label: "Sugar", unit: "g", decimals: 1 },
  sodium_mg: { label: "Sodium", unit: "mg", decimals: 0 },
};

/** A nutrient for an amount of food; null stays null ("not listed"), never 0. */
export function nutrientFor(food: Pick<FoodRow, NutrientKey>, key: NutrientKey, amount: number): number | null {
  const per100 = food[key];
  return per100 === null ? null : (per100 * amount) / 100;
}

export function basisUnit(food: Pick<FoodRow, "basis">): "g" | "ml" {
  return food.basis === "per_100ml" ? "ml" : "g";
}

export const sourceLabels: Record<FoodRow["source"], string> = {
  open_food_facts: "Open Food Facts",
  usda: "USDA FoodData Central",
  custom: "Your food",
  nutrition_label: "Your label entry",
  recipe: "Your recipe",
  seed: "Built in",
  afcd: "Australian Food Composition Database",
};

/** How trustworthy the values are, in plain words (§7). */
export function qualityLabel(food: Pick<FoodRow, "source" | "data_quality">): string {
  if (food.data_quality === "estimate") return "Estimate";
  if (food.data_quality === "verified") return "Verified";
  return food.source === "open_food_facts" ? "Community entered" : "Entered by you";
}

export const sourceNotes: Partial<Record<FoodRow["source"], string>> = {
  open_food_facts:
    "From Open Food Facts, a community database built from product labels (Open Database Licence). Check against the pack if it matters.",
  usda: "From USDA FoodData Central (public domain). US laboratory data for generic foods.",
  afcd: "From the Australian Food Composition Database, Release 3 (Food Standards Australia New Zealand, CC BY-SA 3.0 AU). Australian laboratory data for generic foods.",
};
