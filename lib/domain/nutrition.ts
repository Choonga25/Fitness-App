/**
 * Food diary calculations (PROJECT_SPEC.md §7). Nutrients are per 100 g/ml
 * on foods and absolute on diary entries. Missing values stay missing: a total
 * that includes an unknown value is marked incomplete instead of treating the
 * gap as zero.
 */

export const NUTRIENTS = ["energy_kcal", "protein_g", "carbs_g", "fat_g", "fibre_g", "sugar_g", "sodium_mg"] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export type NutrientValues = Record<Nutrient, number | null>;

export type EntryUnit = "g" | "ml" | "serving";

export interface FoodForLogging extends NutrientValues {
  basis: "per_100g" | "per_100ml";
  serving_size: number | null;
}

/** The amount in g (or ml) for a quantity, or null if it can't be worked out. */
export function amountFor(
  quantity: number,
  unit: EntryUnit,
  food: Pick<FoodForLogging, "serving_size">,
): number | null {
  if (!(quantity > 0)) return null;
  if (unit === "serving") return food.serving_size ? quantity * food.serving_size : null;
  return quantity;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Nutrients for an amount of a food. Unknown values stay null. */
export function nutrientsForAmount(food: NutrientValues, amount: number): NutrientValues {
  const out = {} as NutrientValues;
  for (const k of NUTRIENTS) out[k] = food[k] === null ? null : r2((food[k]! * amount) / 100);
  return out;
}

/**
 * Rescales an entry's saved nutrients to a new amount, using the entry's own
 * snapshot rather than the food's current values, so editing a quantity never
 * pulls in later changes to the food (§7 "preserve historical information").
 */
export function rescaleEntry(entry: NutrientValues, oldAmount: number, newAmount: number): NutrientValues {
  const out = {} as NutrientValues;
  for (const k of NUTRIENTS) out[k] = entry[k] === null ? null : r2((entry[k]! * newAmount) / oldAmount);
  return out;
}

export interface Totals {
  values: Record<Nutrient, number>;
  /** Nutrients where at least one entry had no value. */
  incomplete: Set<Nutrient>;
  count: number;
}

export function sumEntries(entries: readonly NutrientValues[]): Totals {
  const values = Object.fromEntries(NUTRIENTS.map((k) => [k, 0])) as Record<Nutrient, number>;
  const incomplete = new Set<Nutrient>();
  for (const e of entries) {
    for (const k of NUTRIENTS) {
      if (e[k] === null) incomplete.add(k);
      else values[k] += Number(e[k]);
    }
  }
  for (const k of NUTRIENTS) values[k] = r2(values[k]);
  return { values, incomplete, count: entries.length };
}

export interface DailyTarget {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** What's left of the day's targets. Negative means over. */
export function remaining(target: DailyTarget, totals: Totals) {
  return {
    energy_kcal: Math.round(target.calories_kcal - totals.values.energy_kcal),
    protein_g: r2(target.protein_g - totals.values.protein_g),
    carbs_g: r2(target.carbs_g - totals.values.carbs_g),
    fat_g: r2(target.fat_g - totals.values.fat_g),
  };
}

/** Foods logged most recently, newest first, one row per food. */
export function recentFoods<T extends { food_id: string | null; logged_at: string }>(
  entries: readonly T[],
  limit = 20,
): T[] {
  const seen = new Set<string>();
  return [...entries]
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at))
    .filter((e) => e.food_id && !seen.has(e.food_id) && (seen.add(e.food_id), true))
    .slice(0, limit);
}

/** Foods logged most often, with counts; ties go to the most recent. */
export function frequentFoods<T extends { food_id: string | null; logged_at: string }>(
  entries: readonly T[],
  limit = 20,
): { entry: T; count: number }[] {
  const byFood = new Map<string, { entry: T; count: number }>();
  for (const e of entries) {
    if (!e.food_id) continue;
    const current = byFood.get(e.food_id);
    if (!current) byFood.set(e.food_id, { entry: e, count: 1 });
    else {
      current.count += 1;
      if (e.logged_at > current.entry.logged_at) current.entry = e;
    }
  }
  return [...byFood.values()]
    .filter((x) => x.count >= 2)
    .sort((a, b) => b.count - a.count || b.entry.logged_at.localeCompare(a.entry.logged_at))
    .slice(0, limit);
}
