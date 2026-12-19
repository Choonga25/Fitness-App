import { z } from "zod";
import type { NutrientValues } from "@/lib/domain/nutrition";

export const entryUnitSchema = z.enum(["g", "ml", "serving"]);
const date = z.iso.date("Choose a valid date.");
const id = z.uuid();
const quantity = z.number().positive("Enter an amount more than 0.").max(10000, "That amount looks too large.");

export const logFoodSchema = z.object({
  entryDate: date,
  mealCategoryId: id,
  foodId: id,
  quantity,
  unit: entryUnitSchema,
});

export const updateEntrySchema = z.object({
  id,
  entryDate: date,
  mealCategoryId: id,
  quantity,
  unit: entryUnitSchema,
});

export const copyMealSchema = z.object({ fromDate: date, toDate: date, fromCategoryId: id, toCategoryId: id });
export const saveMealSchema = z.object({
  name: z.string().trim().min(1, "Give the meal a name.").max(120),
  entryIds: z.array(id).min(1, "There's nothing in this meal to save.").max(50),
});
export const logSavedMealSchema = z.object({ savedMealId: id, entryDate: date, mealCategoryId: id });
export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, "Give the meal a name.")
  .max(40, "Keep it to 40 characters.");

export interface DiaryEntry extends NutrientValues {
  id: string;
  entry_date: string;
  meal_category_id: string;
  food_id: string | null;
  saved_meal_id: string | null;
  quantity: number;
  unit: "g" | "ml" | "serving" | "portion";
  amount_g: number | null;
  raw_or_cooked: "raw" | "cooked" | "as_sold" | null;
  food_name: string;
  brand: string | null;
  data_quality: "verified" | "user_entered" | "estimate";
  source: string;
  logged_at: string;
}

export const DIARY_COLUMNS =
  "id, entry_date, meal_category_id, food_id, saved_meal_id, quantity, unit, amount_g, raw_or_cooked, food_name, brand, data_quality, source, energy_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg, logged_at";

export function toDiaryEntry(raw: Record<string, unknown>): DiaryEntry {
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    ...(raw as unknown as DiaryEntry),
    quantity: Number(raw.quantity),
    amount_g: n(raw.amount_g),
    energy_kcal: n(raw.energy_kcal),
    protein_g: n(raw.protein_g),
    carbs_g: n(raw.carbs_g),
    fat_g: n(raw.fat_g),
    fibre_g: n(raw.fibre_g),
    sugar_g: n(raw.sugar_g),
    sodium_mg: n(raw.sodium_mg),
  };
}

export interface MealCategory {
  id: string;
  name: string;
  sort_order: number;
  is_default: boolean;
}
