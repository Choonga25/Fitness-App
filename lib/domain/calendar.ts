/**
 * Unified fitness calendar (PROJECT_SPEC.md §22).
 *
 * Turns records from every part of the app into calendar events. Events
 * that come from another page are edited there; custom events are edited
 * on the calendar. Private diary events can be hidden and are left out of
 * exports unless the user ticks them.
 */
import { activityName, type CardioSession } from "./cardio";
import { addDays, isoWeekday, type IsoDate } from "./dates";
import { buildIcs, type IcsEvent } from "./ics";
import { localParts, type CalendarItem } from "./medication";

export const calendarCategories = [
  "workout",
  "rest_day",
  "meal",
  "cardio",
  "measurement",
  "photo_checkin",
  "medication",
  "custom",
] as const;
export type CalendarCategory = (typeof calendarCategories)[number];

export const calendarCategoryLabels: Record<CalendarCategory, string> = {
  workout: "Workouts",
  rest_day: "Rest days",
  meal: "Planned meals",
  cardio: "Cardio",
  measurement: "Body measurements",
  photo_checkin: "Progress photos",
  medication: "Injection diary",
  custom: "Other events",
};

/** Categories that are private and follow the "hide the diary" setting. */
export const sensitiveCategories: readonly CalendarCategory[] = ["medication"];

export interface UnifiedEvent {
  key: string;
  category: CalendarCategory;
  date: IsoDate;
  /** Local "HH:MM", or null for all day. */
  time: string | null;
  endTime?: string | null;
  title: string;
  detail?: string;
  status?: "planned" | "completed" | "skipped" | "missed" | "due" | "moved";
  /** The page where the event is edited, for events that come from elsewhere. */
  href: string | null;
  sensitive: boolean;
  /** Set for custom events, which are edited on the calendar. */
  customId?: string;
  notes?: string | null;
}

/* ---------------- Builders, one per source ---------------- */

export interface WorkoutSources {
  /** The active programme's weekly pattern with workout names, or null. */
  pattern: { weekday: number; isRest: boolean; name: string | null }[] | null;
  /** Days changed by hand in the planner. */
  scheduled: {
    id: string;
    date: IsoDate;
    isRest: boolean;
    name: string | null;
    status: "planned" | "completed" | "skipped" | "moved";
  }[];
  /** Logged workouts. */
  sessions: {
    id: string;
    date: IsoDate;
    name: string;
    status: "in_progress" | "completed";
    startedAt: string | null;
    durationSeconds: number | null;
  }[];
}

/**
 * Workouts and rest days. Logged workouts always show. Planned workouts and
 * rest days show from today on (the active programme's weekly pattern, or
 * the planner's change for that day), and on past days only where the
 * planner has a day saved and nothing was logged.
 */
export function workoutEvents(
  src: WorkoutSources,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
  timezone: string,
): UnifiedEvent[] {
  const out: UnifiedEvent[] = [];
  const loggedDates = new Set<IsoDate>();
  for (const s of src.sessions) {
    if (s.date < from || s.date > to) continue;
    loggedDates.add(s.date);
    out.push({
      key: `session:${s.id}`,
      category: "workout",
      date: s.date,
      time: s.startedAt ? localParts(s.startedAt, timezone).time : null,
      title: s.name,
      detail:
        s.status === "completed"
          ? s.durationSeconds
            ? `Completed · ${Math.round(s.durationSeconds / 60)} min`
            : "Completed"
          : "In progress",
      status: s.status === "completed" ? "completed" : "planned",
      href: s.status === "completed" ? "/training" : "/training/workout",
      sensitive: false,
    });
  }
  const scheduled = new Map(src.scheduled.map((s) => [s.date, s]));
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (loggedDates.has(d)) continue;
    const s = scheduled.get(d);
    let isRest: boolean;
    let name: string | null;
    let status: UnifiedEvent["status"] = "planned";
    if (s) {
      if (s.status === "moved" || s.status === "completed") continue;
      isRest = s.isRest;
      name = s.name;
      if (s.status === "skipped") status = "skipped";
    } else {
      if (d < today || !src.pattern) continue;
      const p = src.pattern.find((x) => x.weekday === isoWeekday(d));
      if (!p) continue;
      isRest = p.isRest;
      name = p.name;
    }
    if (!isRest && !name) continue;
    out.push({
      key: `plan:${d}`,
      category: isRest ? "rest_day" : "workout",
      date: d,
      time: null,
      title: isRest ? "Rest day" : name!,
      detail: isRest ? undefined : status === "skipped" ? "Skipped" : "Planned",
      status,
      href: "/training",
      sensitive: false,
    });
  }
  return out;
}

export interface PlannedMeal {
  id: string;
  planId: string;
  planUpdatedAt: string;
  date: IsoDate;
  slot: number;
  slotLabel: string | null;
  time: string | null;
  title: string;
  energyKcal: number | null;
}

/**
 * Planned meals. When saved plans overlap, the most recently changed plan
 * wins for each day, as on the dashboard.
 */
export function mealEvents(meals: readonly PlannedMeal[], from: IsoDate, to: IsoDate): UnifiedEvent[] {
  const winner = new Map<IsoDate, { planId: string; at: string }>();
  for (const m of meals) {
    const cur = winner.get(m.date);
    if (!cur || m.planUpdatedAt > cur.at) winner.set(m.date, { planId: m.planId, at: m.planUpdatedAt });
  }
  return meals
    .filter((m) => m.date >= from && m.date <= to && winner.get(m.date)?.planId === m.planId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.slot - b.slot)
    .map((m) => ({
      key: `meal:${m.id}`,
      category: "meal" as const,
      date: m.date,
      time: m.time ? m.time.slice(0, 5) : null,
      title: m.title,
      detail: [m.slotLabel, m.energyKcal !== null ? `${Math.round(m.energyKcal)} kcal` : null]
        .filter(Boolean)
        .join(" · "),
      status: "planned" as const,
      href: "/meal-planner",
      sensitive: false,
    }));
}

export function cardioEvents(
  sessions: readonly (Pick<
    CardioSession,
    "id" | "session_date" | "activity_type" | "custom_activity_name" | "duration_seconds"
  > & { started_at: string | null })[],
  timezone: string,
): UnifiedEvent[] {
  return sessions.map((s) => ({
    key: `cardio:${s.id}`,
    category: "cardio",
    date: s.session_date,
    time: s.started_at ? localParts(s.started_at, timezone).time : null,
    title: activityName(s),
    detail: `${Math.round(s.duration_seconds / 60)} min`,
    status: "completed",
    href: "/cardio",
    sensitive: false,
  }));
}

/** One event per day with measurements: a weigh-in, other measurements, or both. No values are shown. */
export function measurementEvents(rows: readonly { measured_on: IsoDate; measurement_type: string }[]): UnifiedEvent[] {
  const days = new Map<IsoDate, { weight: boolean; other: number }>();
  for (const r of rows) {
    const d = days.get(r.measured_on) ?? { weight: false, other: 0 };
    if (r.measurement_type === "body_weight") d.weight = true;
    else d.other += 1;
    days.set(r.measured_on, d);
  }
  return [...days].map(([date, d]) => ({
    key: `measure:${date}`,
    category: "measurement",
    date,
    time: null,
    title: d.weight && d.other ? "Weigh-in and measurements" : d.weight ? "Weigh-in" : "Measurements",
    detail: d.other ? `${d.other} ${d.other === 1 ? "measurement" : "measurements"}` : undefined,
    status: "completed",
    href: "/body",
    sensitive: false,
  }));
}

/** One event per day with progress photos. */
export function photoEvents(rows: readonly { taken_on: IsoDate }[]): UnifiedEvent[] {
  const days = new Map<IsoDate, number>();
  for (const r of rows) days.set(r.taken_on, (days.get(r.taken_on) ?? 0) + 1);
  return [...days].map(([date, n]) => ({
    key: `photo:${date}`,
    category: "photo_checkin",
    date,
    time: null,
    title: "Progress photo check-in",
    detail: `${n} ${n === 1 ? "photo" : "photos"}`,
    status: "completed",
    href: "/photos",
    sensitive: false,
  }));
}

const diaryStatus: Record<CalendarItem["kind"], UnifiedEvent["status"]> = {
  due: "due",
  scheduled: "due",
  completed: "completed",
  missed: "missed",
  skipped: "skipped",
  rescheduled: "moved",
};
const diaryDetail: Record<CalendarItem["kind"], string> = {
  due: "Due",
  scheduled: "Due",
  completed: "Completed",
  missed: "Missed",
  skipped: "Skipped",
  rescheduled: "Rescheduled",
};

/** Diary items from the injection diary's own calendar, as private events. */
export function medicationEvents(items: Map<IsoDate, CalendarItem[]>, timezone: string): UnifiedEvent[] {
  const out: UnifiedEvent[] = [];
  for (const [date, list] of items)
    for (const i of list)
      out.push({
        key: `med:${i.key}`,
        category: "medication",
        date,
        time: localParts(i.at, timezone).time,
        title: i.medicationName,
        detail: diaryDetail[i.kind],
        status: diaryStatus[i.kind],
        href: "/diary",
        sensitive: true,
      });
  return out;
}

export interface CustomEventRow {
  id: string;
  event_date: IsoDate;
  starts_at: string | null;
  ends_at: string | null;
  all_day: boolean;
  category: CalendarCategory;
  title: string;
  notes: string | null;
  is_sensitive: boolean;
}

/** Events you added on the calendar. */
export function customEvents(rows: readonly CustomEventRow[], timezone: string): UnifiedEvent[] {
  return rows.map((r) => ({
    key: `custom:${r.id}`,
    category: r.category,
    date: r.event_date,
    time: !r.all_day && r.starts_at ? localParts(r.starts_at, timezone).time : null,
    endTime: !r.all_day && r.ends_at ? localParts(r.ends_at, timezone).time : null,
    title: r.title,
    detail: "Your event",
    href: null,
    sensitive: r.is_sensitive || sensitiveCategories.includes(r.category),
    customId: r.id,
    notes: r.notes,
  }));
}

/* ---------------- Filtering, grouping and export ---------------- */

/**
 * Events to show: only the chosen categories, and never private events when
 * the diary is hidden. Sorted by date, all-day first, then by time.
 */
export function visibleEvents(
  events: readonly UnifiedEvent[],
  categories: ReadonlySet<CalendarCategory>,
  hideSensitive: boolean,
): UnifiedEvent[] {
  return events
    .filter((e) => categories.has(e.category) && !(hideSensitive && e.sensitive))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.time ?? "").localeCompare(b.time ?? "") ||
        calendarCategories.indexOf(a.category) - calendarCategories.indexOf(b.category),
    );
}

export function groupByDate(events: readonly UnifiedEvent[]): Map<IsoDate, UnifiedEvent[]> {
  const out = new Map<IsoDate, UnifiedEvent[]>();
  for (const e of events) {
    const list = out.get(e.date) ?? [];
    list.push(e);
    out.set(e.date, list);
  }
  return out;
}

export interface ExportOptions {
  categories: ReadonlySet<CalendarCategory>;
  /** Private diary events are left out unless this is ticked. */
  includePrivate: boolean;
  /** The discreet wording used as the title of private events. */
  privateTitle: string;
  timezone: string;
  appName: string;
  stamp: string;
}

/**
 * A calendar file of events. Private events, when included, use the
 * discreet wording instead of the medication name, because calendars are
 * often shared or synced.
 */
export function calendarIcs(events: readonly UnifiedEvent[], o: ExportOptions): { ics: string; count: number } {
  const chosen = events.filter((e) => o.categories.has(e.category) && (o.includePrivate || !e.sensitive));
  const domain = o.appName.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const ics: IcsEvent[] = chosen.map((e) => ({
    uid: `${e.key.replace(/[^\w:-]/g, "")}@${domain}`,
    summary: e.sensitive ? o.privateTitle : e.title,
    description: e.sensitive ? undefined : [calendarCategoryLabels[e.category], e.detail].filter(Boolean).join(" · "),
    date: e.date,
    time: e.time,
    durationMinutes: e.time && e.endTime ? minutesBetween(e.time, e.endTime) : e.category === "workout" ? 60 : 30,
  }));
  return { ics: buildIcs(ics, o.timezone, o.stamp, o.appName), count: chosen.length };
}

function minutesBetween(a: string, b: string): number {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return Math.max(15, m(b) - m(a));
}
