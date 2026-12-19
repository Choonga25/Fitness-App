import { describe, expect, it } from "vitest";
import { customFoodSchema, toStoredFood, type CustomFoodInput } from "@/lib/food/custom";

const label: CustomFoodInput = {
  mode: "nutrition_label",
  name: "Protein bar",
  brand: "Test Brand",
  barcode: null,
  basis: "per_100g",
  valuesPer: "100",
  servingSize: 60,
  servingLabel: "1 bar",
  energyUnit: "kj",
  energy: 1590,
  protein: 33.3,
  carbs: 35,
  fat: 15,
  fibre: null,
  sugar: 3.5,
  sodiumMg: 250,
  rawOrCooked: null,
};

describe("custom foods and label entry", () => {
  it("stores label values per 100 g, converting kilojoules", () => {
    const r = toStoredFood(label);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.food.energy_kcal).toBeCloseTo(380.02, 2);
    expect(r.food).toMatchObject({
      source: "nutrition_label",
      data_quality: "user_entered",
      protein_g: 33.3,
      fibre_g: null,
      serving_size: 60,
      serving_label: "1 bar",
    });
  });
  it("scales per-serving values to per 100 g", () => {
    const r = toStoredFood({
      ...label,
      mode: "custom",
      valuesPer: "serving",
      servingSize: 40,
      energyUnit: "kcal",
      energy: 150,
      protein: 4,
      carbs: 27,
      fat: 2.5,
      sugar: 1,
      sodiumMg: null,
    });
    expect(r.ok && r.food).toMatchObject({ energy_kcal: 375, protein_g: 10, carbs_g: 67.5, fat_g: 6.25, sugar_g: 2.5 });
  });
  it("rejects impossible results", () => {
    expect(toStoredFood({ ...label, protein: 120 }).ok).toBe(false);
    expect(toStoredFood({ ...label, valuesPer: "serving", servingSize: 10, protein: 20 }).ok).toBe(false);
    expect(toStoredFood({ ...label, energyUnit: "kcal", energy: 1590 }).ok).toBe(false);
    expect(toStoredFood({ ...label, sugar: 40 }).ok).toBe(false);
    expect(toStoredFood({ ...label, protein: 50, carbs: 40, fat: 20 }).ok).toBe(false);
  });
  it("needs energy, a name and a serving size for per-serving values", () => {
    expect(customFoodSchema.safeParse({ ...label, energy: null }).success).toBe(false);
    expect(customFoodSchema.safeParse({ ...label, name: " " }).success).toBe(false);
    expect(customFoodSchema.safeParse({ ...label, valuesPer: "serving", servingSize: null }).success).toBe(false);
    expect(customFoodSchema.safeParse({ ...label, barcode: "12ab" }).success).toBe(false);
  });
});

describe("food display", () => {
  it("scales nutrients to an amount and keeps missing values missing", async () => {
    const { nutrientFor, qualityLabel } = await import("@/lib/food/display");
    const food = { energy_kcal: 97, protein_g: 9.1, carbs_g: 3.9, fat_g: 5, fibre_g: null, sugar_g: 3.9, sodium_mg: 40 };
    expect(nutrientFor(food, "energy_kcal", 170)).toBeCloseTo(164.9, 1);
    expect(nutrientFor(food, "fibre_g", 170)).toBeNull();
    expect(qualityLabel({ source: "open_food_facts", data_quality: "user_entered" })).toBe("Community entered");
    expect(qualityLabel({ source: "custom", data_quality: "user_entered" })).toBe("Entered by you");
    expect(qualityLabel({ source: "usda", data_quality: "verified" })).toBe("Verified");
  });
});
