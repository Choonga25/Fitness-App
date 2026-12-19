/**
 * Custom foods and nutrition label entry (PROJECT_SPEC.md §7). Values are
 * converted to per 100 g/ml for storage. Blank values stay blank.
 */
import { z } from "zod";
import { kjToKcal } from "@/lib/domain/units";
import type { NormalisedFood } from "./types";

const optionalAmount = (max: number, label: string) =>
  z.number().min(0, `${label} can't be negative.`).max(max, `${label} looks too high.`).nullable();

export const customFoodSchema = z
  .object({
    mode: z.enum(["custom", "nutrition_label"]),
    name: z.string().trim().min(1, "Give the food a name.").max(200, "Keep the name to 200 characters or less."),
    brand: z.string().trim().max(100).nullable(),
    barcode: z
      .string()
      .trim()
      .regex(/^[0-9]{6,14}$/, "A barcode is 6 to 14 digits.")
      .nullable(),
    basis: z.enum(["per_100g", "per_100ml"]),
    /** Whether the values typed in are per 100 g/ml or per serving. */
    valuesPer: z.enum(["100", "serving"]),
    servingSize: z.number().positive("Serving size must be more than 0.").max(5000).nullable(),
    servingLabel: z.string().trim().max(80).nullable(),
    energyUnit: z.enum(["kcal", "kj"]),
    energy: optionalAmount(40000, "Energy"),
    protein: optionalAmount(1000, "Protein"),
    carbs: optionalAmount(1000, "Carbohydrates"),
    fat: optionalAmount(1000, "Fat"),
    fibre: optionalAmount(1000, "Fibre"),
    sugar: optionalAmount(1000, "Sugar"),
    sodiumMg: optionalAmount(100000, "Sodium"),
    rawOrCooked: z.enum(["raw", "cooked", "as_sold"]).nullable(),
  })
  .superRefine((f, ctx) => {
    if (f.valuesPer === "serving" && !f.servingSize) {
      ctx.addIssue({ code: "custom", path: ["servingSize"], message: "Enter the serving size the values are for." });
    }
    if (f.energy === null) {
      ctx.addIssue({ code: "custom", path: ["energy"], message: "Enter the energy (calories or kilojoules)." });
    }
  });

export type CustomFoodInput = z.infer<typeof customFoodSchema>;

export type CustomFoodResult =
  { ok: true; food: Omit<NormalisedFood, "source_ref" | "source_url" | "countries"> } | { ok: false; error: string };

/** Converts form values to a per-100 g/ml food, checking the result is physically possible. */
export function toStoredFood(input: CustomFoodInput): CustomFoodResult {
  const factor = input.valuesPer === "serving" ? 100 / input.servingSize! : 1;
  const scale = (v: number | null, d = 2) => (v === null ? null : Math.round(v * factor * 10 ** d) / 10 ** d);
  const energyKcal = input.energy === null ? null : input.energyUnit === "kj" ? kjToKcal(input.energy) : input.energy;

  const food = {
    source: input.mode,
    data_quality: "user_entered" as const,
    barcode: input.barcode || null,
    name: input.name,
    brand: input.brand || null,
    basis: input.basis,
    energy_kcal: scale(energyKcal),
    protein_g: scale(input.protein),
    carbs_g: scale(input.carbs),
    fat_g: scale(input.fat),
    fibre_g: scale(input.fibre),
    sugar_g: scale(input.sugar),
    sodium_mg: scale(input.sodiumMg),
    serving_size: input.servingSize,
    serving_label: input.servingLabel || null,
    raw_or_cooked: input.rawOrCooked,
  };

  const per100 = [food.protein_g, food.carbs_g, food.fat_g, food.fibre_g, food.sugar_g];
  if (per100.some((v) => v !== null && v > 100)) {
    return {
      ok: false,
      error:
        input.valuesPer === "serving"
          ? "Those values add up to more than 100 g per 100 g. Check the serving size."
          : "A nutrient can't be more than 100 g per 100 g. Check the values.",
    };
  }
  const grams = (food.protein_g ?? 0) + (food.carbs_g ?? 0) + (food.fat_g ?? 0) + (food.fibre_g ?? 0);
  if (food.basis === "per_100g" && grams > 105) {
    return { ok: false, error: "Protein, carbohydrates, fat and fibre add up to more than 100 g per 100 g." };
  }
  if ((food.energy_kcal ?? 0) > 950) {
    return { ok: false, error: "That's more energy than pure fat has per 100 g. Check the values and units." };
  }
  if (food.sugar_g !== null && food.carbs_g !== null && food.sugar_g > food.carbs_g + 0.5) {
    return { ok: false, error: "Sugar is part of carbohydrates, so it can't be higher." };
  }
  return { ok: true, food };
}
