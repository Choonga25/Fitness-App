import { z } from "zod";
import { calculatorInputSchema, type CalculatorInput, type SafetyFlag } from "@/lib/domain/energy";

/** A saved row of public.nutrition_targets, as the app reads it. */
export interface NutritionTargetRow {
  id: string;
  effective_from: string;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  method: "manual" | "mifflin_st_jeor" | "katch_mcardle";
  calculation_inputs: (CalculatorInput & { bmr: number; tdee: number }) | null;
  manual_overrides: string[];
  safety_flags: SafetyFlag[];
  notes: string | null;
  created_at: string;
}

export const NUTRITION_TARGET_COLUMNS =
  "id, effective_from, calories_kcal, protein_g, carbs_g, fat_g, method, calculation_inputs, manual_overrides, safety_flags, notes, created_at";

export const saveTargetsSchema = z.object({
  effectiveFrom: z.iso.date("Choose a valid start date."),
  targets: z.object({
    caloriesKcal: z
      .number()
      .int()
      .min(500, "Calories must be at least 500.")
      .max(10000, "Calories must be 10,000 or less."),
    proteinG: z.number().min(0).max(1000, "Protein must be 1,000 g or less."),
    carbsG: z.number().min(0).max(2000, "Carbohydrates must be 2,000 g or less."),
    fatG: z.number().min(0).max(1000, "Fat must be 1,000 g or less."),
  }),
  calculator: calculatorInputSchema.nullable(),
  notes: z.string().trim().max(500, "Notes must be 500 characters or less.").optional(),
});

export type SaveTargetsInput = z.infer<typeof saveTargetsSchema>;
