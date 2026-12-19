/**
 * USDA FoodData Central (https://fdc.nal.usda.gov), public-domain (CC0)
 * nutrient data. Used for generic whole foods such as raw and cooked meat,
 * fruit, vegetables and grains (§7). Needs a free api.data.gov key, kept on
 * the server in USDA_API_KEY; 1,000 requests an hour.
 */
import type { NormalisedFood } from "@/lib/food/types";

export const USDA_SEARCH_URL = "https://api.nal.usda.gov/fdc/v1/foods/search";

export interface UsdaNutrient {
  nutrientId?: number;
  nutrientName?: string;
  nutrientNumber?: string;
  unitName?: string;
  value?: number;
}

export interface UsdaFood {
  fdcId: number;
  description: string;
  dataType?: string;
  brandOwner?: string;
  foodNutrients?: UsdaNutrient[];
}

/** Nutrient numbers in FoodData Central, in order of preference. */
const NUTRIENTS = {
  energy_kcal: ["208", "958", "957"], // Energy (kcal); Atwater specific; Atwater general
  protein_g: ["203"],
  fat_g: ["204"],
  carbs_g: ["205"],
  fibre_g: ["291"],
  sugar_g: ["269", "269.3"],
  sodium_mg: ["307"],
} as const;

export function classifyPreparation(description: string): "raw" | "cooked" | null {
  if (
    /\b(cooked|boiled|roasted|baked|grilled|fried|steamed|braised|broiled|stewed|poached|microwaved)\b/i.test(
      description,
    )
  ) {
    return "cooked";
  }
  if (/\braw\b/i.test(description)) return "raw";
  return null;
}

/** Converts a FoodData Central search result into the app's shape. Missing nutrients stay null. */
export function parseUsdaFood(f: UsdaFood): NormalisedFood | null {
  if (!f.fdcId || !f.description) return null;
  const pick = (numbers: readonly string[], unit: string) => {
    for (const number of numbers) {
      const match = f.foodNutrients?.find(
        (n) => n.nutrientNumber === number && (n.unitName ?? "").toUpperCase() === unit && typeof n.value === "number",
      );
      if (match && match.value! >= 0) return Math.round(match.value! * 100) / 100;
    }
    return null;
  };
  const food: NormalisedFood = {
    source: "usda",
    source_ref: String(f.fdcId),
    source_url: `https://fdc.nal.usda.gov/food-details/${f.fdcId}/nutrients`,
    data_quality: "verified",
    barcode: null,
    name: f.description.slice(0, 200),
    brand: f.brandOwner?.trim() || null,
    countries: ["en:united-states"],
    basis: "per_100g",
    energy_kcal: pick(NUTRIENTS.energy_kcal, "KCAL"),
    protein_g: pick(NUTRIENTS.protein_g, "G"),
    carbs_g: pick(NUTRIENTS.carbs_g, "G"),
    fat_g: pick(NUTRIENTS.fat_g, "G"),
    fibre_g: pick(NUTRIENTS.fibre_g, "G"),
    sugar_g: pick(NUTRIENTS.sugar_g, "G"),
    sodium_mg: pick(NUTRIENTS.sodium_mg, "MG"),
    serving_size: null,
    serving_label: null,
    raw_or_cooked: classifyPreparation(f.description),
  };
  const hasAny = [food.energy_kcal, food.protein_g, food.carbs_g, food.fat_g].some((v) => v !== null);
  return hasAny ? food : null;
}

/** Searches generic foods (Foundation and SR Legacy). Throws on network or HTTP errors. */
export async function searchUsda(query: string, apiKey: string, signal?: AbortSignal): Promise<NormalisedFood[]> {
  const res = await fetch(`${USDA_SEARCH_URL}?api_key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, dataType: ["Foundation", "SR Legacy"], pageSize: 15 }),
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`USDA search failed (${res.status})`);
  const body = (await res.json()) as { foods?: UsdaFood[] };
  return (body.foods ?? []).map(parseUsdaFood).filter((f): f is NormalisedFood => f !== null);
}
