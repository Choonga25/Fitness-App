/**
 * Private injection diary (PROJECT_SPEC.md §21).
 *
 * Record keeping only. These helpers work out when entries are due from the
 * schedule the user typed in from their clinician, and flag records whose
 * numbers don't agree. They never suggest a dose, a change to a dose, or what
 * to do about a missed entry.
 */
import { TZDate } from "@date-fns/tz";
import { addDays, daysBetween, isoWeekday, startOfWeek, type IsoDate } from "./dates";

export const medicationStatuses = ["scheduled", "completed", "missed", "skipped", "rescheduled"] as const;
export type MedicationStatus = (typeof medicationStatuses)[number];

export const statusLabels: Record<MedicationStatus, string> = {
  scheduled: "Scheduled",
  completed: "Completed",
  missed: "Missed",
  skipped: "Skipped",
  rescheduled: "Rescheduled",
};

/** Common sites to pick from; any other site can be typed in. */
export const injectionSites = [
  "Left glute",
  "Right glute",
  "Left ventrogluteal",
  "Right ventrogluteal",
  "Left deltoid",
  "Right deltoid",
  "Left thigh",
  "Right thigh",
  "Left abdomen",
  "Right abdomen",
] as const;

export interface MedicationSchedule {
  id: string;
  medicationName: string;
  concentrationMgPerMl: number | null;
  plannedDoseMg: number | null;
  plannedVolumeMl: number | null;
  /** Every N days from the start date, or null when weekdays are used. */
  intervalDays: number | null;
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  weekdays: number[] | null;
  /** "HH:MM" in the user's time zone, or null for no set time. */
  timeOfDay: string | null;
  startDate: IsoDate;
  endDate: IsoDate | null;
  isActive: boolean;
  reminderEnabled: boolean;
  reminderMinutesBefore: number | null;
  notes: string | null;
}

export interface MedicationEntry {
  id: string;
  scheduleId: string | null;
  medicationName: string;
  status: MedicationStatus;
  /** ISO instants. */
  scheduledAt: string | null;
  actualAt: string | null;
  rescheduledTo: string | null;
  doseMg: number | null;
  volumeMl: number | null;
  concentrationMgPerMl: number | null;
  injectionSite: string | null;
  needsReview: boolean;
  reviewReason: string | null;
  notes: string | null;
}

/** The instant of a local date and "HH:MM" time in a time zone (handles daylight saving). */
export function localInstant(date: IsoDate, time: string | null, timezone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = (time ?? "09:00").split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, hh, mm, timezone).getTime());
}

/** The local "YYYY-MM-DD" and "HH:MM" of an instant in a time zone. */
export function localParts(instant: string | Date, timezone: string): { date: IsoDate; time: string } {
  const t = new TZDate(new Date(instant).getTime(), timezone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`,
    time: `${pad(t.getHours())}:${pad(t.getMinutes())}`,
  };
}

/** Dates on which a schedule falls, between two dates inclusive. */
export function scheduleDates(s: MedicationSchedule, from: IsoDate, to: IsoDate): IsoDate[] {
  if (!s.isActive) return [];
  const start = from > s.startDate ? from : s.startDate;
  const end = s.endDate && s.endDate < to ? s.endDate : to;
  if (start > end) return [];
  const out: IsoDate[] = [];
  if (s.intervalDays) {
    const offset = daysBetween(s.startDate, start);
    const first = Math.ceil(offset / s.intervalDays) * s.intervalDays;
    for (let d = addDays(s.startDate, first); d <= end; d = addDays(d, s.intervalDays)) out.push(d);
    return out;
  }
  const days = new Set(s.weekdays ?? []);
  if (!days.size) return [];
  for (let d = start; d <= end; d = addDays(d, 1)) if (days.has(isoWeekday(d))) out.push(d);
  return out;
}

/** One due entry: either worked out from a schedule or a saved scheduled record. */
export interface DueEntry {
  key: string;
  scheduleId: string | null;
  /** The saved record, when there is one. */
  entryId: string | null;
  medicationName: string;
  scheduledAt: string;
  plannedDoseMg: number | null;
  plannedVolumeMl: number | null;
  concentrationMgPerMl: number | null;
}

const sameInstant = (a: string | null, b: string) => !!a && new Date(a).getTime() === new Date(b).getTime();

/**
 * Entries due between two dates that haven't been recorded yet: schedule
 * dates with no record at that time, plus saved records still marked
 * scheduled (one-off entries and rescheduled ones). Sorted by time.
 */
export function dueEntries(
  schedules: readonly MedicationSchedule[],
  entries: readonly MedicationEntry[],
  from: IsoDate,
  to: IsoDate,
  timezone: string,
): DueEntry[] {
  const live = entries.filter((e) => e.scheduledAt);
  const out: DueEntry[] = [];
  for (const s of schedules) {
    for (const date of scheduleDates(s, from, to)) {
      const at = localInstant(date, s.timeOfDay, timezone).toISOString();
      if (live.some((e) => e.scheduleId === s.id && sameInstant(e.scheduledAt, at))) continue;
      out.push({
        key: `${s.id}:${at}`,
        scheduleId: s.id,
        entryId: null,
        medicationName: s.medicationName,
        scheduledAt: at,
        plannedDoseMg: s.plannedDoseMg,
        plannedVolumeMl: s.plannedVolumeMl,
        concentrationMgPerMl: s.concentrationMgPerMl,
      });
    }
  }
  const byId = new Map(schedules.map((s) => [s.id, s]));
  for (const e of live) {
    if (e.status !== "scheduled") continue;
    const d = localParts(e.scheduledAt!, timezone).date;
    if (d < from || d > to) continue;
    const s = e.scheduleId ? byId.get(e.scheduleId) : undefined;
    out.push({
      key: e.id,
      scheduleId: e.scheduleId,
      entryId: e.id,
      medicationName: e.medicationName,
      scheduledAt: e.scheduledAt!,
      plannedDoseMg: e.doseMg ?? s?.plannedDoseMg ?? null,
      plannedVolumeMl: e.volumeMl ?? s?.plannedVolumeMl ?? null,
      concentrationMgPerMl: e.concentrationMgPerMl ?? s?.concentrationMgPerMl ?? null,
    });
  }
  return out.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
}

export interface ReviewRules {
  /** mg vs mL × mg/mL, as a percentage. */
  mismatchPct: number;
  /** Difference from the schedule's planned amount, as a percentage. */
  planPct: number;
  /** Hours between scheduled and actual time. */
  lateHours: number;
}

export const defaultReviewRules: ReviewRules = { mismatchPct: 5, planPct: 1, lateHours: 48 };

const fmt = (n: number, dp: number) => String(Math.round(n * 10 ** dp) / 10 ** dp);
const differs = (a: number, b: number, pct: number) =>
  Math.abs(a - b) > (Math.max(Math.abs(a), Math.abs(b)) * pct) / 100;

/**
 * Reasons a record should be checked. They describe what doesn't match and
 * nothing else: the record is never changed and no action is suggested.
 */
export function reviewReasons(
  e: Pick<MedicationEntry, "status" | "doseMg" | "volumeMl" | "concentrationMgPerMl" | "scheduledAt" | "actualAt">,
  schedule: Pick<MedicationSchedule, "plannedDoseMg" | "plannedVolumeMl" | "concentrationMgPerMl"> | null,
  rules: ReviewRules = defaultReviewRules,
): string[] {
  const out: string[] = [];
  if (e.status !== "completed") return out;
  const { doseMg: mg, volumeMl: ml, concentrationMgPerMl: conc } = e;
  if (mg !== null && ml !== null && conc !== null && differs(mg, ml * conc, rules.mismatchPct))
    out.push(`${fmt(ml, 3)} mL at ${fmt(conc, 2)} mg/mL is ${fmt(ml * conc, 2)} mg, but ${fmt(mg, 2)} mg is recorded.`);
  if (schedule) {
    if (mg !== null && schedule.plannedDoseMg !== null && differs(mg, schedule.plannedDoseMg, rules.planPct))
      out.push(`Recorded ${fmt(mg, 2)} mg; the schedule says ${fmt(schedule.plannedDoseMg, 2)} mg.`);
    if (ml !== null && schedule.plannedVolumeMl !== null && differs(ml, schedule.plannedVolumeMl, rules.planPct))
      out.push(`Recorded ${fmt(ml, 3)} mL; the schedule says ${fmt(schedule.plannedVolumeMl, 3)} mL.`);
    if (
      conc !== null &&
      schedule.concentrationMgPerMl !== null &&
      differs(conc, schedule.concentrationMgPerMl, rules.planPct)
    )
      out.push(
        `Recorded concentration ${fmt(conc, 2)} mg/mL; the schedule says ${fmt(schedule.concentrationMgPerMl, 2)} mg/mL.`,
      );
  }
  if (e.scheduledAt && e.actualAt) {
    const hours = Math.abs(new Date(e.actualAt).getTime() - new Date(e.scheduledAt).getTime()) / 3_600_000;
    if (hours > rules.lateHours) out.push(`Recorded ${fmt(hours / 24, 1)} days from its scheduled time.`);
  }
  return out;
}

/** "250 mg", "1.25 mL", "200 mg/mL" with consistent rounding. */
export const formatMg = (n: number | null) => (n === null ? "" : `${fmt(n, 2)} mg`);
export const formatMl = (n: number | null) => (n === null ? "" : `${fmt(n, 3)} mL`);
export const formatConc = (n: number | null) => (n === null ? "" : `${fmt(n, 2)} mg/mL`);

/** "Every 7 days", "Mon and Thu". */
export function scheduleSummary(s: Pick<MedicationSchedule, "intervalDays" | "weekdays" | "timeOfDay">): string {
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const when = s.intervalDays
    ? s.intervalDays === 1
      ? "Every day"
      : `Every ${s.intervalDays} days`
    : (s.weekdays ?? [])
        .slice()
        .sort((a, b) => a - b)
        .map((d) => names[d - 1])
        .join(", ")
        .replace(/, ([^,]*)$/, " and $1");
  return s.timeOfDay ? `${when} at ${s.timeOfDay}` : when;
}

/** One week's totals from completed records only (§21). */
export interface WeekTotal {
  /** Monday of the week. */
  weekStart: IsoDate;
  completed: number;
  mg: number;
  ml: number;
  /** Completed records with no mg or no mL typed in (left out of that total). */
  missingMg: number;
  missingMl: number;
}

/** The local date a completed record was taken on. */
const takenDate = (e: MedicationEntry, timezone: string) => (e.actualAt ? localParts(e.actualAt, timezone).date : null);

/**
 * Weekly totals, Monday to Sunday in the user's time zone, from completed
 * records only (scheduled, missed and skipped entries never count). Every
 * week from `from` to `to` is listed, newest first, including empty ones.
 */
export function weeklyTotals(
  entries: readonly MedicationEntry[],
  from: IsoDate,
  to: IsoDate,
  timezone: string,
): WeekTotal[] {
  const weeks = new Map<IsoDate, WeekTotal>();
  for (let w = startOfWeek(from, 1); w <= to; w = addDays(w, 7))
    weeks.set(w, { weekStart: w, completed: 0, mg: 0, ml: 0, missingMg: 0, missingMl: 0 });
  for (const e of entries) {
    if (e.status !== "completed") continue;
    const d = takenDate(e, timezone);
    if (!d) continue;
    const week = weeks.get(startOfWeek(d, 1));
    if (!week) continue;
    week.completed += 1;
    if (e.doseMg === null) week.missingMg += 1;
    else week.mg += e.doseMg;
    if (e.volumeMl === null) week.missingMl += 1;
    else week.ml += e.volumeMl;
  }
  return [...weeks.values()]
    .map((w) => ({ ...w, mg: round(w.mg, 2), ml: round(w.ml, 3) }))
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart));
}

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** How often each injection site was recorded and when it was last used. */
export interface SiteUse {
  site: string;
  count: number;
  lastDate: IsoDate;
}

/** Injection site history from completed records, most recently used first. */
export function siteHistory(entries: readonly MedicationEntry[], timezone: string): SiteUse[] {
  const sites = new Map<string, SiteUse>();
  for (const e of entries) {
    if (e.status !== "completed" || !e.injectionSite?.trim()) continue;
    const d = takenDate(e, timezone);
    if (!d) continue;
    const site = e.injectionSite.trim();
    const cur = sites.get(site);
    if (!cur) sites.set(site, { site, count: 1, lastDate: d });
    else {
      cur.count += 1;
      if (d > cur.lastDate) cur.lastDate = d;
    }
  }
  return [...sites.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.count - a.count);
}

/** What a calendar day shows. "due" is a schedule date or saved scheduled record not yet recorded. */
export type CalendarKind = "due" | MedicationStatus;

export interface CalendarItem {
  key: string;
  kind: CalendarKind;
  medicationName: string;
  /** The instant shown: taken time for completed records, scheduled time otherwise. */
  at: string;
  entry: MedicationEntry | null;
  due: DueEntry | null;
}

/**
 * Diary items by local date between two dates: completed records on the day
 * they were taken, missed, skipped and rescheduled records on their scheduled
 * day, and due entries (schedule dates and scheduled records not yet
 * recorded). Scheduled and completed items stay separate.
 */
export function calendarItems(
  schedules: readonly MedicationSchedule[],
  entries: readonly MedicationEntry[],
  from: IsoDate,
  to: IsoDate,
  timezone: string,
): Map<IsoDate, CalendarItem[]> {
  const out = new Map<IsoDate, CalendarItem[]>();
  const add = (date: IsoDate, item: CalendarItem) => {
    if (date < from || date > to) return;
    const list = out.get(date) ?? [];
    list.push(item);
    out.set(date, list);
  };
  for (const e of entries) {
    if (e.status === "scheduled") continue;
    const at = e.status === "completed" ? (e.actualAt ?? e.scheduledAt) : (e.scheduledAt ?? e.actualAt);
    if (!at) continue;
    add(localParts(at, timezone).date, {
      key: e.id,
      kind: e.status,
      medicationName: e.medicationName,
      at,
      entry: e,
      due: null,
    });
  }
  for (const d of dueEntries(schedules, entries, from, to, timezone))
    add(localParts(d.scheduledAt, timezone).date, {
      key: d.key,
      kind: "due",
      medicationName: d.medicationName,
      at: d.scheduledAt,
      entry: null,
      due: d,
    });
  for (const list of out.values()) list.sort((a, b) => a.at.localeCompare(b.at));
  return out;
}

/** The dates of a month grid: whole Monday-to-Sunday weeks covering the month of `date`. */
export function monthGrid(date: IsoDate): IsoDate[] {
  const first = `${date.slice(0, 7)}-01` as IsoDate;
  const [y, m] = date.split("-").map(Number);
  const nextMonth = (m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`) as IsoDate;
  const last = addDays(nextMonth, -1);
  const out: IsoDate[] = [];
  for (let d = startOfWeek(first, 1); d <= addDays(startOfWeek(last, 1), 6); d = addDays(d, 1)) out.push(d);
  return out;
}

const ICS_DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

/**
 * The repeat rule for a schedule in a calendar file: every N days from the
 * start date, or weekly on set weekdays, ending on the end date (local) if any.
 */
export function scheduleRrule(
  s: Pick<MedicationSchedule, "intervalDays" | "weekdays" | "endDate">,
  timezone: string,
): string {
  const base = s.intervalDays
    ? `FREQ=DAILY;INTERVAL=${s.intervalDays}`
    : `FREQ=WEEKLY;BYDAY=${(s.weekdays ?? [])
        .slice()
        .sort((a, b) => a - b)
        .map((d) => ICS_DAYS[d - 1])
        .join(",")}`;
  if (!s.endDate) return base;
  // UNTIL must be in UTC when the start has a time zone: the end of the last local day.
  const until = localInstant(s.endDate, "23:59", timezone).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  return `${base};UNTIL=${until}`;
}
