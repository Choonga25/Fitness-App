import { describe, expect, it } from "vitest";
import { historyDays, periodDates, shiftPeriod, summarise, weeksOf } from "@/lib/domain/nutrition-history";
import type { NutrientValues } from "@/lib/domain/nutrition";

const entry = (entry_date: string, kcal: number | null, protein = 10): NutrientValues & { entry_date: string } => ({
  entry_date,
  energy_kcal: kcal,
  protein_g: protein,
  carbs_g: 20,
  fat_g: 5,
  fibre_g: null,
  sugar_g: null,
  sodium_mg: null,
});

const target = (from: string, kcal: number) => ({
  effective_from: from,
  calories_kcal: kcal,
  protein_g: 150,
  carbs_g: 200,
  fat_g: 60,
});

describe("periods", () => {
  it("lists the week from the owner's week start and the whole calendar month", () => {
    // 19/12/2026 is a Saturday.
    expect(periodDates("2026-12-19", "week")).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    expect(periodDates("2026-12-19", "week", 0)[0]).toBe("2026-12-13");
    const feb = periodDates("2028-02-10", "month");
    expect(feb).toHaveLength(29); // leap year
    expect(feb.at(-1)).toBe("2028-02-29");
  });

  it("moves to the previous and next period, across years", () => {
    expect(shiftPeriod("2026-12-19", "week", 1)).toBe("2026-12-21");
    expect(shiftPeriod("2026-12-19", "month", 1)).toBe("2027-01-01");
    expect(shiftPeriod("2026-01-15", "month", -1)).toBe("2025-12-01");
  });
});

describe("summaries", () => {
  const dates = periodDates("2026-12-19", "week");
  const days = historyDays(
    dates,
    [entry("2026-12-14", 1800), entry("2026-12-14", 200), entry("2026-12-16", 2400, 30)],
    [target("2020-01-01", 2000), target("2026-12-16", 2200)],
  );

  it("totals each day and uses the target in force on it", () => {
    expect(days[0].totals?.values.energy_kcal).toBe(2000);
    expect(days[0].target?.calories_kcal).toBe(2000);
    expect(days[1].totals).toBeNull();
    expect(days[2].target?.calories_kcal).toBe(2200);
  });

  it("averages only the days with something logged", () => {
    const s = summarise(days);
    expect(s.loggedDays).toBe(2);
    expect(s.average?.energy_kcal).toBe(2200); // (2000 + 2400) / 2, not / 7
    expect(s.average?.protein_g).toBe(25); // (20 + 30) / 2
    expect(s.averageTarget?.energy_kcal).toBe(2100);
    expect(s.incomplete).toBe(false);
  });

  it("returns nothing for a period with nothing logged, and flags missing values", () => {
    expect(summarise(historyDays(dates, [], [])).average).toBeNull();
    expect(summarise(historyDays(dates, [entry("2026-12-15", null)], [])).incomplete).toBe(true);
  });

  it("splits a month into weeks", () => {
    const month = historyDays(periodDates("2026-12-01", "month"), [entry("2026-12-01", 1000)], []);
    const weeks = weeksOf(month);
    expect(weeks[0]).toMatchObject({ weekStart: "2026-11-30", from: "2026-12-01", to: "2026-12-06" });
    expect(weeks[0].summary.loggedDays).toBe(1);
    expect(weeks.at(-1)?.to).toBe("2026-12-31");
  });
});
