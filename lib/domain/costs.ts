/**
 * Grocery cost estimates (PROJECT_SPEC.md §11).
 *
 * Every cost here is an estimate built from prices the owner (or the starter
 * data) recorded. Two costs are kept apart, as §11 asks: the cost of what you
 * actually eat, and the cost of buying whole supermarket packs.
 */
import { gramsFor, type IngredientUnit } from "./recipes";

export type PackUnit = "g" | "ml" | "each";
export type UnitPriceBasis = "per_kg" | "per_l" | "each";

/** One product's latest price, ready to compare. */
export interface PriceOption {
  productId: string;
  foodId: string;
  supermarketId: string;
  supermarketName: string;
  productName: string;
  packSize: number;
  packUnit: PackUnit;
  priceAud: number;
  source: string;
  isEstimate: boolean;
  recordedOn: string;
  /** Entered by this user (as opposed to shared starter data). */
  mine: boolean;
}

/** The food details a cost needs to turn a recipe amount into pack units. */
export interface CostFood {
  id: string;
  name: string;
  density_g_per_ml: number | null;
  each_g: number | null;
}

export const DAYS_PER_MONTH = 30.44;

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Price per kilogram, litre or item. */
export function unitPrice(
  priceAud: number,
  packSize: number,
  packUnit: PackUnit,
): { aud: number; basis: UnitPriceBasis } {
  if (packUnit === "each") return { aud: round(priceAud / packSize, 4), basis: "each" };
  return { aud: round((priceAud / packSize) * 1000, 4), basis: packUnit === "g" ? "per_kg" : "per_l" };
}

export const unitPriceLabel: Record<UnitPriceBasis, string> = { per_kg: "per kg", per_l: "per L", each: "each" };

/**
 * The price to use for a food. Your own prices always beat starter estimates.
 * Among your own, a preferred supermarket wins (in the order you chose), then
 * the most recently recorded price. Returns null when there is no price.
 */
export function choosePrice(options: PriceOption[], preferredSupermarketIds: string[] = []): PriceOption | null {
  if (!options.length) return null;
  const rank = (o: PriceOption) => {
    const i = preferredSupermarketIds.indexOf(o.supermarketId);
    return i === -1 ? preferredSupermarketIds.length : i;
  };
  return [...options].sort(
    (a, b) =>
      Number(b.mine) - Number(a.mine) ||
      rank(a) - rank(b) ||
      b.recordedOn.localeCompare(a.recordedOn) ||
      a.priceAud - b.priceAud,
  )[0];
}

/**
 * Supermarket comparison for one food: the cheapest unit price you've
 * recorded at each store. Only shown when there are prices for two or more
 * real stores (§11 "where reliable data is available").
 */
export function compareSupermarkets(
  options: PriceOption[],
): { supermarketId: string; supermarketName: string; option: PriceOption; unitAud: number }[] {
  const best = new Map<string, { option: PriceOption; unitAud: number }>();
  for (const o of options.filter((x) => x.mine)) {
    const unitAud = unitPrice(o.priceAud, o.packSize, o.packUnit).aud;
    const cur = best.get(o.supermarketId);
    if (
      !cur ||
      o.recordedOn > cur.option.recordedOn ||
      (o.recordedOn === cur.option.recordedOn && unitAud < cur.unitAud)
    )
      best.set(o.supermarketId, { option: o, unitAud });
  }
  if (best.size < 2) return [];
  return [...best.entries()]
    .map(([supermarketId, v]) => ({ supermarketId, supermarketName: v.option.supermarketName, ...v }))
    .sort((a, b) => a.unitAud - b.unitAud);
}

/** A recipe amount in the pack's unit (grams, millilitres or items), or null if it can't be converted. */
export function amountInPackUnit(
  food: CostFood,
  quantity: number,
  unit: IngredientUnit,
  packUnit: PackUnit,
): number | null {
  if (unit === packUnit) return quantity;
  const grams = gramsFor({ density_g_per_ml: food.density_g_per_ml, each_g: food.each_g }, quantity, unit);
  if (grams === null) return null;
  if (packUnit === "g") return grams;
  if (packUnit === "ml") return grams / (food.density_g_per_ml ?? 1);
  return food.each_g ? grams / food.each_g : null;
}

export interface CostLine {
  food: CostFood;
  quantity: number;
  unit: IngredientUnit;
  optional?: boolean;
}

export interface LineCost {
  foodId: string;
  name: string;
  /** Cost of the amount used, or null without a usable price. */
  usedAud: number | null;
  price: PriceOption | null;
  amount: number | null;
}

export interface PackCost {
  foodId: string;
  name: string;
  amount: number;
  packs: number;
  packAud: number;
  price: PriceOption;
}

export interface RecipeCost {
  lines: LineCost[];
  /** Cost of the ingredients used, for the whole recipe. */
  usedAud: number;
  perServingAud: number;
  /** Cost of buying whole packs of every priced ingredient once. */
  packs: PackCost[];
  packsAud: number;
  /** Ingredients with no price, or an amount that can't be matched to the pack. */
  missing: string[];
  /** Number of priced ingredients still on a starter estimate. */
  starterCount: number;
}

/**
 * Cost of a recipe (or any list of ingredient amounts) from a price per food.
 * Optional ingredients are left out, like the nutrition totals.
 */
export function recipeCost(
  lines: CostLine[],
  servings: number,
  priceFor: (foodId: string) => PriceOption | null,
): RecipeCost {
  const out: LineCost[] = [];
  const totals = new Map<string, { name: string; amount: number; price: PriceOption }>();
  const missing = new Set<string>();
  const starter = new Set<string>();
  let used = 0;
  for (const l of lines) {
    if (l.optional) continue;
    const price = priceFor(l.food.id);
    const amount = price ? amountInPackUnit(l.food, l.quantity, l.unit, price.packUnit) : null;
    if (!price || amount === null) {
      missing.add(l.food.name);
      out.push({ foodId: l.food.id, name: l.food.name, usedAud: null, price, amount });
      continue;
    }
    if (!price.mine) starter.add(l.food.id);
    const cost = (amount / price.packSize) * price.priceAud;
    used += cost;
    out.push({ foodId: l.food.id, name: l.food.name, usedAud: round(cost, 2), price, amount });
    const t = totals.get(l.food.id);
    if (t) t.amount += amount;
    else totals.set(l.food.id, { name: l.food.name, amount, price });
  }
  const packs: PackCost[] = [...totals.entries()].map(([foodId, t]) => {
    // A tiny tolerance stops 1000.0000001 g from needing a second pack.
    const count = Math.max(1, Math.ceil(t.amount / t.price.packSize - 1e-6));
    return {
      foodId,
      name: t.name,
      amount: round(t.amount, 1),
      packs: count,
      packAud: round(count * t.price.priceAud, 2),
      price: t.price,
    };
  });
  const safeServings = servings > 0 ? servings : 1;
  return {
    lines: out,
    usedAud: round(used, 2),
    perServingAud: round(used / safeServings, 2),
    packs,
    packsAud: round(
      packs.reduce((s, p) => s + p.packAud, 0),
      2,
    ),
    missing: [...missing],
    starterCount: starter.size,
  };
}

/** Weekly and monthly cost from an average day's cost. */
export function costPeriods(dailyAud: number): { daily: number; weekly: number; monthly: number } {
  return { daily: round(dailyAud, 2), weekly: round(dailyAud * 7, 2), monthly: round(dailyAud * DAYS_PER_MONTH, 2) };
}

/** "$12.50" in Australian dollars. */
export function formatAud(aud: number, locale = "en-AU"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "AUD", currencyDisplay: "narrowSymbol" }).format(
    aud,
  );
}

/** "1 kg", "500 g", "2 L", "12 pack". */
export function packLabel(size: number, unit: PackUnit): string {
  if (unit === "each") return `${size} pack`;
  if (size >= 1000) return `${round(size / 1000, 2)} ${unit === "g" ? "kg" : "L"}`;
  return `${round(size, 1)} ${unit}`;
}

/** Where a price came from, for the price editor. Only receipts and shelf labels count as checked (§11). */
export const priceSources = ["Receipt", "Shelf label", "Supermarket website", "Other"] as const;
export type PriceSource = (typeof priceSources)[number];
export const isCheckedSource = (s: string) => s === "Receipt" || s === "Shelf label";
