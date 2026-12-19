import { describe, expect, it } from "vitest";
import {
  ageOn,
  bmrKatchMcArdle,
  bmrMifflinStJeor,
  calculate,
  calculatorInputSchema,
  caloriesFromMacros,
  macrosFor,
  safetyFlags,
  overriddenFields,
  activeTargetOn,
  suggestionFor,
  suggestedActivityLevel,
  weeklyChangeKg,
  type CalculatorInput,
} from "@/lib/domain/energy";

const base: CalculatorInput = {
  age: 30,
  sex: "male",
  heightCm: 180,
  weightKg: 85,
  bodyFatPercent: null,
  activityLevel: "moderate",
  trainingDaysPerWeek: 4,
  goal: "maintenance",
  adjustmentPercent: 0,
  proteinGPerKg: 2,
  fatPercentOfCalories: 25,
  bmrMethod: "mifflin_st_jeor",
};

describe("BMR", () => {
  it("matches worked Mifflin-St Jeor examples", () => {
    // 10×85 + 6.25×180 − 5×30 + 5 = 1830
    expect(bmrMifflinStJeor({ sex: "male", weightKg: 85, heightCm: 180, age: 30 })).toBe(1830);
    // 10×65 + 6.25×165 − 5×28 − 161 = 1380.25
    expect(bmrMifflinStJeor({ sex: "female", weightKg: 65, heightCm: 165, age: 28 })).toBeCloseTo(1380.25, 6);
  });
  it("matches a worked Katch-McArdle example", () => {
    // LBM = 85 × 0.85 = 72.25; 370 + 21.6 × 72.25 = 1930.6
    expect(bmrKatchMcArdle({ weightKg: 85, bodyFatPercent: 15 })).toBeCloseTo(1930.6, 6);
  });
  it("works out age from date of birth, including before the birthday", () => {
    expect(ageOn("1996-12-16", "2026-12-15")).toBe(29);
    expect(ageOn("1996-12-15", "2026-12-15")).toBe(30);
    expect(ageOn("2000-02-29", "2026-02-28")).toBe(25);
  });
});

describe("TDEE and targets", () => {
  it("applies the activity multiplier and rounds calories to 10", () => {
    const r = calculate(base);
    expect(r.bmr).toBe(1830);
    expect(r.tdee).toBe(2837); // 1830 × 1.55 = 2836.5
    expect(r.maintenance).toBe(2840);
    expect(r.suggested.caloriesKcal).toBe(2840);
  });
  it("uses Mifflin-St Jeor unless Katch-McArdle is chosen with a body fat estimate", () => {
    expect(calculate({ ...base, bmrMethod: "katch_mcardle", bodyFatPercent: null }).method).toBe("mifflin_st_jeor");
    const k = calculate({ ...base, bmrMethod: "katch_mcardle", bodyFatPercent: 15 });
    expect(k.method).toBe("katch_mcardle");
    expect(k.bmr).toBe(1931);
  });
  it("applies a fat-loss deficit and projects the weekly change as an estimate", () => {
    const r = calculate({ ...base, goal: "fat_loss", adjustmentPercent: -20 });
    expect(r.suggested.caloriesKcal).toBe(2270); // 2836.5 × 0.8 = 2269.2
    expect(r.projectedWeeklyChangeKg).toBeCloseTo(((2270 - 2837) * 7) / 7700, 2);
    expect(r.flags).toEqual([]);
  });
  it("suggests protein by body weight, fat by share, carbohydrates as the rest", () => {
    const m = macrosFor(2500, 85, { proteinGPerKg: 2, fatPercentOfCalories: 25 });
    expect(m.proteinG).toBe(170);
    expect(m.fatG).toBe(69); // 625 kcal / 9
    expect(m.carbsG).toBe(300); // (2500 − 680 − 621) / 4 = 299.75
    expect(Math.abs(caloriesFromMacros(m) - 2500)).toBeLessThanOrEqual(10);
  });
  it("never lets fat fall below 0.6 g per kg", () => {
    const m = macrosFor(1200, 100, { proteinGPerKg: 2, fatPercentOfCalories: 15 });
    expect(m.fatG).toBe(60);
  });
  it("never suggests negative carbohydrates", () => {
    const m = macrosFor(1000, 120, { proteinGPerKg: 3, fatPercentOfCalories: 40 });
    expect(m.carbsG).toBe(0);
  });
  it("suggests an activity level from training days", () => {
    expect([0, 1, 3, 5, 6, 7].map(suggestedActivityLevel)).toEqual([
      "sedentary",
      "light",
      "moderate",
      "moderate",
      "very",
      "very",
    ]);
  });
});

describe("safety flags", () => {
  const ctx = { sex: "male" as const, bmr: 1830, tdee: 2837, weightKg: 85 };
  it("flags very low targets without blocking them", () => {
    const flags = safetyFlags({ caloriesKcal: 1400, proteinG: 170, carbsG: 60, fatG: 51 }, ctx);
    expect(flags).toContain("below_bmr");
    expect(flags).toContain("below_minimum");
    expect(flags).toContain("fast_loss");
  });
  it("uses a lower minimum for female calculations", () => {
    const f = { sex: "female" as const, bmr: 1200, tdee: 1700, weightKg: 60 };
    expect(safetyFlags({ caloriesKcal: 1300, proteinG: 120, carbsG: 100, fatG: 45 }, f)).not.toContain("below_minimum");
  });
  it("flags macros that don't fit the calories and very low fat", () => {
    const flags = safetyFlags({ caloriesKcal: 1800, proteinG: 300, carbsG: 0, fatG: 80 }, ctx);
    expect(flags).toContain("macros_exceed_calories");
    expect(safetyFlags({ caloriesKcal: 2800, proteinG: 170, carbsG: 400, fatG: 30 }, ctx)).toContain("low_fat");
  });
  it("flags large surpluses", () => {
    expect(safetyFlags({ caloriesKcal: 3600, proteinG: 170, carbsG: 500, fatG: 90 }, ctx)).toContain("fast_gain");
  });
  it("computes weekly change from the energy gap", () => {
    expect(weeklyChangeKg(2337, 2837)).toBeCloseTo(-0.4545, 3);
  });
});

describe("input validation", () => {
  it("accepts sensible inputs and rejects impossible ones", () => {
    expect(calculatorInputSchema.safeParse(base).success).toBe(true);
    expect(calculatorInputSchema.safeParse({ ...base, heightCm: 50 }).success).toBe(false);
    expect(calculatorInputSchema.safeParse({ ...base, adjustmentPercent: -50 }).success).toBe(false);
    expect(calculatorInputSchema.safeParse({ ...base, bodyFatPercent: 80 }).success).toBe(false);
  });
});

describe("target history helpers", () => {
  it("skips calculation checks for hand-typed targets", () => {
    expect(safetyFlags({ caloriesKcal: 2000, proteinG: 150, carbsG: 200, fatG: 67 }, {})).toEqual([]);
    expect(safetyFlags({ caloriesKcal: 1100, proteinG: 100, carbsG: 90, fatG: 38 }, {})).toEqual(["below_minimum"]);
  });
  it("records which targets were changed from the suggestion", () => {
    const s = { caloriesKcal: 2270, proteinG: 170, carbsG: 216, fatG: 63 };
    expect(overriddenFields(s, s)).toEqual([]);
    expect(overriddenFields(s, { ...s, proteinG: 180 })).toEqual(["proteinG"]);
    expect(overriddenFields(null, s)).toEqual(["caloriesKcal", "proteinG", "carbsG", "fatG"]);
  });
  it("finds the target in force on a date", () => {
    const rows = [{ effective_from: "2026-12-01" }, { effective_from: "2026-12-20" }, { effective_from: "2026-11-01" }];
    expect(activeTargetOn(rows, "2026-12-15")?.effective_from).toBe("2026-12-01");
    expect(activeTargetOn(rows, "2026-12-20")?.effective_from).toBe("2026-12-20");
    expect(activeTargetOn(rows, "2026-10-01")).toBeNull();
  });
});

describe("suggestions after a hand-set calorie target", () => {
  it("lets macros follow the chosen calories", () => {
    const input: CalculatorInput = { ...base, goal: "fat_loss", adjustmentPercent: -20 };
    const r = calculate(input);
    const s = suggestionFor(input, r, 2000);
    expect(s.caloriesKcal).toBe(r.suggested.caloriesKcal);
    expect(s.proteinG).toBe(170);
    expect(s.fatG).toBe(56); // 500 kcal / 9 = 55.6
    expect(overriddenFields(s, { ...s, caloriesKcal: 2000 })).toEqual(["caloriesKcal"]);
  });
});
