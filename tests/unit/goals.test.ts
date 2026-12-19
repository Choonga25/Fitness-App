import { describe, expect, it } from "vitest";
import {
  canChangeStatus,
  daysRemaining,
  defaultGoalTitle,
  goalInputSchema,
  goalProgress,
  startingValue,
  type GoalInput,
} from "@/lib/domain/goals";

const base: GoalInput = {
  goalType: "body_weight",
  fitnessGoal: null,
  title: "",
  targetValue: 82,
  targetUnit: "kg",
  startDate: "2026-12-15",
  targetDate: null,
  notes: null,
};

describe("goal validation", () => {
  it("accepts a sensible goal", () => {
    expect(goalInputSchema.safeParse(base).success).toBe(true);
  });
  it("needs a target in range for measurable goals", () => {
    expect(goalInputSchema.safeParse({ ...base, targetValue: null }).success).toBe(false);
    expect(goalInputSchema.safeParse({ ...base, targetValue: 10 }).success).toBe(false);
    expect(goalInputSchema.safeParse({ ...base, goalType: "daily_steps", targetValue: 10000 }).success).toBe(true);
  });
  it("needs a fitness goal choice and a milestone description", () => {
    expect(goalInputSchema.safeParse({ ...base, goalType: "fitness_goal", targetValue: null }).success).toBe(false);
    expect(
      goalInputSchema.safeParse({ ...base, goalType: "fitness_goal", fitnessGoal: "fat_loss", targetValue: null })
        .success,
    ).toBe(true);
    expect(goalInputSchema.safeParse({ ...base, goalType: "milestone", targetValue: null }).success).toBe(false);
    expect(
      goalInputSchema.safeParse({ ...base, goalType: "milestone", title: "First chin-up", targetValue: null }).success,
    ).toBe(true);
  });
  it("rejects a target date before the start date", () => {
    expect(goalInputSchema.safeParse({ ...base, targetDate: "2026-12-01" }).success).toBe(false);
  });
});

describe("goal progress", () => {
  it("measures weight loss and gain from the starting value", () => {
    expect(goalProgress("towards", { start: 90, current: 86, target: 82 })).toBe(0.5);
    expect(goalProgress("towards", { start: 70, current: 72.5, target: 75 })).toBe(0.5);
  });
  it("clamps overshoot and moving the wrong way", () => {
    expect(goalProgress("towards", { start: 90, current: 80, target: 82 })).toBe(1);
    expect(goalProgress("towards", { start: 90, current: 92, target: 82 })).toBe(0);
  });
  it("treats missing data as unknown, not zero", () => {
    expect(goalProgress("towards", { start: null, current: 86, target: 82 })).toBeNull();
    expect(goalProgress("at_least", { current: null, target: 10000 })).toBeNull();
    expect(goalProgress("none", { current: 1, target: 1 })).toBeNull();
  });
  it("measures counts against the target", () => {
    expect(goalProgress("at_least", { current: 7500, target: 10000 })).toBe(0.75);
    expect(goalProgress("at_least", { current: 5, target: 4 })).toBe(1);
  });
  it("picks the starting reading around the start date", () => {
    const readings = [
      { date: "2026-12-01", value: 91 },
      { date: "2026-12-10", value: 90 },
      { date: "2026-12-20", value: 88 },
    ];
    expect(startingValue(readings, "2026-12-15")).toBe(90);
    expect(startingValue(readings, "2026-11-01")).toBe(91);
    expect(startingValue([], "2026-12-15")).toBeNull();
  });
});

describe("goal helpers", () => {
  it("only allows changes that keep history", () => {
    expect(canChangeStatus("active", "paused")).toBe(true);
    expect(canChangeStatus("paused", "active")).toBe(true);
    expect(canChangeStatus("completed", "active")).toBe(false);
    expect(canChangeStatus("superseded", "active")).toBe(false);
  });
  it("names goals readably", () => {
    expect(defaultGoalTitle({ goalType: "daily_steps", fitnessGoal: null, targetValue: 10000 })).toBe(
      "10,000 steps a day",
    );
    expect(defaultGoalTitle({ goalType: "fitness_goal", fitnessGoal: "recomposition", targetValue: null })).toBe(
      "Body recomposition",
    );
  });
  it("counts days to the target date across daylight saving", () => {
    expect(daysRemaining("2026-12-15", "2027-04-10")).toBe(116);
    expect(daysRemaining("2026-12-15", null)).toBeNull();
    expect(daysRemaining("2026-12-15", "2026-12-14")).toBe(-1);
  });
});
