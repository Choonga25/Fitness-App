/**
 * Nutrition history (PROJECT_SPEC.md §7): daily totals over a week or month,
 * and averages. Averages use only days with something logged, because a day
 * with nothing logged is unknown, not zero calories.
 */
import { addDays, startOfWeek, type IsoDate } from "./dates";
import { activeTargetOn } from "./energy";
import { sumEntries, type NutrientValues, type Totals } from "./nutrition";

export type HistoryPeriod = "week" | "month";

export interface DayTarget {
  effective_from: string;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface HistoryDay {
  date: IsoDate;
  /** null when nothing was logged that day. */
  totals: Totals | null;
  target: DayTarget | null;
}

export const MACROS = ["energy_kcal", "protein_g", "carbs_g", "fat_g"] as const;
export type Macro = (typeof MACROS)[number];

/** The dates in the week or calendar month containing a date. */
export function periodDates(date: IsoDate, period: HistoryPeriod, weekStartsOn = 1): IsoDate[] {
  if (period === "week") {
    const start = startOfWeek(date, weekStartsOn);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  const first = `${date.slice(0, 7)}-01`;
  const dates: IsoDate[] = [];
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) dates.push(d);
  return dates;
}

/** The first day of the previous (-1) or next (+1) week or month. */
export function shiftPeriod(date: IsoDate, period: HistoryPeriod, direction: -1 | 1, weekStartsOn = 1): IsoDate {
  if (period === "week") return addDays(startOfWeek(date, weekStartsOn), 7 * direction);
  const [y, m] = date.split("-").map(Number);
  const month = m - 1 + direction;
  const year = y + Math.floor(month / 12);
  return `${year}-${String((((month % 12) + 12) % 12) + 1).padStart(2, "0")}-01`;
}

/** One row per date with that day's totals and the target in force on it. */
export function historyDays(
  dates: readonly IsoDate[],
  entries: readonly (NutrientValues & { entry_date: string })[],
  targets: readonly DayTarget[],
): HistoryDay[] {
  const byDate = new Map<string, NutrientValues[]>();
  for (const e of entries) byDate.set(e.entry_date, [...(byDate.get(e.entry_date) ?? []), e]);
  return dates.map((date) => {
    const logged = byDate.get(date);
    return { date, totals: logged?.length ? sumEntries(logged) : null, target: activeTargetOn(targets, date) };
  });
}

export interface PeriodSummary {
  loggedDays: number;
  /** Average per logged day, or null when nothing was logged. */
  average: Record<Macro, number> | null;
  /** Average of the targets in force on the logged days, or null when none had a target. */
  averageTarget: Record<Macro, number> | null;
  /** True when any logged day's total is missing a value for a macro. */
  incomplete: boolean;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export function summarise(days: readonly HistoryDay[]): PeriodSummary {
  const logged = days.filter((d) => d.totals !== null);
  if (logged.length === 0) return { loggedDays: 0, average: null, averageTarget: null, incomplete: false };
  const average = Object.fromEntries(
    MACROS.map((m) => [m, r1(logged.reduce((s, d) => s + d.totals!.values[m], 0) / logged.length)]),
  ) as Record<Macro, number>;
  average.energy_kcal = Math.round(average.energy_kcal);
  const withTarget = logged.filter((d) => d.target);
  const targetKey: Record<Macro, keyof DayTarget> = {
    energy_kcal: "calories_kcal",
    protein_g: "protein_g",
    carbs_g: "carbs_g",
    fat_g: "fat_g",
  };
  const averageTarget = withTarget.length
    ? (Object.fromEntries(
        MACROS.map((m) => [
          m,
          r1(withTarget.reduce((s, d) => s + Number(d.target![targetKey[m]]), 0) / withTarget.length),
        ]),
      ) as Record<Macro, number>)
    : null;
  if (averageTarget) averageTarget.energy_kcal = Math.round(averageTarget.energy_kcal);
  return {
    loggedDays: logged.length,
    average,
    averageTarget,
    incomplete: logged.some((d) => MACROS.some((m) => d.totals!.incomplete.has(m))),
  };
}

/** For a month: each week (by the owner's week start) that overlaps it, with its summary. */
export function weeksOf(days: readonly HistoryDay[], weekStartsOn = 1) {
  const groups = new Map<string, HistoryDay[]>();
  for (const d of days) {
    const key = startOfWeek(d.date, weekStartsOn);
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups.entries()].map(([weekStart, ds]) => ({
    weekStart,
    from: ds[0].date,
    to: ds[ds.length - 1].date,
    summary: summarise(ds),
  }));
}
