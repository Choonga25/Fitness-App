/**
 * Food data as the app stores it (PROJECT_SPEC.md §7). Nutrients are per
 * 100 g or 100 ml and stay null when the source doesn't give them: missing
 * values are never filled in.
 */
export type FoodSource = "open_food_facts" | "usda" | "custom" | "nutrition_label" | "recipe" | "seed" | "afcd";
export type DataQuality = "verified" | "user_entered" | "estimate";
export type FoodBasis = "per_100g" | "per_100ml";

export interface NormalisedFood {
  source: FoodSource;
  source_ref: string | null;
  source_url: string | null;
  data_quality: DataQuality;
  barcode: string | null;
  name: string;
  brand: string | null;
  countries: string[];
  basis: FoodBasis;
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fibre_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  serving_size: number | null;
  serving_label: string | null;
  raw_or_cooked: "raw" | "cooked" | "as_sold" | null;
}

/** A food row as the app reads it. */
export interface FoodRow extends NormalisedFood {
  id: string;
  user_id: string | null;
  source_fetched_at: string | null;
}

export const FOOD_COLUMNS =
  "id, user_id, source, source_ref, source_url, source_fetched_at, data_quality, barcode, name, brand, countries, basis, energy_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg, serving_size, serving_label, raw_or_cooked";

export const nutrientKeys = [
  "energy_kcal",
  "protein_g",
  "carbs_g",
  "fat_g",
  "fibre_g",
  "sugar_g",
  "sodium_mg",
] as const;
export type NutrientKey = (typeof nutrientKeys)[number];

/** Numbers from the database arrive as strings for numeric columns. */
export function toFoodRow(raw: Record<string, unknown>): FoodRow {
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    ...(raw as unknown as FoodRow),
    energy_kcal: n(raw.energy_kcal),
    protein_g: n(raw.protein_g),
    carbs_g: n(raw.carbs_g),
    fat_g: n(raw.fat_g),
    fibre_g: n(raw.fibre_g),
    sugar_g: n(raw.sugar_g),
    sodium_mg: n(raw.sodium_mg),
    serving_size: n(raw.serving_size),
  };
}
