/**
 * Cardio sessions (PROJECT_SPEC.md §16). Stored in seconds, metres and km/h.
 * Calories are either typed in from a device ("measured") or estimated here,
 * and the two are always labelled apart.
 */
import { z } from "zod";
import { addDays, isIsoDate, startOfWeek, type IsoDate } from "./dates";

export const activityTypes = [
  "incline_walk",
  "running",
  "outdoor_walk",
  "cycling",
  "stair_climber",
  "rowing",
  "swimming",
  "elliptical",
  "custom",
] as const;
export type ActivityType = (typeof activityTypes)[number];

export const activityLabels: Record<ActivityType, string> = {
  incline_walk: "Incline treadmill walk",
  running: "Running",
  outdoor_walk: "Outdoor walk",
  cycling: "Cycling",
  stair_climber: "Stair climber",
  rowing: "Rowing",
  swimming: "Swimming",
  elliptical: "Elliptical",
  custom: "Other",
};

export type CardioField = "distance" | "speed" | "incline" | "resistance";

/** The details that make sense for each activity, in the order they're asked for. */
export const activityFields: Record<ActivityType, CardioField[]> = {
  incline_walk: ["speed", "incline", "distance"],
  running: ["distance", "speed", "incline"],
  outdoor_walk: ["distance"],
  cycling: ["distance", "speed", "resistance"],
  stair_climber: ["resistance"],
  rowing: ["distance", "resistance"],
  swimming: ["distance"],
  elliptical: ["resistance", "incline", "distance"],
  custom: ["distance", "speed", "incline", "resistance"],
};

export const intensities = ["low", "moderate", "high"] as const;
export type Intensity = (typeof intensities)[number];
export const intensityLabels: Record<Intensity, string> = { low: "Easy", moderate: "Moderate", high: "Hard" };

/**
 * Approximate MET values by activity and effort, rounded from the Adult
 * Compendium of Physical Activities. Used only when speed and incline
 * aren't known for walking or running.
 */
export const metTable: Record<ActivityType, Record<Intensity, number>> = {
  incline_walk: { low: 4.5, moderate: 6, high: 8 },
  running: { low: 7, moderate: 9.8, high: 11.5 },
  outdoor_walk: { low: 2.8, moderate: 3.5, high: 5 },
  cycling: { low: 4, moderate: 6.8, high: 10 },
  stair_climber: { low: 5, moderate: 8.8, high: 11 },
  rowing: { low: 4.8, moderate: 7, high: 8.5 },
  swimming: { low: 4.5, moderate: 6, high: 9.8 },
  elliptical: { low: 4, moderate: 5, high: 7 },
  custom: { low: 3.5, moderate: 5, high: 7 },
};

/**
 * MET for treadmill or outdoor walking and running from speed and incline,
 * using the ACSM metabolic equations (walking below 8 km/h, running above).
 */
export function acsmMet(speedKmh: number, inclinePercent: number): number {
  const mPerMin = (speedKmh * 1000) / 60;
  const grade = Math.max(0, inclinePercent) / 100;
  const vo2 = speedKmh < 8 ? 0.1 * mPerMin + 1.8 * mPerMin * grade + 3.5 : 0.2 * mPerMin + 0.9 * mPerMin * grade + 3.5;
  return vo2 / 3.5;
}

export interface EstimateInput {
  activity: ActivityType;
  durationSeconds: number;
  weightKg: number | null;
  intensity: Intensity | null;
  speedKmh?: number | null;
  inclinePercent?: number | null;
}

/**
 * Estimated calories burned by the exercise itself: (MET − 1) × weight ×
 * hours. Resting calories are taken out because they're already in your
 * daily energy needs. null without a body weight to work from.
 */
export function estimateCalories(input: EstimateInput): number | null {
  const { activity, durationSeconds, weightKg, intensity, speedKmh, inclinePercent } = input;
  if (!weightKg || weightKg <= 0 || durationSeconds <= 0) return null;
  const walkOrRun = activity === "incline_walk" || activity === "running" || activity === "outdoor_walk";
  const met =
    walkOrRun && speedKmh && speedKmh > 0
      ? acsmMet(speedKmh, inclinePercent ?? 0)
      : metTable[activity][intensity ?? "moderate"];
  return Math.round(Math.max(0, met - 1) * weightKg * (durationSeconds / 3600));
}

/** Average speed from distance and time, in km/h. */
export function speedFrom(distanceM: number | null, durationSeconds: number): number | null {
  if (!distanceM || durationSeconds <= 0) return null;
  return Math.round((distanceM / 1000 / (durationSeconds / 3600)) * 10) / 10;
}

export interface CardioSession {
  id: string;
  session_date: IsoDate;
  activity_type: ActivityType;
  custom_activity_name: string | null;
  duration_seconds: number;
  distance_m: number | null;
  avg_speed_kmh: number | null;
  incline_percent: number | null;
  resistance_level: number | null;
  avg_heart_rate: number | null;
  max_heart_rate: number | null;
  calories_kcal: number | null;
  calories_source: "measured" | "estimated" | "none";
  intensity: Intensity | null;
  notes: string | null;
}

export const activityName = (s: Pick<CardioSession, "activity_type" | "custom_activity_name">) =>
  s.activity_type === "custom" && s.custom_activity_name ? s.custom_activity_name : activityLabels[s.activity_type];

export interface CardioTotals {
  sessions: number;
  minutes: number;
  distanceM: number;
  /** Calories, and whether any of them are estimates. */
  calories: number;
  estimated: boolean;
  measured: boolean;
}

export function totals(sessions: readonly CardioSession[]): CardioTotals {
  return {
    sessions: sessions.length,
    minutes: Math.round(sessions.reduce((t, s) => t + s.duration_seconds, 0) / 60),
    distanceM: sessions.reduce((t, s) => t + (s.distance_m ?? 0), 0),
    calories: Math.round(sessions.reduce((t, s) => t + (s.calories_kcal ?? 0), 0)),
    estimated: sessions.some((s) => s.calories_source === "estimated" && s.calories_kcal !== null),
    measured: sessions.some((s) => s.calories_source === "measured" && s.calories_kcal !== null),
  };
}

export interface WeekBar extends CardioTotals {
  start: IsoDate;
  end: IsoDate;
}

/** Totals for each of the last `weeks` weeks up to today, oldest first. */
export function weeklyBars(
  sessions: readonly CardioSession[],
  today: IsoDate,
  weekStartsOn = 1,
  weeks = 12,
): WeekBar[] {
  const thisWeek = startOfWeek(today, weekStartsOn);
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(thisWeek, -7 * (weeks - 1 - i));
    const end = addDays(start, 6);
    return { start, end, ...totals(sessions.filter((s) => s.session_date >= start && s.session_date <= end)) };
  });
}

/**
 * Today's food target with exercise calories added, only when the owner has
 * switched that setting on (§16). Otherwise the target is unchanged.
 */
export function targetWithExercise<T extends { calories_kcal: number }>(
  target: T | null,
  exerciseKcal: number,
  enabled: boolean,
): (T & { exercise_kcal: number }) | null {
  if (!target) return null;
  const add = enabled ? Math.max(0, Math.round(exerciseKcal)) : 0;
  return { ...target, calories_kcal: target.calories_kcal + add, exercise_kcal: add };
}

const optionalNumber = (min: number, max: number) => z.number().min(min).max(max).nullable();

export const cardioInputSchema = z
  .object({
    id: z.uuid().nullable(),
    session_date: z.string().refine(isIsoDate, "Enter a valid date."),
    activity_type: z.enum(activityTypes),
    custom_activity_name: z.string().trim().max(80).nullable(),
    duration_seconds: z
      .number({ error: "Enter how long it took." })
      .int()
      .min(60, "Enter at least 1 minute.")
      .max(86400, "Enter less than 24 hours."),
    distance_m: optionalNumber(0, 1_000_000),
    avg_speed_kmh: optionalNumber(0, 100),
    incline_percent: optionalNumber(-10, 40),
    resistance_level: optionalNumber(0, 100),
    avg_heart_rate: z.number().int().min(20).max(250).nullable(),
    max_heart_rate: z.number().int().min(20).max(250).nullable(),
    calories_kcal: optionalNumber(0, 20000),
    calories_source: z.enum(["measured", "estimated", "none"]),
    intensity: z.enum(intensities).nullable(),
    notes: z.string().trim().max(500).nullable(),
  })
  .refine((v) => v.activity_type !== "custom" || !!v.custom_activity_name, {
    message: "Name the activity.",
    path: ["custom_activity_name"],
  })
  .refine((v) => (v.calories_kcal === null) === (v.calories_source === "none"), {
    message: "Calories need to be marked measured or estimated.",
    path: ["calories_source"],
  })
  .refine((v) => !v.avg_heart_rate || !v.max_heart_rate || v.max_heart_rate >= v.avg_heart_rate, {
    message: "Maximum heart rate can't be below the average.",
    path: ["max_heart_rate"],
  });
export type CardioInput = z.infer<typeof cardioInputSchema>;
