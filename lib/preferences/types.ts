import { z } from "zod";
import { layoutSchema } from "@/lib/domain/dashboard";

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
