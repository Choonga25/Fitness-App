import { z } from "zod";
import { layoutSchema } from "@/lib/domain/dashboard";
import { kgToLb, lbToKg } from "@/lib/domain/units";

/** Mirrors public.user_preferences (supabase/migrations/..._foundation.sql). */
export const preferencesSchema = z.object({
  locale: z.string(),
  timezone: z.string(),
  currency: z.string(),
  date_format: z.enum(["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]),
  week_starts_on: z.number().int().min(0).max(6),
  weight_unit: z.enum(["kg", "lb"]),
  length_unit: z.enum(["cm", "in"]),
  distance_unit: z.enum(["km", "mi"]),
  volume_unit: z.enum(["ml", "fl_oz"]),
  energy_unit: z.enum(["kcal", "kj"]),
  show_kilojoules: z.boolean(),
  theme: z.enum(["system", "light", "dark"]),
  privacy_mode: z.boolean(),
  hidden_categories: z.array(z.string()),
  deduct_exercise_calories: z.boolean(),
  /** How much the quick weight buttons change a set by, in kg (§14). */
  weight_step_kg: z.coerce.number().min(0.25).max(25).catch(2.5),
  /** Card order and visibility; cleaned up by resolveLayout before use. */
  dashboard_layout: layoutSchema.catch([]),
});

export type Preferences = z.infer<typeof preferencesSchema>;

export const defaultPreferences: Preferences = {
  locale: "en-AU",
  timezone: "Australia/Sydney",
  currency: "AUD",
  date_format: "DD/MM/YYYY",
  week_starts_on: 1,
  weight_unit: "kg",
  length_unit: "cm",
  distance_unit: "km",
  volume_unit: "ml",
  energy_unit: "kcal",
  show_kilojoules: false,
  theme: "system",
  privacy_mode: false,
  hidden_categories: [],
  deduct_exercise_calories: false,
  dashboard_layout: [],
  weight_step_kg: 2.5,
};

export const preferenceColumns = Object.keys(defaultPreferences).join(",");

/** Time zones offered in settings. Australian zones first (§4). */
export const timezoneOptions = [
  "Australia/Sydney",
  "Australia/Melbourne",
  "Australia/Brisbane",
  "Australia/Adelaide",
  "Australia/Darwin",
  "Australia/Perth",
  "Australia/Hobart",
  "Pacific/Auckland",
  "UTC",
] as const;

/** Choices for the quick weight step, in the owner's unit, stored in kg (§4, §14). */
export function weightStepOptions(unit: "kg" | "lb", current: number): { value: string; label: string }[] {
  const options =
    unit === "lb"
      ? [1, 2.5, 5, 10].map((lb) => ({ value: String(Math.round(lbToKg(lb) * 100) / 100), label: `${lb} lb` }))
      : [0.5, 1, 1.25, 2, 2.5, 5].map((kg) => ({ value: String(kg), label: `${kg} kg` }));
  if (!options.some((o) => o.value === String(current)))
    options.unshift({
      value: String(current),
      label: unit === "lb" ? `${Math.round(kgToLb(current) * 10) / 10} lb` : `${current} kg`,
    });
  return options;
}
