/**
 * Goals management (PROJECT_SPEC.md §25). Pure helpers for goal types,
 * validation and progress. Values are stored in metric.
 */
import { z } from "zod";
import type { FitnessGoal } from "./energy";

export const goalTypes = [
  "fitness_goal",
  "body_weight",
  "body_fat",
  "daily_steps",
  "daily_cardio_minutes",
  "weekly_cardio_minutes",
  "weekly_workouts",
  "milestone",
] as const;
export type GoalType = (typeof goalTypes)[number];
export type GoalStatus = "active" | "paused" | "completed" | "superseded" | "cancelled";

/** How progress is measured: towards a target from a starting value, or reaching a count in a period. */
export type ProgressKind = "towards" | "at_least" | "none";

export const goalTypeInfo: Record<
  GoalType,
  { label: string; unit: string | null; progress: ProgressKind; min?: number; max?: number; period?: string }
> = {
  fitness_goal: { label: "Current fitness goal", unit: null, progress: "none" },
  body_weight: { label: "Target body weight", unit: "kg", progress: "towards", min: 30, max: 300 },
  body_fat: { label: "Target body fat", unit: "%", progress: "towards", min: 3, max: 60 },
  daily_steps: { label: "Daily steps", unit: "steps", progress: "at_least", min: 500, max: 100000, period: "today" },
  daily_cardio_minutes: {
    label: "Daily cardio",
    unit: "min",
    progress: "at_least",
    min: 5,
    max: 600,
    period: "today",
  },
  weekly_cardio_minutes: {
    label: "Weekly cardio",
    unit: "min",
    progress: "at_least",
    min: 5,
    max: 3000,
    period: "this week",
  },
  weekly_workouts: {
    label: "Weekly workouts",
    unit: "workouts",
    progress: "at_least",
    min: 1,
    max: 14,
    period: "this week",
  },
  milestone: { label: "Milestone", unit: null, progress: "none" },
};

export const fitnessGoalLabels: Record<FitnessGoal, string> = {
  fat_loss: "Fat loss",
  maintenance: "Maintenance",
  muscle_gain: "Muscle gain",
  recomposition: "Body recomposition",
};

export const statusLabels: Record<GoalStatus, string> = {
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  superseded: "Changed",
  cancelled: "Cancelled",
};

/** Status changes the owner can make. Changed, completed and cancelled goals are kept as history. */
export const allowedStatusChanges: Record<GoalStatus, GoalStatus[]> = {
  active: ["paused", "completed", "cancelled"],
  paused: ["active", "completed", "cancelled"],
  completed: [],
  superseded: [],
  cancelled: [],
};

export function canChangeStatus(from: GoalStatus, to: GoalStatus): boolean {
  return allowedStatusChanges[from].includes(to);
}

export const goalInputSchema = z
  .object({
    goalType: z.enum(goalTypes),
    fitnessGoal: z.enum(["fat_loss", "maintenance", "muscle_gain", "recomposition"]).nullable(),
    title: z.string().trim().max(120, "Keep the name to 120 characters or less."),
    targetValue: z.number().nullable(),
    targetUnit: z.string().trim().max(20).nullable(),
    startDate: z.iso.date("Choose a valid start date."),
    targetDate: z.iso.date("Choose a valid target date.").nullable(),
    notes: z.string().trim().max(500, "Notes must be 500 characters or less.").nullable(),
  })
  .superRefine((g, ctx) => {
    const info = goalTypeInfo[g.goalType];
    if (g.goalType === "fitness_goal" && !g.fitnessGoal) {
      ctx.addIssue({ code: "custom", path: ["fitnessGoal"], message: "Choose a fitness goal." });
    }
    if (g.goalType === "milestone" && g.title.length === 0) {
      ctx.addIssue({ code: "custom", path: ["title"], message: "Describe the milestone." });
    }
    if (info.min !== undefined) {
      if (g.targetValue === null || Number.isNaN(g.targetValue)) {
        ctx.addIssue({ code: "custom", path: ["targetValue"], message: "Enter a target." });
      } else if (g.targetValue < info.min || g.targetValue > (info.max ?? Infinity)) {
        ctx.addIssue({
          code: "custom",
          path: ["targetValue"],
          message: `Enter a target between ${info.min.toLocaleString("en-AU")} and ${info.max!.toLocaleString("en-AU")}.`,
        });
      }
    }
    if (g.targetDate && g.targetDate < g.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["targetDate"],
        message: "The target date can't be before the start date.",
      });
    }
  });

export type GoalInput = z.infer<typeof goalInputSchema>;

/** A readable default name for a goal, used when no name is given. */
export function defaultGoalTitle(g: Pick<GoalInput, "goalType" | "fitnessGoal" | "targetValue">): string {
  const v = g.targetValue?.toLocaleString("en-AU");
  switch (g.goalType) {
    case "fitness_goal":
      return g.fitnessGoal ? fitnessGoalLabels[g.fitnessGoal] : "Fitness goal";
    case "body_weight":
      return `Reach ${v} kg`;
    case "body_fat":
      return `Reach ${v}% body fat`;
    case "daily_steps":
      return `${v} steps a day`;
    case "daily_cardio_minutes":
      return `${v} minutes of cardio a day`;
    case "weekly_cardio_minutes":
      return `${v} minutes of cardio a week`;
    case "weekly_workouts":
      return `${v} workouts a week`;
    case "milestone":
      return "Milestone";
  }
}

/**
 * Progress from 0 to 1, or null when there isn't enough data. Missing data is
 * never treated as zero progress (§23).
 */
export function goalProgress(
  kind: ProgressKind,
  values: { start?: number | null; current?: number | null; target?: number | null },
): number | null {
  const { start, current, target } = values;
  if (kind === "none" || current == null || target == null) return null;
  if (kind === "at_least") return target <= 0 ? null : Math.min(Math.max(current / target, 0), 1);
  if (start == null) return null;
  if (start === target) return current === target ? 1 : 0;
  return Math.min(Math.max((start - current) / (start - target), 0), 1);
}

/** The value to measure "towards" progress from: the last reading on or before the start date, else the first after it. */
export function startingValue(readings: readonly { date: string; value: number }[], startDate: string): number | null {
  let before: { date: string; value: number } | null = null;
  let after: { date: string; value: number } | null = null;
  for (const r of readings) {
    if (r.date <= startDate) {
      if (!before || r.date > before.date) before = r;
    } else if (!after || r.date < after.date) after = r;
  }
  return (before ?? after)?.value ?? null;
}

/** Days left until a target date, or null without one. Negative when overdue. */
export function daysRemaining(today: string, targetDate: string | null): number | null {
  if (!targetDate) return null;
  return Math.round((Date.parse(`${targetDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}
