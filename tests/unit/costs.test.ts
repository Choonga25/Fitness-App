import { describe, expect, it } from "vitest";
import {
  amountInPackUnit,
  choosePrice,
  compareSupermarkets,
  costPeriods,
  formatAud,
  packLabel,
  recipeCost,
  unitPrice,
  type PriceOption,
} from "@/lib/domain/costs";
import { ingredientBySlug } from "@/lib/starter/ingredients";
import { starterPrices } from "@/lib/starter/prices";
import { starterRecipes } from "@/lib/starter/recipes";

const opt = (over: Partial<PriceOption>): PriceOption => ({
  productId: "p",
  foodId: "chicken",
  supermarketId: "typical",
  supermarketName: "Typical price",
  productName: "Chicken breast, 1 kg",
  packSize: 1000,
  packUnit: "g",
  priceAud: 13,
  source: "Starter estimate, not checked",
  isEstimate: true,
  recordedOn: "2026-12-25",
  mine: false,
  ...over,
});
const food = (id: string, over: Partial<{ density_g_per_ml: number; each_g: number }> = {}) => ({
  id,
  name: id,
  density_g_per_ml: over.density_g_per_ml ?? null,
  each_g: over.each_g ?? null,
});

describe("unit prices and packs", () => {
  it("works out price per kg, litre or item", () => {
    expect(unitPrice(9, 500, "g")).toEqual({ aud: 18, basis: "per_kg" });
    expect(unitPrice(3.6, 2000, "ml")).toEqual({ aud: 1.8, basis: "per_l" });
    expect(unitPrice(7, 12, "each")).toEqual({ aud: 0.5833, basis: "each" });
    expect(packLabel(1000, "g")).toBe("1 kg");
    expect(packLabel(2000, "ml")).toBe("2 L");
    expect(packLabel(250, "g")).toBe("250 g");
    expect(packLabel(12, "each")).toBe("12 pack");
    expect(formatAud(12.5)).toBe("$12.50");
  });

  it("converts recipe amounts into the pack's unit", () => {
    expect(amountInPackUnit(food("milk", { density_g_per_ml: 1.03 }), 250, "ml", "ml")).toBe(250);
    expect(amountInPackUnit(food("milk", { density_g_per_ml: 1.03 }), 103, "g", "ml")).toBeCloseTo(100);
    expect(amountInPackUnit(food("egg", { each_g: 50 }), 100, "g", "each")).toBe(2);
    expect(amountInPackUnit(food("egg", { each_g: 50 }), 3, "each", "g")).toBe(150);
    expect(amountInPackUnit(food("garlic"), 3, "each", "g")).toBeNull();
  });
});

describe("choosing a price", () => {
  const starter = opt({});
  const coles = opt({
    productId: "c",
    supermarketId: "coles",
    supermarketName: "Coles",
    priceAud: 12,
    mine: true,
    recordedOn: "2026-12-01",
  });
  const aldi = opt({
    productId: "a",
    supermarketId: "aldi",
    supermarketName: "Aldi",
    priceAud: 11,
    mine: true,
    recordedOn: "2026-12-20",
  });

  it("prefers your prices, then your preferred store, then the latest", () => {
    expect(choosePrice([])).toBeNull();
    expect(choosePrice([starter])).toBe(starter);
    expect(choosePrice([starter, coles])).toBe(coles);
    expect(choosePrice([starter, coles, aldi])).toBe(aldi);
    expect(choosePrice([starter, coles, aldi], ["coles"])).toBe(coles);
  });

  it("compares stores only when you have prices at two or more", () => {
    expect(compareSupermarkets([starter, coles])).toEqual([]);
    const c = compareSupermarkets([starter, coles, aldi]);
    expect(c.map((x) => x.supermarketName)).toEqual(["Aldi", "Coles"]);
    expect(c[0].unitAud).toBe(11);
  });
});

describe("recipe cost", () => {
  const prices: Record<string, PriceOption> = {
    chicken: opt({}),
    rice: opt({ foodId: "rice", productName: "Rice, 1 kg", priceAud: 3 }),
    egg: opt({ foodId: "egg", packSize: 12, packUnit: "each", priceAud: 6, mine: true, supermarketName: "Aldi" }),
  };
  const priceFor = (id: string) => prices[id] ?? null;

  it("splits what you eat from whole packs, and lists gaps", () => {
    const c = recipeCost(
      [
        { food: food("chicken"), quantity: 600, unit: "g" },
        { food: food("rice"), quantity: 300, unit: "g" },
        { food: food("egg", { each_g: 50 }), quantity: 2, unit: "each" },
        { food: food("chicken"), quantity: 500, unit: "g" },
        { food: food("saffron"), quantity: 1, unit: "g" },
        { food: food("rice"), quantity: 5000, unit: "g", optional: true },
      ],
      4,
      priceFor,
    );
    // 1.1 kg chicken = $14.30, 300 g rice = $0.90, 2 eggs = $1.00
    expect(c.usedAud).toBe(16.2);
    expect(c.perServingAud).toBe(4.05);
    // 2 packs of chicken ($26), 1 rice ($3), 1 dozen eggs ($6)
    expect(c.packsAud).toBe(35);
    expect(c.packs.find((p) => p.foodId === "chicken")!.packs).toBe(2);
    expect(c.missing).toEqual(["saffron"]);
    expect(c.starterCount).toBe(2);
  });

  it("gives daily, weekly and monthly costs", () => {
    expect(costPeriods(15)).toEqual({ daily: 15, weekly: 105, monthly: 456.6 });
  });
});

describe("starter prices", () => {
  it("prices every starter ingredient once, in a pack the recipes can use", () => {
    const seen = new Set<string>();
    for (const [slug, product, size, unit, price] of starterPrices) {
      expect(seen.has(slug), slug).toBe(false);
      seen.add(slug);
      const ing = ingredientBySlug.get(slug);
      expect(ing, slug).toBeDefined();
      expect(product.length, slug).toBeGreaterThan(3);
      expect(size, slug).toBeGreaterThan(0);
      expect(price, slug).toBeGreaterThan(0);
      if (unit === "each") expect(ing!.eachG, `${slug} sold by the item needs eachG`).toBeGreaterThan(0);
    }
    expect(seen.size).toBe(ingredientBySlug.size);
  });

  it("gives every starter recipe a full, plausible cost per serving", () => {
    const bySlug = new Map(
      starterPrices.map(([slug, productName, packSize, packUnit, priceAud]) => [
        slug,
        opt({ foodId: slug, productName, packSize, packUnit, priceAud }),
      ]),
    );
    for (const r of starterRecipes) {
      const lines = r.ingredients.map(([slug, quantity, unit = "g", , optional]) => {
        const ing = ingredientBySlug.get(slug)!;
        return {
          food: { id: slug, name: ing.name, density_g_per_ml: ing.densityGPerMl ?? null, each_g: ing.eachG ?? null },
          quantity,
          unit,
          optional,
        };
      });
      const c = recipeCost(lines, r.servings, (id) => bySlug.get(id) ?? null);
      expect(c.missing, r.slug).toEqual([]);
      expect(c.perServingAud, r.slug).toBeGreaterThan(0.3);
      expect(c.perServingAud, r.slug).toBeLessThan(15);
    }
  });
});
