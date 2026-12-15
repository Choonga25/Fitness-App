/**
 * Date helpers that work in the user's time zone (default Australia/Sydney)
 * and handle daylight saving correctly (PROJECT_SPEC.md §4).
 *
 * Calendar days are passed around as ISO date strings ("2026-12-15") so they
 * never shift when converted between time zones. Instants are Date objects.
 */
import { TZDate } from "@date-fns/tz";
import { addDays as addDaysFns, format as formatFns } from "date-fns";

export const DEFAULT_TIMEZONE = "Australia/Sydney";

export type IsoDate = string; // YYYY-MM-DD
export type DateFormat = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value: string): value is IsoDate {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function parts(date: IsoDate): [number, number, number] {
  if (!isIsoDate(date)) throw new RangeError(`Invalid ISO date: ${date}`);
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

/** The calendar date at `now` in the given time zone. */
export function todayIn(timezone = DEFAULT_TIMEZONE, now: Date = new Date()): IsoDate {
  return formatFns(new TZDate(now, timezone), "yyyy-MM-dd");
}

/** The calendar date of an instant in the given time zone. */
export function dateOf(instant: Date, timezone = DEFAULT_TIMEZONE): IsoDate {
  return todayIn(timezone, instant);
}

/** Start (inclusive) and end (exclusive) instants of a calendar day in a time zone. */
export function dayBounds(date: IsoDate, timezone = DEFAULT_TIMEZONE): { start: Date; end: Date } {
  const [y, m, d] = parts(date);
  const start = new TZDate(y, m - 1, d, timezone);
  const next = addDays(date, 1);
  const [ny, nm, nd] = parts(next);
  const end = new TZDate(ny, nm - 1, nd, timezone);
  return { start: new Date(start.getTime()), end: new Date(end.getTime()) };
}

/** Length of a calendar day in hours: 23 or 25 on daylight saving changeover days. */
export function hoursInDay(date: IsoDate, timezone = DEFAULT_TIMEZONE): number {
  const { start, end } = dayBounds(date, timezone);
  return (end.getTime() - start.getTime()) / 3_600_000;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const [y, m, d] = parts(date);
  const result = addDaysFns(new Date(Date.UTC(y, m - 1, d, 12)), days);
  return result.toISOString().slice(0, 10);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: IsoDate): number {
  const [y, m, d] = parts(date);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day;
}

/**
 * First day of the week containing `date`. weekStartsOn uses JavaScript
 * numbering (0 = Sunday, 1 = Monday), default Monday (§4).
 */
export function startOfWeek(date: IsoDate, weekStartsOn = 1): IsoDate {
  const [y, m, d] = parts(date);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const diff = (day - weekStartsOn + 7) % 7;
  return addDays(date, -diff);
}

/** The seven dates of the week containing `date`. */
export function weekDates(date: IsoDate, weekStartsOn = 1): IsoDate[] {
  const start = startOfWeek(date, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function formatDate(date: IsoDate, format: DateFormat = "DD/MM/YYYY"): string {
  const [y, m, d] = date.split("-");
  if (!isIsoDate(date)) throw new RangeError(`Invalid ISO date: ${date}`);
  switch (format) {
    case "DD/MM/YYYY":
      return `${d}/${m}/${y}`;
    case "MM/DD/YYYY":
      return `${m}/${d}/${y}`;
    case "YYYY-MM-DD":
      return date;
  }
}

/** Long form for headings, e.g. "Tuesday 15 December 2026". */
export function formatLongDate(date: IsoDate, locale = "en-AU"): string {
  const [y, m, d] = parts(date);
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Parses a date typed in the given display format. Returns null if invalid. */
export function parseDisplayDate(input: string, format: DateFormat = "DD/MM/YYYY"): IsoDate | null {
  const trimmed = input.trim();
  let y: string, m: string, d: string;
  if (format === "YYYY-MM-DD") {
    return isIsoDate(trimmed) ? trimmed : null;
  }
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  if (format === "DD/MM/YYYY") [, d, m, y] = match;
  else [, m, d, y] = match;
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}
