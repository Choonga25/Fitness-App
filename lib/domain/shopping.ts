/**
 * Shopping lists from meal plans (PROJECT_SPEC.md §11).
 *
 * Planned meals are turned into ingredient amounts, the same food is combined
 * into one line (converting units where the food allows it), lines are grouped
 * into the nine spec categories and priced from the grocery price table. Every
 * cost is an estimate from recorded prices; nothing here is a live price.
 */
import { amountInPackUnit, type CostFood, type PackUnit, type PriceOption } from "./costs";
import { applyOverrides, gramsFor, type IngredientFood, type IngredientOverride, type IngredientUnit } from "./recipes";

export const shoppingCategories = [
  "meat_poultry",
  "seafood",
  "dairy",
  "fruit_veg",
  "grains_carbs",
  "frozen",
  "pantry",
  "supplements",
  "other",
] as const;
export type ShoppingCategory = (typeof shoppingCategories)[number];

export const shoppingCategoryLabels: Record<ShoppingCategory, string> = {
  meat_poultry: "Meat and poultry",
  seafood: "Seafood",
  dairy: "Dairy",
  fruit_veg: "Fruit and vegetables",
  grains_carbs: "Grains and carbohydrates",
  frozen: "Frozen foods",
  pantry: "Pantry items",
  supplements: "Supplements and protein products",
  other: "Other",
};

export const asCategory = (c: string | null | undefined): ShoppingCategory =>
  (shoppingCategories as readonly string[]).includes(c ?? "") ? (c as ShoppingCategory) : "other";

export interface ShoppingFood extends CostFood {
  category: ShoppingCategory;
  each_label?: string | null;
}

/** An amount of one food that a planned meal needs. */
export interface Need {
  food: ShoppingFood;
  quantity: number;
  unit: IngredientUnit;
}

/** One recipe line as the list needs it. */
export interface ListRecipeLine {
  id: string;
  food: IngredientFood & { shopping_category?: string | null };
  quantity: number;
  unit: IngredientUnit;
  is_optional: boolean;
}

/** A planned meal: which recipe, how many servings and any replaced ingredients. */
export interface ListMeal {
  recipeId: string | null;
  servings: number;
  overrides: IngredientOverride[];
}

/**
 * What a set of planned meals needs, line by line. Each recipe is scaled from
 * its own serving count to the planned servings; replaced ingredients are
 * used instead of the originals; optional ingredients are left out.
 */
export function needsFromMeals(
  meals: readonly ListMeal[],
  linesByRecipe: Map<string, ListRecipeLine[]>,
  recipeServings: Map<string, number>,
  categoryFor: (foodId: string) => string | null | undefined = () => null,
): Need[] {
  const out: Need[] = [];
  for (const m of meals) {
    if (!m.recipeId) continue;
    const lines = linesByRecipe.get(m.recipeId);
    if (!lines?.length) continue;
    const per = recipeServings.get(m.recipeId) ?? 1;
    const factor = m.servings / (per > 0 ? per : 1);
    for (const l of applyOverrides(lines, m.overrides)) {
      if (l.is_optional) continue;
      const own = (l.food as { shopping_category?: string | null }).shopping_category;
      out.push({
        food: {
          id: l.food.id,
          name: l.food.name,
          density_g_per_ml: l.food.density_g_per_ml,
          each_g: l.food.each_g,
          each_label: l.food.each_label,
          category: asCategory(own ?? categoryFor(l.food.id)),
        },
        quantity: l.quantity * factor,
        unit: l.unit,
      });
    }
  }
  return out;
}

export interface CombinedNeed {
  food: ShoppingFood;
  quantity: number;
  unit: PackUnit;
}

/**
 * Combines the same food into one line. Amounts in one unit are added up; a
 * food used in different units is added up in grams. An amount that can't be
 * converted (an item count for a food with no weight per item) stays a
 * separate line, so nothing is lost or guessed.
 */
export function combineNeeds(needs: readonly Need[]): CombinedNeed[] {
  const byFood = new Map<string, Need[]>();
  for (const n of needs) {
    if (!(n.quantity > 0)) continue;
    byFood.set(n.food.id, [...(byFood.get(n.food.id) ?? []), n]);
  }
  const out: CombinedNeed[] = [];
  for (const group of byFood.values()) {
    const food = group[0].food;
    const units = new Set(group.map((n) => n.unit));
    if (units.size === 1) {
      out.push({ food, quantity: group.reduce((s, n) => s + n.quantity, 0), unit: group[0].unit });
      continue;
    }
    let grams = 0;
    const left = new Map<IngredientUnit, number>();
    for (const n of group) {
      const g = gramsFor(food, n.quantity, n.unit);
      if (g === null) left.set(n.unit, (left.get(n.unit) ?? 0) + n.quantity);
      else grams += g;
    }
    if (grams > 0) out.push({ food, quantity: grams, unit: "g" });
    for (const [unit, quantity] of left) out.push({ food, quantity, unit });
  }
  return out;
}

export interface ShoppingItem {
  foodId: string | null;
  name: string;
  category: ShoppingCategory;
  quantity: number;
  unit: PackUnit;
  /** The product priced, when a price fits this amount. */
  price: PriceOption | null;
  packs: number | null;
  /** Cost of the amount the meals use. */
  consumedAud: number | null;
  /** Cost of buying whole packs. */
  purchaseAud: number | null;
}

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Packs and costs for an amount of a food, from the price chosen for it. */
export function priceAmount(
  food: CostFood,
  quantity: number,
  unit: PackUnit,
  price: PriceOption | null,
): Pick<ShoppingItem, "price" | "packs" | "consumedAud" | "purchaseAud"> {
  const amount = price ? amountInPackUnit(food, quantity, unit, price.packUnit) : null;
  if (!price || amount === null || !(amount > 0))
    return { price: null, packs: null, consumedAud: null, purchaseAud: null };
  // A tiny tolerance stops 1000.0000001 g from needing a second pack.
  const packs = Math.max(1, Math.ceil(amount / price.packSize - 1e-6));
  return {
    price,
    packs,
    consumedAud: round((amount / price.packSize) * price.priceAud, 2),
    purchaseAud: round(packs * price.priceAud, 2),
  };
}

/** Rounds an amount up to a sensible shopping quantity: whole grams or millilitres, half items. */
export function shoppingQuantity(quantity: number, unit: PackUnit): number {
  if (unit === "each") return Math.ceil(quantity * 2 - 1e-6) / 2;
  return Math.ceil(quantity - 1e-6);
}

/** Builds a priced, grouped list from planned meals' needs. */
export function buildShoppingItems(
  needs: readonly Need[],
  priceFor: (foodId: string) => PriceOption | null,
): ShoppingItem[] {
  return combineNeeds(needs)
    .map((c) => {
      const quantity = shoppingQuantity(c.quantity, c.unit);
      return {
        foodId: c.food.id,
        name: c.food.name,
        category: c.food.category,
        quantity,
        unit: c.unit,
        ...priceAmount(c.food, quantity, c.unit, priceFor(c.food.id)),
      };
    })
    .sort(
      (a, b) =>
        shoppingCategories.indexOf(a.category) - shoppingCategories.indexOf(b.category) || a.name.localeCompare(b.name),
    );
}

/** Groups items into the nine categories in spec order, leaving out empty ones. */
export function groupByCategory<T extends { category: ShoppingCategory }>(
  items: readonly T[],
): { category: ShoppingCategory; label: string; items: T[] }[] {
  return shoppingCategories
    .map((category) => ({
      category,
      label: shoppingCategoryLabels[category],
      items: items.filter((i) => i.category === category),
    }))
    .filter((g) => g.items.length);
}

/** True when a food is one you said you have on hand (planner settings). */
export function isOnHand(name: string, onHand: readonly string[]): boolean {
  const n = name.toLowerCase();
  return onHand.some((w) => w.trim().length >= 3 && n.includes(w.trim().toLowerCase()));
}

export interface ListTotals {
  /** Cost of what the meals use, for items still to buy. */
  consumedAud: number;
  /** Cost of the whole packs still to buy. */
  purchaseAud: number;
  /** Items to buy that have no usable price. */
  unpriced: number;
  toBuy: number;
  bought: number;
}

/** Totals over the items still needed (already owned items are left out). */
export function listTotals(
  items: readonly {
    consumedAud: number | null;
    purchaseAud: number | null;
    alreadyOwned: boolean;
    purchased: boolean;
  }[],
): ListTotals {
  const needed = items.filter((i) => !i.alreadyOwned);
  return {
    consumedAud: round(
      needed.reduce((s, i) => s + (i.consumedAud ?? 0), 0),
      2,
    ),
    purchaseAud: round(
      needed.reduce((s, i) => s + (i.purchaseAud ?? 0), 0),
      2,
    ),
    unpriced: needed.filter((i) => i.purchaseAud === null).length,
    toBuy: needed.filter((i) => !i.purchased).length,
    bought: needed.filter((i) => i.purchased).length,
  };
}

/** "1.25 kg", "350 g", "1.5 L", "6", or "" for no amount. Item counts use the food's item word when known. */
export function formatQuantity(quantity: number | null, unit: string | null, eachLabel?: string | null): string {
  if (quantity === null || !(quantity > 0)) return "";
  if (unit === "g" || unit === "ml") {
    if (quantity >= 1000) return `${round(quantity / 1000, 2)} ${unit === "g" ? "kg" : "L"}`;
    return `${Math.round(quantity)} ${unit}`;
  }
  if (unit === "each" || !unit) return eachLabel ? `${round(quantity, 1)} × ${eachLabel}` : `${round(quantity, 1)}`;
  return `${round(quantity, 2)} ${unit}`;
}

/** CSV text for a list (spreadsheet-safe: formulas are neutralised). */
export function shoppingCsv(
  items: readonly {
    name: string;
    category: ShoppingCategory;
    quantity: number | null;
    unit: string | null;
    packs: number | null;
    purchaseAud: number | null;
    alreadyOwned: boolean;
    purchased: boolean;
  }[],
): string {
  const cell = (v: string | number | null) => {
    let s = v === null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [
    ["Category", "Item", "Quantity", "Packs", "Estimated cost (AUD)", "Status"],
    ...groupByCategory(items).flatMap((g) =>
      g.items.map((i) => [
        g.label,
        i.name,
        formatQuantity(i.quantity, i.unit),
        i.packs,
        i.purchaseAud === null ? null : i.purchaseAud.toFixed(2),
        i.alreadyOwned ? "Have it" : i.purchased ? "Bought" : "To buy",
      ]),
    ),
  ];
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** Plain text for copying or sharing a list. */
export function shoppingText(
  name: string,
  items: readonly {
    name: string;
    category: ShoppingCategory;
    quantity: number | null;
    unit: string | null;
    alreadyOwned: boolean;
    purchased: boolean;
  }[],
): string {
  const lines = [name];
  for (const g of groupByCategory(items.filter((i) => !i.alreadyOwned))) {
    lines.push("", g.label);
    for (const i of g.items) {
      const q = formatQuantity(i.quantity, i.unit);
      lines.push(`${i.purchased ? "[x]" : "[ ]"} ${i.name}${q ? `, ${q}` : ""}`);
    }
  }
  return lines.join("\n");
}
