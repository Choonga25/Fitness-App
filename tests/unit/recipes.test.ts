import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyOverrides,
  filterRecipes,
  defaultRecipeFilters,
  gramsFor,
  isVegetarian,
  recipeAllergens,
  recipeCategories,
  recipeNutrition,
  scaleLines,
  type IngredientFood,
  type RecipeSummary,
} from "@/lib/domain/recipes";
import { ingredientBySlug, starterIngredients } from "@/lib/starter/ingredients";
import { starterRecipes } from "@/lib/starter/recipes";

const food = (over: Partial<IngredientFood>): IngredientFood => ({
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
  ...over,
});

describe("recipe nutrition", () => {
  it("converts grams, millilitres and counted items", () => {
    expect(gramsFor(food({}), 150, "g")).toBe(150);
    expect(gramsFor(food({ density_g_per_ml: 1.03 }), 200, "ml")).toBeCloseTo(206);
    expect(gramsFor(food({}), 200, "ml")).toBe(200);
    expect(gramsFor(food({ each_g: 50 }), 3, "each")).toBe(150);
    expect(gramsFor(food({}), 3, "each")).toBeNull();
  });

  it("totals ingredients per serving, leaving out optional ones and flagging gaps", () => {
    const chicken = food({
      name: "Chicken",
      energy_kcal: 98.5,
      protein_g: 22.5,
      carbs_g: 0,
      fat_g: 1,
      contains_meat: true,
    });
    const rice = food({ name: "Rice", energy_kcal: 340, protein_g: 7, carbs_g: 78, fat_g: 0.5, fibre_g: null });
    const n = recipeNutrition(
      [
        { food: chicken, quantity: 400, unit: "g" },
        { food: rice, quantity: 200, unit: "g" },
        { food: food({ name: "Garnish", energy_kcal: 1000 }), quantity: 100, unit: "g", optional: true },
      ],
      2,
    );
    expect(n.total.energy_kcal).toBe(1074);
    expect(n.perServing.protein_g).toBe(52);
    expect(n.perServing.carbs_g).toBe(78);
    expect(n.incomplete).toEqual(["fibre_g"]);
    expect(n.totalGrams).toBe(600);
  });

  it("updates when quantities change and scales servings", () => {
    const f = food({});
    const lines = [{ food: f, quantity: 200, unit: "g" as const }];
    expect(recipeNutrition(lines, 1).perServing.energy_kcal).toBe(200);
    expect(recipeNutrition([{ ...lines[0], quantity: 300 }], 1).perServing.energy_kcal).toBe(300);
    expect(scaleLines(lines, 2, 3)[0].quantity).toBe(300);
  });

  it("replaces an ingredient in a planned meal", () => {
    const chicken = food({ id: "c", energy_kcal: 100 });
    const tofu = food({ id: "t", energy_kcal: 140 });
    const lines = [
      { id: "l1", food: chicken, quantity: 200, unit: "g" as const },
      { id: "l2", food: food({}), quantity: 50, unit: "g" as const },
    ];
    const out = applyOverrides(lines, [{ lineId: "l1", food: tofu, quantity: 250, unit: "g" }]);
    expect(out[0]).toMatchObject({ id: "l1", quantity: 250 });
    expect(out[0].food.id).toBe("t");
    expect(out[1]).toBe(lines[1]);
    expect(recipeNutrition(out, 1).perServing.energy_kcal).toBe(400);
  });

  it("collects allergens and decides vegetarian", () => {
    const lines = [
      { food: food({ allergens: ["milk"] }) },
      { food: food({ allergens: ["gluten", "wheat"] }) },
      { food: food({ contains_meat: true }), optional: true },
    ];
    expect(recipeAllergens(lines)).toEqual(["gluten", "milk", "wheat"]);
    expect(isVegetarian(lines)).toBe(true);
    expect(isVegetarian([{ food: food({ contains_meat: true }) }])).toBe(false);
  });

  it("filters by search, category, protein, time, allergens and favourites", () => {
    const base: RecipeSummary = {
      id: "a",
      title: "Chicken rice bowl",
      description: null,
      categories: ["chicken"],
      tags: [],
      prep_minutes: 10,
      cook_minutes: 20,
      energy_kcal_per_serving: 500,
      protein_g_per_serving: 50,
      allergens: [],
      vegetarian: false,
      meal_prep_friendly: true,
      favourite: false,
      ingredientNames: ["Chicken breast", "Broccoli"],
    };
    const list = [
      base,
      {
        ...base,
        id: "b",
        title: "Yoghurt bowl",
        categories: ["breakfast"],
        allergens: ["milk"],
        favourite: true,
        ingredientNames: [],
      },
    ];
    const f = defaultRecipeFilters;
    expect(filterRecipes(list, { ...f, search: "broccoli" }).map((r) => r.id)).toEqual(["a"]);
    expect(filterRecipes(list, { ...f, category: "breakfast" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterRecipes(list, { ...f, excludeAllergens: ["milk"] }).map((r) => r.id)).toEqual(["a"]);
    expect(filterRecipes(list, { ...f, favouritesOnly: true }).map((r) => r.id)).toEqual(["b"]);
    expect(filterRecipes(list, { ...f, maxMinutes: 20 })).toEqual([]);
    expect(filterRecipes(list, { ...f, minProtein: 60 })).toEqual([]);
  });
});

describe("starter library", () => {
  const afcd = new Map<string, Record<string, number | null>>(
    (JSON.parse(readFileSync("data/afcd/afcd-r3.json", "utf8")).foods as { key: string }[]).map((f) => [
      f.key,
      f as never,
    ]),
  );

  it("points every ingredient at an AFCD food with energy and macros", () => {
    const slugs = new Set<string>();
    for (const i of starterIngredients) {
      expect(slugs.has(i.slug), i.slug).toBe(false);
      slugs.add(i.slug);
      const f = afcd.get(i.afcd);
      expect(f, `${i.slug} → ${i.afcd}`).toBeDefined();
      for (const k of ["energy_kj", "protein_g", "fat_g", "carbs_g"]) expect(f![k], `${i.slug} ${k}`).not.toBeNull();
    }
  });

  it("has at least 50 complete recipes covering every category", () => {
    expect(starterRecipes.length).toBeGreaterThanOrEqual(50);
    for (const c of recipeCategories)
      expect(
        starterRecipes.some((r) => r.categories.includes(c)),
        c,
      ).toBe(true);
    for (const r of starterRecipes) {
      expect(r.steps.length, r.slug).toBeGreaterThan(0);
      expect(r.equipment.length, r.slug).toBeGreaterThan(0);
      expect(r.storage && r.reheating && r.description, r.slug).toBeTruthy();
      expect(r.servings, r.slug).toBeGreaterThan(0);
      for (const [slug, qty, unit] of r.ingredients) {
        const ing = ingredientBySlug.get(slug);
        expect(ing, `${r.slug}: ${slug}`).toBeDefined();
        expect(qty, `${r.slug}: ${slug}`).toBeGreaterThan(0);
        if (unit === "each") expect(ing!.eachG, `${r.slug}: ${slug} each`).toBeGreaterThan(0);
      }
    }
  });

  it("keeps the generated seed in step with the sources", () => {
    const sql = readFileSync("supabase/migrations/20261225000300_starter_recipes.sql", "utf8");
    for (const r of starterRecipes) expect(sql, r.title).toContain(`'${r.title.replace(/'/g, "''")}'`);
    for (const i of starterIngredients) expect(sql, i.name).toContain(`'${i.name.replace(/'/g, "''")}'`);
  });
});
