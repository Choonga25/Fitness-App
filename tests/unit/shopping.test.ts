import { describe, expect, it } from "vitest";
import type { PriceOption } from "@/lib/domain/costs";
import type { IngredientFood } from "@/lib/domain/recipes";
import {
  buildShoppingItems,
  combineNeeds,
  formatQuantity,
  groupByCategory,
  isOnHand,
  listTotals,
  needsFromMeals,
  priceAmount,
  shoppingCsv,
  shoppingText,
  type ListRecipeLine,
  type Need,
  type ShoppingFood,
} from "@/lib/domain/shopping";

const food = (over: Partial<IngredientFood & { shopping_category: string }>) => ({
  id: "f",
  name: "Food",
  density_g_per_ml: null,
  each_g: null,
  each_label: null,
  allergens: [],
  contains_meat: false,
  energy_kcal: 100,
  protein_g: 10,
  carbs_g: 10,
  fat_g: 1,
  fibre_g: 1,
  sugar_g: 1,
  sodium_mg: 10,
  shopping_category: "other",
  ...over,
});

const sf = (over: Partial<ShoppingFood>): ShoppingFood => ({
  id: "f",
  name: "Food",
  density_g_per_ml: null,
  each_g: null,
  category: "other",
  ...over,
});

const price = (over: Partial<PriceOption>): PriceOption => ({
  productId: "p",
  foodId: "f",
  supermarketId: "s",
  supermarketName: "Coles",
  productName: "Product",
  packSize: 1000,
  packUnit: "g",
  priceAud: 10,
  source: "Receipt",
  isEstimate: false,
  recordedOn: "2026-12-01",
  mine: true,
  ...over,
});

const chicken = food({ id: "chicken", name: "Chicken breast", shopping_category: "meat_poultry" });
const rice = food({ id: "rice", name: "Rice, white", shopping_category: "grains_carbs" });
const quinoa: IngredientFood = food({ id: "quinoa", name: "Quinoa" });
delete (quinoa as { shopping_category?: string }).shopping_category;
const milk = food({ id: "milk", name: "Milk", density_g_per_ml: 1.03, shopping_category: "dairy" });

describe("shopping lists", () => {
  const lines = new Map<string, ListRecipeLine[]>([
    [
      "bowl",
      [
        { id: "l1", food: chicken, quantity: 400, unit: "g", is_optional: false },
        { id: "l2", food: rice, quantity: 300, unit: "g", is_optional: false },
        { id: "l3", food: milk, quantity: 50, unit: "ml", is_optional: true },
      ],
    ],
    ["wrap", [{ id: "l4", food: chicken, quantity: 150, unit: "g", is_optional: false }]],
  ]);
  const servings = new Map([
    ["bowl", 4],
    ["wrap", 1],
  ]);

  it("scales recipes to planned servings, applies swaps and leaves out optional lines", () => {
    const needs = needsFromMeals(
      [
        { recipeId: "bowl", servings: 2, overrides: [] },
        { recipeId: "wrap", servings: 1.5, overrides: [] },
        {
          recipeId: "bowl",
          servings: 1,
          overrides: [
            {
              lineId: "l2",
              quantity: 200,
              unit: "g",
              food: quinoa,
            },
          ],
        },
      ],
      lines,
      servings,
      (id) => (id === "quinoa" ? "grains_carbs" : null),
    );
    expect(needs.map((n) => [n.food.id, n.quantity])).toEqual([
      ["chicken", 200],
      ["rice", 150],
      ["chicken", 225],
      ["chicken", 100],
      ["quinoa", 50],
    ]);
    expect(needs.find((n) => n.food.id === "quinoa")!.food.category).toBe("grains_carbs");
    expect(needs.some((n) => n.food.id === "milk")).toBe(false);
  });

  it("combines the same food, converting units where the food allows", () => {
    const needs: Need[] = [
      { food: sf({ id: "chicken" }), quantity: 200, unit: "g" },
      { food: sf({ id: "chicken" }), quantity: 225, unit: "g" },
      { food: sf({ id: "milk", density_g_per_ml: 1.03 }), quantity: 200, unit: "ml" },
      { food: sf({ id: "milk", density_g_per_ml: 1.03 }), quantity: 100, unit: "g" },
      { food: sf({ id: "egg", each_g: 50 }), quantity: 2, unit: "each" },
      { food: sf({ id: "egg", each_g: 50 }), quantity: 60, unit: "g" },
      { food: sf({ id: "lime" }), quantity: 1, unit: "each" },
      { food: sf({ id: "lime" }), quantity: 20, unit: "g" },
    ];
    const out = combineNeeds(needs).map((c) => [c.food.id, Math.round(c.quantity), c.unit]);
    expect(out).toEqual([
      ["chicken", 425, "g"],
      ["milk", 306, "g"],
      ["egg", 160, "g"],
      // No weight per lime, so the count stays a separate line.
      ["lime", 20, "g"],
      ["lime", 1, "each"],
    ]);
  });

  it("prices whole packs separately from what's eaten", () => {
    expect(priceAmount(sf({}), 1500, "g", price({}))).toMatchObject({ packs: 2, consumedAud: 15, purchaseAud: 20 });
    expect(priceAmount(sf({}), 1000, "g", price({}))).toMatchObject({ packs: 1, purchaseAud: 10 });
    // 3 eggs from a 12 pack, priced by item count.
    expect(priceAmount(sf({ each_g: 50 }), 3, "each", price({ packSize: 12, packUnit: "each", priceAud: 6 }))).toEqual(
      expect.objectContaining({ packs: 1, consumedAud: 1.5, purchaseAud: 6 }),
    );
    // No price, or an amount that can't be converted to the pack's unit.
    expect(priceAmount(sf({}), 2, "each", price({}))).toMatchObject({ packs: null, purchaseAud: null });
    expect(priceAmount(sf({}), 100, "g", null)).toMatchObject({ price: null, consumedAud: null });
  });

  it("builds a list grouped in spec order and rounds amounts up", () => {
    const needs: Need[] = [
      { food: sf({ id: "rice", name: "Rice", category: "grains_carbs" }), quantity: 449.2, unit: "g" },
      { food: sf({ id: "chicken", name: "Chicken", category: "meat_poultry" }), quantity: 900, unit: "g" },
      { food: sf({ id: "egg", name: "Egg", category: "dairy", each_g: 50 }), quantity: 2.2, unit: "each" },
    ];
    const items = buildShoppingItems(needs, (id) => (id === "chicken" ? price({ foodId: "chicken" }) : null));
    expect(items.map((i) => [i.name, i.quantity, i.unit])).toEqual([
      ["Chicken", 900, "g"],
      ["Egg", 2.5, "each"],
      ["Rice", 450, "g"],
    ]);
    expect(items[0]).toMatchObject({ packs: 1, consumedAud: 9, purchaseAud: 10 });
    expect(groupByCategory(items).map((g) => g.label)).toEqual([
      "Meat and poultry",
      "Dairy",
      "Grains and carbohydrates",
    ]);
  });

  it("totals only what's still needed and counts unpriced items", () => {
    const t = listTotals([
      { consumedAud: 4, purchaseAud: 10, alreadyOwned: false, purchased: true },
      { consumedAud: 1.5, purchaseAud: 3, alreadyOwned: false, purchased: false },
      { consumedAud: null, purchaseAud: null, alreadyOwned: false, purchased: false },
      { consumedAud: 2, purchaseAud: 8, alreadyOwned: true, purchased: false },
    ]);
    expect(t).toEqual({ consumedAud: 5.5, purchaseAud: 13, unpriced: 1, toBuy: 2, bought: 1 });
  });

  it("matches ingredients you have on hand by name", () => {
    expect(isOnHand("Rice, white, raw", ["rice"])).toBe(true);
    expect(isOnHand("Chicken breast", ["rice", "oats"])).toBe(false);
    expect(isOnHand("Egg", ["eg"])).toBe(false);
  });

  it("formats amounts and exports CSV and text safely", () => {
    expect(formatQuantity(1250, "g")).toBe("1.25 kg");
    expect(formatQuantity(350.4, "g")).toBe("350 g");
    expect(formatQuantity(1500, "ml")).toBe("1.5 L");
    expect(formatQuantity(6, "each", "egg")).toBe("6 × egg");
    expect(formatQuantity(2, "bottles")).toBe("2 bottles");
    expect(formatQuantity(null, null)).toBe("");
    const items = [
      {
        name: "=HYPERLINK(1)",
        category: "other" as const,
        quantity: 1,
        unit: "each",
        packs: null,
        purchaseAud: null,
        alreadyOwned: false,
        purchased: false,
      },
      {
        name: 'Chicken "thigh", skinless',
        category: "meat_poultry" as const,
        quantity: 1200,
        unit: "g",
        packs: 2,
        purchaseAud: 24,
        alreadyOwned: false,
        purchased: true,
      },
      {
        name: "Salt",
        category: "pantry" as const,
        quantity: 5,
        unit: "g",
        packs: 1,
        purchaseAud: 1,
        alreadyOwned: true,
        purchased: false,
      },
    ];
    const csv = shoppingCsv(items).split("\r\n");
    expect(csv[0]).toBe("Category,Item,Quantity,Packs,Estimated cost (AUD),Status");
    expect(csv[1]).toBe('Meat and poultry,"Chicken ""thigh"", skinless",1.2 kg,2,24.00,Bought');
    expect(csv[2]).toBe("Pantry items,Salt,5 g,1,1.00,Have it");
    expect(csv[3]).toBe("Other,'=HYPERLINK(1),1,,,To buy");
    expect(shoppingText("Week list", items)).toBe(
      'Week list\n\nMeat and poultry\n[x] Chicken "thigh", skinless, 1.2 kg\n\nOther\n[ ] =HYPERLINK(1), 1',
    );
  });
});
