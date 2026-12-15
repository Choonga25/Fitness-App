/**
 * Calorie requirement calculations (PROJECT_SPEC.md §8).
 *
 * Every figure here is an estimate. The app shows them as estimates, lets the
 * owner override every target, and never changes saved targets on its own.
 */
import { z } from "zod";

export type Sex = "male" | "female";
export type FitnessGoal = "fat_loss" | "maintenance" | "muscle_gain" | "recomposition";
export type BmrMethod = "mifflin_st_jeor" | "katch_mcardle";

/** Energy in one kilogram of body weight change, used only for rough projections. */
export const KCAL_PER_KG_BODY_WEIGHT = 7700;

export const activityLevels = [
  { id: "sedentary", label: "Sedentary", multiplier: 1.2, help: "Desk job, little walking, no training" },
  { id: "light", label: "Lightly active", multiplier: 1.375, help: "Training 1–3 days a week or a lot of walking" },
  { id: "moderate", label: "Moderately active", multiplier: 1.55, help: "Training 3–5 days a week" },
  { id: "very", label: "Very active", multiplier: 1.725, help: "Hard training 6–7 days a week" },
  { id: "extra", label: "Extremely active", multiplier: 1.9, help: "Physical job plus hard daily training" },
] as const;

export type ActivityLevel = (typeof activityLevels)[number]["id"];

export const goalSettings: Record<FitnessGoal, { label: string; defaultAdjustmentPercent: number }> = {
  fat_loss: { label: "Fat loss", defaultAdjustmentPercent: -20 },
  maintenance: { label: "Maintenance", defaultAdjustmentPercent: 0 },
  muscle_gain: { label: "Muscle gain", defaultAdjustmentPercent: 10 },
  recomposition: { label: "Body recomposition", defaultAdjustmentPercent: -5 },
};

/** Starting points for suggested macros. All can be changed by the owner. */
export const macroDefaults = {
  proteinGPerKg: 2.0,
  fatPercentOfCalories: 25,
  minFatGPerKg: 0.6,
} as const;

/** Lowest daily intake that isn't flagged, by sex used for the calculation. */
export const minimumCalories: Record<Sex, number> = { male: 1500, female: 1200 };

export const calculatorInputSchema = z.object({
  age: z.number().int().min(16, "Age must be 16 or over.").max(100, "Age must be 100 or under."),
  sex: z.enum(["male", "female"]),
  heightCm: z.number().min(120, "Height must be at least 120 cm.").max(230, "Height must be 230 cm or less."),
  weightKg: z.number().min(35, "Weight must be at least 35 kg.").max(300, "Weight must be 300 kg or less."),
  bodyFatPercent: z
    .number()
    .min(3, "Body fat must be at least 3%.")
    .max(60, "Body fat must be 60% or less.")
    .nullable(),
  activityLevel: z.enum(["sedentary", "light", "moderate", "very", "extra"]),
  trainingDaysPerWeek: z.number().int().min(0).max(7),
  goal: z.enum(["fat_loss", "maintenance", "muscle_gain", "recomposition"]),
  adjustmentPercent: z
    .number()
    .min(-35, "A deficit larger than 35% isn't supported.")
    .max(25, "A surplus larger than 25% isn't supported."),
  proteinGPerKg: z.number().min(0.8).max(3.5),
  fatPercentOfCalories: z.number().min(15).max(45),
  bmrMethod: z.enum(["mifflin_st_jeor", "katch_mcardle"]),
});

export type CalculatorInput = z.infer<typeof calculatorInputSchema>;

export function ageOn(dateOfBirth: string, today: string): number {
  const [by, bm, bd] = dateOfBirth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

/** Mifflin-St Jeor (1990): 10 × kg + 6.25 × cm − 5 × age + 5 (male) or − 161 (female). */
export function bmrMifflinStJeor(p: { sex: Sex; weightKg: number; heightCm: number; age: number }): number {
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === "male" ? 5 : -161);
}

/** Katch-McArdle: 370 + 21.6 × lean body mass (kg). Needs a body fat estimate. */
export function bmrKatchMcArdle(p: { weightKg: number; bodyFatPercent: number }): number {
  return 370 + 21.6 * leanBodyMassKg(p.weightKg, p.bodyFatPercent);
}

export function leanBodyMassKg(weightKg: number, bodyFatPercent: number): number {
  return weightKg * (1 - bodyFatPercent / 100);
}

export function activityMultiplier(level: ActivityLevel): number {
  return activityLevels.find((a) => a.id === level)!.multiplier;
}

/** Activity level suggested from training days, as a starting point only. */
export function suggestedActivityLevel(trainingDaysPerWeek: number): ActivityLevel {
  if (trainingDaysPerWeek <= 0) return "sedentary";
  if (trainingDaysPerWeek <= 2) return "light";
  if (trainingDaysPerWeek <= 5) return "moderate";
  return "very";
}

export type SafetyFlag =
  "below_bmr" | "below_minimum" | "fast_loss" | "fast_gain" | "macros_exceed_calories" | "low_fat";

export const safetyMessages: Record<SafetyFlag, string> = {
  below_bmr: "This is below your estimated BMR. Very low intakes are hard to sustain and can cost muscle.",
  below_minimum: "This is below the minimum usually advised without medical supervision.",
  fast_loss: "This would mean losing more than 1% of body weight a week, which risks muscle loss.",
  fast_gain: "This surplus is large and likely to add more fat than muscle.",
  macros_exceed_calories: "Protein and fat alone add up to more than the calorie target.",
  low_fat: "Fat is below 0.6 g per kg, which can affect hormones and wellbeing.",
};

export interface Targets {
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface CalculatorResult {
  method: BmrMethod;
  bmr: number;
  tdee: number;
  maintenance: number;
  suggested: Targets;
  /** Rough weekly weight change at the suggested intake, in kg. An estimate only. */
  projectedWeeklyChangeKg: number;
  flags: SafetyFlag[];
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** Macros for a calorie target: protein by body weight, fat by share of calories, carbohydrates the rest. */
export function macrosFor(
  caloriesKcal: number,
  weightKg: number,
  opts: { proteinGPerKg: number; fatPercentOfCalories: number },
): Targets {
  const proteinG = Math.round(weightKg * opts.proteinGPerKg);
  const fatG = Math.round(
    Math.max((caloriesKcal * opts.fatPercentOfCalories) / 100 / 9, weightKg * macroDefaults.minFatGPerKg),
  );
  const carbsG = Math.max(0, Math.round((caloriesKcal - proteinG * 4 - fatG * 9) / 4));
  return { caloriesKcal, proteinG, carbsG, fatG };
}

/** Calories implied by macros (4/4/9 kcal per gram). */
export function caloriesFromMacros(t: Pick<Targets, "proteinG" | "carbsG" | "fatG">): number {
  return t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9;
}

/**
 * Warnings for a set of targets. They inform and never block (§8). Checks that
 * need a calculation (BMR, TDEE, body weight) are skipped when it isn't known,
 * for example when targets are typed in by hand.
 */
export function safetyFlags(
  targets: Targets,
  context: { sex?: Sex | null; bmr?: number | null; tdee?: number | null; weightKg?: number | null },
): SafetyFlag[] {
  const { sex, bmr, tdee, weightKg } = context;
  const flags: SafetyFlag[] = [];
  if (bmr && targets.caloriesKcal < bmr) flags.push("below_bmr");
  if (targets.caloriesKcal < minimumCalories[sex ?? "female"]) flags.push("below_minimum");
  if (tdee && weightKg && weeklyChangeKg(targets.caloriesKcal, tdee) < -0.01 * weightKg) flags.push("fast_loss");
  if (tdee && targets.caloriesKcal > tdee * 1.2) flags.push("fast_gain");
  if (targets.proteinG * 4 + targets.fatG * 9 > targets.caloriesKcal) flags.push("macros_exceed_calories");
  if (weightKg && targets.fatG < weightKg * macroDefaults.minFatGPerKg - 0.5) flags.push("low_fat");
  return flags;
}

export const targetFields = ["caloriesKcal", "proteinG", "carbsG", "fatG"] as const;
export type TargetField = (typeof targetFields)[number];

/**
 * The suggestion to compare against once a calorie target is chosen: macros
 * follow the chosen calories, so changing only calories isn't counted as
 * changing protein, carbohydrates and fat too.
 */
export function suggestionFor(input: CalculatorInput, result: CalculatorResult, caloriesKcal: number): Targets {
  return { ...macrosFor(caloriesKcal, input.weightKg, input), caloriesKcal: result.suggested.caloriesKcal };
}

/** Which chosen targets differ from the suggestion, recorded as manual overrides. */
export function overriddenFields(suggested: Targets | null, chosen: Targets): TargetField[] {
  if (!suggested) return [...targetFields];
  return targetFields.filter((f) => Math.round(chosen[f]) !== Math.round(suggested[f]));
}

/** The target in force on a date: the latest one that started on or before it. */
export function activeTargetOn<T extends { effective_from: string }>(targets: readonly T[], date: string): T | null {
  let best: T | null = null;
  for (const t of targets) {
    if (t.effective_from <= date && (!best || t.effective_from > best.effective_from)) best = t;
  }
  return best;
}

export function weeklyChangeKg(intakeKcal: number, tdee: number): number {
  return ((intakeKcal - tdee) * 7) / KCAL_PER_KG_BODY_WEIGHT;
}

export function calculate(input: CalculatorInput): CalculatorResult {
  const method: BmrMethod =
    input.bmrMethod === "katch_mcardle" && input.bodyFatPercent !== null ? "katch_mcardle" : "mifflin_st_jeor";
  const bmrRaw =
    method === "katch_mcardle"
      ? bmrKatchMcArdle({ weightKg: input.weightKg, bodyFatPercent: input.bodyFatPercent! })
      : bmrMifflinStJeor(input);
  const bmr = Math.round(bmrRaw);
  const tdee = Math.round(bmrRaw * activityMultiplier(input.activityLevel));
  const caloriesKcal = roundTo(tdee * (1 + input.adjustmentPercent / 100), 10);
  const suggested = macrosFor(caloriesKcal, input.weightKg, input);
  return {
    method,
    bmr,
    tdee,
    maintenance: roundTo(tdee, 10),
    suggested,
    projectedWeeklyChangeKg: Math.round(weeklyChangeKg(caloriesKcal, tdee) * 100) / 100,
    flags: safetyFlags(suggested, { sex: input.sex, bmr, tdee, weightKg: input.weightKg }),
  };
}
