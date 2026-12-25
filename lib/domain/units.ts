/**
 * Unit conversions and display (PROJECT_SPEC.md §4). Values are stored in
 * metric (kg, cm, km, ml, kcal) and converted only for display.
 */

export const KJ_PER_KCAL = 4.184;
const LB_PER_KG = 2.204_622_621_8;
const CM_PER_IN = 2.54;
const KM_PER_MI = 1.609_344;
const ML_PER_FL_OZ = 29.573_529_562_5;

export type EnergyUnit = "kcal" | "kj";
export type WeightUnit = "kg" | "lb";
export type LengthUnit = "cm" | "in";
export type DistanceUnit = "km" | "mi";

export const kcalToKj = (kcal: number) => kcal * KJ_PER_KCAL;
export const kjToKcal = (kj: number) => kj / KJ_PER_KCAL;
export const kgToLb = (kg: number) => kg * LB_PER_KG;
export const lbToKg = (lb: number) => lb / LB_PER_KG;
export const cmToIn = (cm: number) => cm / CM_PER_IN;
export const inToCm = (inches: number) => inches * CM_PER_IN;
export const kmToMi = (km: number) => km / KM_PER_MI;
export const miToKm = (mi: number) => mi * KM_PER_MI;
export const mlToFlOz = (ml: number) => ml / ML_PER_FL_OZ;

export function round(value: number, decimals = 0): number {
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}

const numberFormat = (locale: string, decimals: number) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: decimals, minimumFractionDigits: 0 });

/** Formats energy stored in kcal, e.g. "2,150 kcal" or "8,996 kJ". */
export function formatEnergy(kcal: number, unit: EnergyUnit = "kcal", locale = "en-AU"): string {
  const value = unit === "kj" ? kcalToKj(kcal) : kcal;
  return `${numberFormat(locale, 0).format(round(value))} ${unit === "kj" ? "kJ" : "kcal"}`;
}

/** kcal with kilojoules alongside, e.g. "2,150 kcal (8,996 kJ)" (§4 optional kJ display). */
export function formatEnergyWithKj(kcal: number, locale = "en-AU"): string {
  return `${formatEnergy(kcal, "kcal", locale)} (${formatEnergy(kcal, "kj", locale)})`;
}

export function formatWeight(kg: number, unit: WeightUnit = "kg", locale = "en-AU"): string {
  const value = unit === "lb" ? kgToLb(kg) : kg;
  return `${numberFormat(locale, 1).format(round(value, 1))} ${unit}`;
}

export function formatCurrency(amount: number, currency = "AUD", locale = "en-AU"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
}

/** Formats a length stored in cm, e.g. "84.5 cm" or "33.3 in". */
export function formatLength(cm: number, unit: LengthUnit = "cm", locale = "en-AU"): string {
  const value = unit === "in" ? cmToIn(cm) : cm;
  return `${numberFormat(locale, 1).format(round(value, 1))} ${unit}`;
}
