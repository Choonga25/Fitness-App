import { readFileSync } from "node:fs";
import highsLoader from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  allowedRecipes,
  defaultTolerances,
  planDay,
  planWeek,
  weekSummary,
  slotTypes,
  solverOptions,
  type DayRequest,
  type PlannerRecipe,
  type PlannerSettings,
  type Solve,
} from "@/lib/domain/planner";

let solve: Solve;
beforeAll(async () => {
  const highs = await highsLoader({ wasmBinary: readFileSync("node_modules/highs/build/highs.wasm") });
  solve = (lp) => highs.solve(lp, solverOptions) as never;
});

const settings: PlannerSettings = {
  mealsPerDay: 4,
  allergens: [],
  disliked: [],
  preferred: [],
  preferredProteins: [],
  available: [],
  maxDifficulty: "hard",
  maxMinutes: null,
  excludedRecipeIds: [],
  priority: "balanced",
  tolerances: defaultTolerances,
  budgetMode: false,
};

const rec = (
  id: string,
  categories: PlannerRecipe["categories"],
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  over: Partial<PlannerRecipe> = {},
): PlannerRecipe => ({
  id,
  title: id,
  categories,
  difficulty: "easy",
  totalMinutes: 20,
  allergens: [],
  ingredientNames: [],
  kcal,
  protein,
  carbs,
  fat,
  fibre: 5,
  costPerServing: 3,
  ...over,
});

const recipes: PlannerRecipe[] = [
  rec("oats", ["breakfast"], 450, 35, 55, 10, {
    allergens: ["milk", "gluten"],
    ingredientNames: ["Rolled oats", "Milk"],
  }),
  rec("eggs", ["breakfast"], 400, 30, 30, 18, { allergens: ["egg"] }),
  rec("shake", ["shake"], 300, 40, 25, 5, { allergens: ["milk"] }),
  rec("yoghurt", ["snack"], 220, 25, 20, 4, { allergens: ["milk"] }),
  rec("rice-cakes", ["snack"], 250, 20, 30, 6),
  rec("chicken-rice", ["chicken", "rice_bowl"], 550, 50, 60, 10, { ingredientNames: ["Chicken breast", "Rice"] }),
  rec("beef-pasta", ["beef", "pasta"], 650, 45, 70, 18, { allergens: ["gluten"], costPerServing: 5 }),
  rec("salmon", ["seafood"], 600, 40, 45, 25, { allergens: ["fish"], difficulty: "medium", costPerServing: 8 }),
  rec("tofu", ["vegetarian"], 500, 30, 55, 15, { allergens: ["soy"], totalMinutes: 50 }),
  rec("turkey-wrap", ["turkey", "wrap"], 480, 42, 45, 12, { allergens: ["gluten"] }),
];
const targets = { kcal: 2400, protein: 190, carbs: 250, fat: 65 };
const req = (over: Partial<DayRequest> = {}): DayRequest => ({ targets, settings, recipes, seed: 1, ...over });

describe("meal planner", () => {
  it("maps meals per day to breakfasts, mains and snacks", () => {
    expect(slotTypes(3)).toEqual(["breakfast", "main", "main"]);
    expect(slotTypes(4)).toEqual(["breakfast", "main", "snack", "main"]);
    expect(slotTypes(7)).toHaveLength(7);
  });

  it("never breaks allergies, exclusions, dislikes, difficulty or time", () => {
    const s = {
      ...settings,
      allergens: ["milk"],
      excludedRecipeIds: ["eggs"],
      disliked: ["chicken"],
      maxDifficulty: "easy" as const,
      maxMinutes: 30,
    };
    const ids = allowedRecipes(recipes, s).map((r) => r.id);
    expect(ids).toEqual(["rice-cakes", "beef-pasta", "turkey-wrap"]);
    const plan = planDay(req({ settings: s }), solve);
    expect(plan.ok).toBe(true);
    if (plan.ok) for (const m of plan.meals) expect(ids).toContain(m.recipeId);
  });

  it("hits every target band when the recipes allow it, with honest totals", () => {
    const plan = planDay(req(), solve);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.meals).toHaveLength(4);
    expect(plan.allWithin).toBe(true);
    expect(plan.explanations).toEqual([]);
    for (const m of plan.meals) {
      expect(m.servings).toBeGreaterThanOrEqual(0.5);
      expect(m.servings).toBeLessThanOrEqual(2.5);
      expect((m.servings * 4) % 1).toBe(0);
    }
    const kcal = plan.meals.reduce((s, m) => s + m.kcal, 0);
    expect(plan.totals.kcal).toBeCloseTo(kcal, 0);
    expect(plan.totals.protein).toBeGreaterThanOrEqual(190);
    expect(new Set(plan.meals.map((m) => m.recipeId)).size).toBe(4);
  });

  it("gives the same plan for the same inputs", () => {
    const a = planDay(req({ seed: 7 }), solve);
    const b = planDay(req({ seed: 7 }), solve);
    expect(a).toEqual(b);
  });

  it("keeps locked meals and can swap one meal", () => {
    const first = planDay(req(), solve);
    if (!first.ok) throw new Error(first.error);
    const keep = first.meals[1];
    const locked = [{ slot: keep.slot, recipeId: keep.recipeId, servings: keep.servings }];
    const swapSlot = first.meals[3];
    const next = planDay(req({ locked, avoid: [{ slot: swapSlot.slot, recipeId: swapSlot.recipeId }] }), solve);
    if (!next.ok) throw new Error(next.error);
    expect(next.meals[1]).toMatchObject({ recipeId: keep.recipeId, servings: keep.servings, locked: true });
    expect(next.meals[3].recipeId).not.toBe(swapSlot.recipeId);
  });

  it("explains impossible targets and still returns the closest plan", () => {
    const plan = planDay(req({ targets: { kcal: 1500, protein: 300, carbs: 300, fat: 20 } }), solve);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.allWithin).toBe(false);
    expect(plan.explanations.join(" ")).toMatch(/add up to about/);
    expect(plan.explanations.join(" ")).toMatch(/closest plan/);
  });

  it("says why when nothing is allowed or targets are missing", () => {
    const none = planDay(req({ settings: { ...settings, maxMinutes: 5 } }), solve);
    expect(none).toMatchObject({ ok: false });
    expect(planDay(req({ targets: { kcal: 0, protein: 0, carbs: 0, fat: 0 } }), solve)).toMatchObject({ ok: false });
  });

  it("favours cheaper recipes in budget mode without leaving the targets", () => {
    const plan = planDay(req({ settings: { ...settings, budgetMode: true } }), solve);
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.allWithin).toBe(true);
    expect(plan.meals.map((m) => m.recipeId)).not.toContain("salmon");
  });
});

describe("week plans", () => {
  const dates = ["2026-12-28", "2026-12-29", "2026-12-30"];
  const base = { targets, settings, recipes };

  it("repeats every meal in meal prep mode", () => {
    const week = planWeek({ base, dates, mode: "meal_prep", repeatSlots: [], seed: 1 }, solve);
    if (!week.ok) throw new Error(week.error);
    const ids = week.days.map((d) => d.plan.meals.map((m) => `${m.recipeId}x${m.servings}`).join());
    expect(new Set(ids).size).toBe(1);
    expect(week.days.every((d) => d.plan.meals.every((m) => !m.locked))).toBe(true);
  });

  it("repeats only the chosen slots in mixed mode and varies the rest", () => {
    const week = planWeek({ base, dates, mode: "mixed", repeatSlots: [1, 2], seed: 1 }, solve);
    if (!week.ok) throw new Error(week.error);
    const slot = (n: number) => week.days.map((d) => d.plan.meals.find((m) => m.slot === n)!.recipeId);
    expect(new Set(slot(1)).size).toBe(1);
    expect(new Set(slot(2)).size).toBe(1);
    expect(new Set([...slot(3), ...slot(4)]).size).toBeGreaterThan(2);
  });

  it("varies meals across days in variety mode, keeps locks and is repeatable", () => {
    const locked = { "2026-12-29": [{ slot: 1, recipeId: "eggs", servings: 1 }] };
    const a = planWeek({ base, dates, mode: "variety", repeatSlots: [], seed: 3, locked }, solve);
    const b = planWeek({ base, dates, mode: "variety", repeatSlots: [], seed: 3, locked }, solve);
    expect(a).toEqual(b);
    if (!a.ok) throw new Error(a.error);
    expect(a.days[1].plan.meals[0]).toMatchObject({ recipeId: "eggs", servings: 1, locked: true });
    const day = (i: number) => a.days[i].plan.meals.map((m) => m.recipeId).join();
    expect(new Set([day(0), day(1), day(2)]).size).toBe(3);
    const s = weekSummary(a.days);
    expect(s.daysInRange).toBeGreaterThanOrEqual(2);
    expect(s.dailyCostAud).toBeGreaterThan(0);
  });
});
