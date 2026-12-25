/**
 * Body weight, measurements and composition (PROJECT_SPEC.md §19).
 * Stored in kg, cm and percent. Missing readings stay missing: nothing here
 * fills in days without a reading, and estimates are always marked.
 */
import { z } from "zod";
import { addDays, daysBetween, isIsoDate, type IsoDate } from "./dates";
import { inToCm, lbToKg, type LengthUnit, type WeightUnit } from "./units";

export const measurementTypes = [
  "body_weight",
  "body_fat_percent",
  "waist",
  "chest",
  "shoulders",
  "upper_arm",
  "forearm",
  "hips",
  "thigh",
  "calf",
  "neck",
] as const;
export type MeasurementType = (typeof measurementTypes)[number];
export type Side = "left" | "right" | "none";

/** Tape measurements, in the order they're entered. */
export const circumferenceTypes = [
  "neck",
  "shoulders",
  "chest",
  "upper_arm",
  "forearm",
  "waist",
  "hips",
  "thigh",
  "calf",
] as const satisfies readonly MeasurementType[];
export type CircumferenceType = (typeof circumferenceTypes)[number];

export const measurementLabels: Record<MeasurementType, string> = {
  body_weight: "Body weight",
  body_fat_percent: "Body fat",
  waist: "Waist",
  chest: "Chest",
  shoulders: "Shoulders",
  upper_arm: "Upper arm",
  forearm: "Forearm",
  hips: "Hips",
  thigh: "Thigh",
  calf: "Calf",
  neck: "Neck",
};

/** Limbs are measured left and right (§19). */
export const sidedTypes: readonly MeasurementType[] = ["upper_arm", "forearm", "thigh", "calf"];
export const isSided = (t: MeasurementType) => sidedTypes.includes(t);

export const unitFor = (t: MeasurementType): "kg" | "percent" | "cm" =>
  t === "body_weight" ? "kg" : t === "body_fat_percent" ? "percent" : "cm";

/** How a body fat reading was taken. Anything but a typed-in device reading is an estimate. */
export const bodyFatMethods = ["scale", "dexa", "calipers", "navy_tape", "other"] as const;
export type BodyFatMethod = (typeof bodyFatMethods)[number];
export const bodyFatMethodLabels: Record<BodyFatMethod, string> = {
  scale: "Smart scale",
  dexa: "DEXA scan",
  calipers: "Skinfold calipers",
  navy_tape: "Tape estimate (US Navy method)",
  other: "Other",
};

export interface Measurement {
  id: string;
  measured_on: IsoDate;
  measurement_type: MeasurementType;
  side: Side;
  value: number;
  is_estimate: boolean;
  method: string | null;
  notes: string | null;
  created_at: string;
}

export interface Reading {
  date: IsoDate;
  value: number;
}

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** One value per day: the mean of that day's readings, oldest first. */
export function dailyValues(readings: readonly Reading[]): Reading[] {
  const byDay = new Map<IsoDate, number[]>();
  for (const r of readings) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r.value]);
  return [...byDay]
    .map(([date, values]) => ({ date, value: mean(values)! }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Average of the daily values in the seven days ending on `end`, or null without any. */
export function sevenDayAverage(daily: readonly Reading[], end: IsoDate): number | null {
  const from = addDays(end, -6);
  return mean(daily.filter((r) => r.date >= from && r.date <= end).map((r) => r.value));
}

export interface WeightSummary {
  latest: Reading | null;
  average7: number | null;
  /** This week's 7-day average minus last week's. */
  weekChange: number | null;
  /** This week's 7-day average minus the 7-day average four weeks earlier. */
  monthChange: number | null;
}

/**
 * Latest weigh-in and changes worked out from 7-day averages, so one heavy or
 * light morning doesn't swing the result (owner's Phase 4 answer).
 */
export function weightSummary(readings: readonly Reading[], today: IsoDate): WeightSummary {
  const daily = dailyValues(readings.filter((r) => r.date <= today));
  const avg = sevenDayAverage(daily, today);
  const lastWeek = sevenDayAverage(daily, addDays(today, -7));
  const monthAgo = sevenDayAverage(daily, addDays(today, -28));
  const latest = [...readings]
    .filter((r) => r.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  return {
    latest: latest ?? null,
    average7: avg,
    weekChange: avg !== null && lastWeek !== null ? avg - lastWeek : null,
    monthChange: avg !== null && monthAgo !== null ? avg - monthAgo : null,
  };
}

export interface ChartPoint {
  date: IsoDate;
  /** Days since the first point, for an honest time axis. */
  day: number;
  value: number | null;
  average: number | null;
}

/**
 * Chart rows for a range: each day with a reading, plus the 7-day average on
 * every day it can be worked out. A day the average can't be worked out
 * for gets a gap marker so the line breaks instead of bridging the gap.
 */
export function weightChart(readings: readonly Reading[], from: IsoDate | null, to: IsoDate): ChartPoint[] {
  const daily = dailyValues(readings.filter((r) => r.date <= to));
  if (!daily.length) return [];
  const start = from ?? daily[0].date;
  const inRange = daily.filter((r) => r.date >= start);
  if (!inRange.length) return [];
  const first = inRange[0].date;
  const values = new Map(inRange.map((r) => [r.date, r.value]));
  const rows: ChartPoint[] = [];
  for (let d = first; d <= to; d = addDays(d, 1)) {
    const value = values.get(d) ?? null;
    const average = sevenDayAverage(daily, d);
    if (value !== null || average !== null || rows.at(-1)?.average !== null)
      rows.push({ date: d, day: daysBetween(first, d), value, average });
  }
  // Drop trailing gap markers.
  while (rows.length && rows.at(-1)!.value === null && rows.at(-1)!.average === null) rows.pop();
  return rows;
}

/**
 * Points for a measurement chart. Readings further apart than `maxGapDays`
 * get a gap marker between them so the line isn't drawn across the gap.
 */
export function withGaps(readings: readonly Reading[], maxGapDays = 21): { date: IsoDate; value: number | null }[] {
  const daily = dailyValues(readings);
  const out: { date: IsoDate; value: number | null }[] = [];
  daily.forEach((r, i) => {
    if (i > 0 && daysBetween(daily[i - 1].date, r.date) > maxGapDays)
      out.push({ date: addDays(daily[i - 1].date, 1), value: null });
    out.push(r);
  });
  return out;
}

export interface Composition {
  weightKg: number;
  bodyFatPercent: number;
  leanKg: number;
  fatKg: number;
  /** Date of the body fat reading used. */
  date: IsoDate;
}

/**
 * Estimated fat mass and lean mass from a body fat reading and a weigh-in
 * within a week of it (§19). Always shown as an estimate.
 */
export function composition(weights: readonly Reading[], bodyFats: readonly Reading[]): Composition | null {
  const fat = [...bodyFats].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (!fat) return null;
  const near = weights
    .filter((w) => Math.abs(daysBetween(w.date, fat.date)) <= 7)
    .sort((a, b) => Math.abs(daysBetween(a.date, fat.date)) - Math.abs(daysBetween(b.date, fat.date)))[0];
  if (!near) return null;
  const fatKg = (near.value * fat.value) / 100;
  return { weightKg: near.value, bodyFatPercent: fat.value, fatKg, leanKg: near.value - fatKg, date: fat.date };
}

/**
 * US Navy circumference estimate of body fat %, in cm. Men use waist and
 * neck; women also need hips. Returns null when the inputs can't give an
 * answer (for example a waist not larger than the neck).
 */
export function navyBodyFat(input: {
  sex: "male" | "female";
  heightCm: number;
  waistCm: number;
  neckCm: number;
  hipsCm?: number | null;
}): number | null {
  const { sex, heightCm, waistCm, neckCm, hipsCm } = input;
  if (heightCm <= 0 || waistCm <= 0 || neckCm <= 0) return null;
  let bf: number;
  if (sex === "male") {
    if (waistCm - neckCm <= 0) return null;
    bf = 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (!hipsCm || waistCm + hipsCm - neckCm <= 0) return null;
    bf = 495 / (1.29579 - 0.35004 * Math.log10(waistCm + hipsCm - neckCm) + 0.221 * Math.log10(heightCm)) - 450;
  }
  if (!Number.isFinite(bf) || bf < 2 || bf > 75) return null;
  return Math.round(bf * 10) / 10;
}

/** Latest value for each measurement and side, with the change from the reading before it. */
export function latestBy(rows: readonly Measurement[]) {
  const groups = new Map<string, Measurement[]>();
  for (const r of rows) {
    const k = `${r.measurement_type}|${r.side}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()]
    .map((g) => {
      const sorted = [...g].sort(
        (a, b) => a.measured_on.localeCompare(b.measured_on) || a.created_at.localeCompare(b.created_at),
      );
      const latest = sorted.at(-1)!;
      const previous = sorted.length > 1 ? sorted.at(-2)! : null;
      return { latest, previous, change: previous ? latest.value - previous.value : null };
    })
    .sort(
      (a, b) =>
        measurementTypes.indexOf(a.latest.measurement_type) - measurementTypes.indexOf(b.latest.measurement_type) ||
        a.latest.side.localeCompare(b.latest.side),
    );
}

/** Converts a value typed in the owner's units to what's stored. */
export function toStored(type: MeasurementType, value: number, units: { weight: WeightUnit; length: LengthUnit }) {
  const u = unitFor(type);
  if (u === "kg") return units.weight === "lb" ? lbToKg(value) : value;
  if (u === "cm") return units.length === "in" ? inToCm(value) : value;
  return value;
}

const value = z.number().positive().max(1000);
export const measurementEntrySchema = z
  .object({
    measurement_type: z.enum(measurementTypes),
    side: z.enum(["left", "right", "none"]),
    value,
    is_estimate: z.boolean(),
    method: z.enum(bodyFatMethods).nullable(),
  })
  .refine((v) => (isSided(v.measurement_type) ? v.side !== "none" : v.side === "none"), {
    message: "Choose left or right for limb measurements.",
  })
  .refine((v) => v.measurement_type !== "body_weight" || (v.value >= 20 && v.value <= 400), {
    message: "Enter a body weight between 20 and 400 kg.",
  })
  .refine((v) => v.measurement_type !== "body_fat_percent" || (v.value >= 2 && v.value <= 75), {
    message: "Enter a body fat between 2% and 75%.",
  })
  .refine(
    (v) => unitFor(v.measurement_type) !== "cm" || (v.value >= 5 && v.value <= 300),
    "Enter a measurement between 5 and 300 cm.",
  );

export const measurementBatchSchema = z.object({
  measured_on: z.string().refine(isIsoDate, "Enter a valid date."),
  notes: z.string().trim().max(500).nullable(),
  entries: z.array(measurementEntrySchema).min(1, "Enter at least one measurement.").max(30),
});
export type MeasurementBatch = z.infer<typeof measurementBatchSchema>;
