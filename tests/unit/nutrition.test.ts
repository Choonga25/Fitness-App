import { describe, expect, it } from "vitest";
import {
  amountFor,
  frequentFoods,
  nutrientsForAmount,
  recentFoods,
  remaining,
  rescaleEntry,
  sumEntries,
  type NutrientValues,
} from "@/lib/domain/nutrition";

const yoghurt: NutrientValues = {
  energy_kcal: 97,
  protein_g: 9.1,
  carbs_g: 3.9,
  fat_g: 5,
  fibre_g: null,
  sugar_g: 3.9,
  sodium_mg: 40,
};

describe("diary amounts", () => {
  it("works out grams from grams, millilitres or servings", () => {
    expect(amountFor(150, "g", { serving_size: 170 })).toBe(150);
    expect(amountFor(1.5, "serving", { serving_size: 170 })).toBe(255);
    expect(amountFor(1, "serving", { serving_size: null })).toBeNull();
    expect(amountFor(0, "g", { serving_size: null })).toBeNull();
  });
  it("scales nutrients and keeps unknowns unknown", () => {
    expect(nutrientsForAmount(yoghurt, 170)).toEqual({
      energy_kcal: 164.9,
      protein_g: 15.47,
      carbs_g: 6.63,
      fat_g: 8.5,
      fibre_g: null,
      sugar_g: 6.63,
      sodium_mg: 68,
    });
  });
  it("rescales an entry from its own snapshot", () => {
    const entry = nutrientsForAmount(yoghurt, 200);
    expect(rescaleEntry(entry, 200, 100)).toEqual(nutrientsForAmount(yoghurt, 100));
  });
});

describe("totals and remaining", () => {
  it("adds entries and marks totals with unknown values as incomplete", () => {
    const t = sumEntries([nutrientsForAmount(yoghurt, 100), { ...nutrientsForAmount(yoghurt, 100), fibre_g: 2 }]);
    expect(t.values.energy_kcal).toBe(194);
    expect(t.values.fibre_g).toBe(2);
    expect(t.incomplete.has("fibre_g")).toBe(true);
    expect(t.incomplete.has("protein_g")).toBe(false);
    expect(sumEntries([]).values.energy_kcal).toBe(0);
  });
  it("shows what's left, negative when over", () => {
    const t = sumEntries([nutrientsForAmount(yoghurt, 1000)]);
    expect(remaining({ calories_kcal: 2000, protein_g: 80, carbs_g: 200, fat_g: 60 }, t)).toEqual({
      energy_kcal: 1030,
      protein_g: -11,
      carbs_g: 161,
      fat_g: 10,
    });
  });
});

describe("recent and frequent foods", () => {
  const log = [
    { food_id: "a", logged_at: "2026-12-10T01:00:00Z" },
    { food_id: "b", logged_at: "2026-12-12T01:00:00Z" },
    { food_id: "a", logged_at: "2026-12-11T01:00:00Z" },
    { food_id: null, logged_at: "2026-12-13T01:00:00Z" },
    { food_id: "c", logged_at: "2026-12-09T01:00:00Z" },
    { food_id: "c", logged_at: "2026-12-08T01:00:00Z" },
  ];
  it("lists each food once, newest first", () => {
    expect(recentFoods(log).map((e) => e.food_id)).toEqual(["b", "a", "c"]);
  });
  it("ranks foods logged at least twice by count, then recency", () => {
    expect(frequentFoods(log).map((x) => [x.entry.food_id, x.count])).toEqual([
      ["a", 2],
      ["c", 2],
    ]);
  });
});
