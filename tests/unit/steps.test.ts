import { describe, expect, it } from "vitest";
import { goalOn, periodStats, stepBars, stepEntrySchema, stepsByDay, type StepGoal } from "@/lib/domain/steps";

const goal = (target: number, start: string, status = "superseded"): StepGoal => ({
  target_value: target,
  start_date: start,
  status,
  created_at: `${start}T00:00:00Z`,
});

describe("steps", () => {
  it("uses one count per day and never adds sources together", () => {
    const by = stepsByDay([
      { step_date: "2026-12-01", steps: 8000, source: "apple_health", is_preferred: false },
      { step_date: "2026-12-01", steps: 7500, source: "manual", is_preferred: true },
      { step_date: "2026-12-02", steps: 6000, source: "apple_health", is_preferred: false },
      { step_date: "2026-12-02", steps: 9000, source: "apple_health", is_preferred: false },
    ]);
    expect(by.get("2026-12-01")).toBe(7500);
    expect(by.get("2026-12-02")).toBe(9000);
  });

  it("judges each day against the goal that applied then", () => {
    const goals = [
      goal(8000, "2026-11-01"),
      goal(10000, "2026-12-10", "active"),
      goal(20000, "2026-12-05", "cancelled"),
    ];
    expect(goalOn(goals, "2026-10-31")).toBeNull();
    expect(goalOn(goals, "2026-12-09")).toBe(8000);
    expect(goalOn(goals, "2026-12-10")).toBe(10000);

    const by = new Map([
      ["2026-12-08", 9000],
      ["2026-12-09", 7000],
      ["2026-12-11", 9000],
    ]);
    const s = periodStats(by, goals, "2026-12-08", "2026-12-14");
    expect(s).toMatchObject({ daysLogged: 3, total: 25000, average: 8333, daysWithGoal: 3, daysGoalMet: 1 });
    expect(s.goalRate).toBeCloseTo(1 / 3);
  });

  it("leaves days without a count out of averages instead of counting zero", () => {
    const s = periodStats(new Map([["2026-12-01", 10000]]), [], "2026-12-01", "2026-12-07");
    expect(s.average).toBe(10000);
    expect(s.goalRate).toBeNull();
    expect(periodStats(new Map(), [], "2026-12-01", "2026-12-07").average).toBeNull();
  });

  it("builds day, week and month bars up to today", () => {
    const by = new Map([
      ["2026-12-21", 10000],
      ["2026-12-22", 6000],
      ["2026-11-03", 5000],
    ]);
    const days = stepBars(by, [], "days", "2026-12-22");
    expect(days).toHaveLength(30);
    expect(days.at(-1)).toMatchObject({ start: "2026-12-22", value: 6000 });
    expect(days.at(-3)!.value).toBeNull();
    const weeks = stepBars(by, [], "weeks", "2026-12-22");
    expect(weeks).toHaveLength(12);
    expect(weeks.at(-1)).toMatchObject({ start: "2026-12-21", end: "2026-12-22", value: 8000 });
    const months = stepBars(by, [], "months", "2026-12-22");
    expect(months).toHaveLength(12);
    expect(months[0].start).toBe("2026-01-01");
    expect(months.at(-2)).toMatchObject({ start: "2026-11-01", end: "2026-11-30", value: 5000 });
    expect(months.at(-1)).toMatchObject({ end: "2026-12-22", value: 8000 });
  });

  it("checks entries", () => {
    expect(stepEntrySchema.safeParse({ step_date: "2026-12-01", steps: 12345 }).success).toBe(true);
    expect(stepEntrySchema.safeParse({ step_date: "2026-12-01", steps: 1.5 }).success).toBe(false);
    expect(stepEntrySchema.safeParse({ step_date: "2026-12-01", steps: 300000 }).success).toBe(false);
  });
});
