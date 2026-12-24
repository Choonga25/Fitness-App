/**
 * Daily steps (PROJECT_SPEC.md §17). One count per day: the row marked as
 * preferred, so counts from several sources or devices are never added
 * together (§17, §18). Each day is judged against the step goal that applied
 * on that day, so a new goal doesn't rewrite history.
 */
import { z } from "zod";
import { addDays, isIsoDate, startOfWeek, type IsoDate } from "./dates";

export interface StepRow {
  step_date: IsoDate;
  steps: number;
  source: string;
  is_preferred: boolean;
}

/** The day's count: the preferred row, else the highest count from any one source. */
export function stepsByDay(rows: readonly StepRow[]): Map<IsoDate, number> {
  const out = new Map<IsoDate, { steps: number; preferred: boolean }>();
  for (const r of rows) {
    const cur = out.get(r.step_date);
    if (!cur || (r.is_preferred && !cur.preferred) || (r.is_preferred === cur.preferred && r.steps > cur.steps))
      out.set(r.step_date, { steps: r.steps, preferred: r.is_preferred });
  }
  return new Map([...out].map(([d, v]) => [d, v.steps]));
}

export interface StepGoal {
  target_value: number | null;
  start_date: IsoDate;
  status: string;
  created_at: string;
}

/** The step goal that applied on a date: the latest one started on or before it, ignoring cancelled goals. */
export function goalOn(goals: readonly StepGoal[], date: IsoDate): number | null {
  const g = goals
    .filter((x) => x.status !== "cancelled" && x.target_value !== null && x.start_date <= date)
    .sort((a, b) => b.start_date.localeCompare(a.start_date) || b.created_at.localeCompare(a.created_at))[0];
  return g ? Number(g.target_value) : null;
}

export interface PeriodStats {
  /** Days in the period with a count. */
  daysLogged: number;
  /** Average of the days with a count; days without one aren't counted as zero. */
  average: number | null;
  total: number;
  /** Days that had a goal and a count. */
  daysWithGoal: number;
  daysGoalMet: number;
  /** Share of those days that met the goal, 0 to 1. */
  goalRate: number | null;
}

export function periodStats(
  byDay: ReadonlyMap<IsoDate, number>,
  goals: readonly StepGoal[],
  from: IsoDate,
  to: IsoDate,
): PeriodStats {
  let total = 0;
  let daysLogged = 0;
  let daysWithGoal = 0;
  let daysGoalMet = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const steps = byDay.get(d);
    if (steps === undefined) continue;
    daysLogged++;
    total += steps;
    const goal = goalOn(goals, d);
    if (goal !== null) {
      daysWithGoal++;
      if (steps >= goal) daysGoalMet++;
    }
  }
  return {
    daysLogged,
    total,
    average: daysLogged ? Math.round(total / daysLogged) : null,
    daysWithGoal,
    daysGoalMet,
    goalRate: daysWithGoal ? daysGoalMet / daysWithGoal : null,
  };
}

export type StepView = "days" | "weeks" | "months";

export interface StepBar {
  /** First day of the bar's day, week or month. */
  start: IsoDate;
  end: IsoDate;
  /** Steps on the day, or the average of logged days in the week or month. */
  value: number | null;
  /** The goal that applied (the day's goal, or the goal on the bar's last day). */
  goal: number | null;
  stats: PeriodStats;
}

const monthStart = (d: IsoDate) => `${d.slice(0, 7)}-01`;
const nextMonth = (d: IsoDate) => {
  const [y, m] = d.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
};

/** Bars for the last 30 days, 12 weeks or 12 months up to today. */
export function stepBars(
  byDay: ReadonlyMap<IsoDate, number>,
  goals: readonly StepGoal[],
  view: StepView,
  today: IsoDate,
  weekStartsOn = 1,
): StepBar[] {
  const bars: StepBar[] = [];
  if (view === "days") {
    for (let i = 29; i >= 0; i--) {
      const d = addDays(today, -i);
      const stats = periodStats(byDay, goals, d, d);
      bars.push({ start: d, end: d, value: byDay.get(d) ?? null, goal: goalOn(goals, d), stats });
    }
    return bars;
  }
  if (view === "weeks") {
    const thisWeek = startOfWeek(today, weekStartsOn);
    for (let i = 11; i >= 0; i--) {
      const start = addDays(thisWeek, -7 * i);
      const end = addDays(start, 6) > today ? today : addDays(start, 6);
      const stats = periodStats(byDay, goals, start, end);
      bars.push({ start, end, value: stats.average, goal: goalOn(goals, end), stats });
    }
    return bars;
  }
  let start = monthStart(today);
  const months: IsoDate[] = [start];
  for (let i = 0; i < 11; i++) {
    start = monthStart(addDays(start, -1));
    months.unshift(start);
  }
  for (const m of months) {
    const last = addDays(nextMonth(m), -1);
    const end = last > today ? today : last;
    const stats = periodStats(byDay, goals, m, end);
    bars.push({ start: m, end, value: stats.average, goal: goalOn(goals, end), stats });
  }
  return bars;
}

export const stepEntrySchema = z.object({
  step_date: z.string().refine(isIsoDate, "Enter a valid date."),
  steps: z
    .number({ error: "Enter your steps." })
    .int("Enter a whole number of steps.")
    .min(0, "Steps can't be negative.")
    .max(200000, "That's more than 200,000 steps. Check the number."),
});
