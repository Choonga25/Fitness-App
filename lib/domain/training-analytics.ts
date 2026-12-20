/**
 * Progressive overload and weekly training analytics (PROJECT_SPEC.md §15).
 * Only completed sets count. Warm-ups are left out of volume, bests and
 * working-set counts. Each exercise is analysed on its own and only with
 * sessions logged the same way (§15 "do not combine incompatible variations").
 */
import type { IsoDate } from "./dates";
import type { TrackingType } from "./exercises";
import { estimatedOneRepMax } from "./records";
import type { SetType } from "./programmes";

export interface LoggedSet {
  set_type: SetType;
  reps: number | null;
  weight_kg: number | null;
  added_weight_kg: number | null;
  assistance_kg: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
  is_completed: boolean;
}

export interface LoggedExercise {
  session_id: string;
  session_date: IsoDate;
  /** When the session started, to order two sessions on the same day. */
  started_at?: string;
  exercise_id: string;
  tracking_type: TrackingType;
  sets: LoggedSet[];
}

export interface SessionPoint {
  sessionId: string;
  date: IsoDate;
  startedAt: string;
  /** Working and drop sets completed. */
  sets: number;
  /** Heaviest load (weight, or added weight for weighted bodyweight) and the reps done with it. */
  topWeightKg: number | null;
  topWeightReps: number | null;
  bestE1rmKg: number | null;
  /** Weight × reps across working and drop sets (added weight for weighted bodyweight). */
  volumeKg: number | null;
  totalReps: number;
  maxReps: number | null;
  /** Least assistance used for at least one rep (assisted exercises; lower is better). */
  leastAssistanceKg: number | null;
  longestSeconds: number | null;
  totalSeconds: number;
}

const counted = (s: LoggedSet) => s.is_completed && s.set_type !== "warmup";
const maxOf = (values: (number | null)[]) => {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.max(...v) : null;
};
const minOf = (values: (number | null)[]) => {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.min(...v) : null;
};

/** One point per session for an exercise, oldest first, using only sessions tracked the given way. */
export function exerciseProgress(rows: readonly LoggedExercise[], tracking: TrackingType): SessionPoint[] {
  const bySession = new Map<string, { date: IsoDate; startedAt: string; sets: LoggedSet[] }>();
  for (const r of rows) {
    if (r.tracking_type !== tracking) continue;
    const entry = bySession.get(r.session_id) ?? { date: r.session_date, startedAt: r.started_at ?? "", sets: [] };
    entry.sets.push(...r.sets.filter(counted));
    bySession.set(r.session_id, entry);
  }
  const load = (s: LoggedSet) => (tracking === "weighted_bodyweight" ? s.added_weight_kg : s.weight_kg);
  const loaded = tracking === "weight_reps" || tracking === "weighted_bodyweight";
  return [...bySession]
    .filter(([, v]) => v.sets.length > 0)
    .map(([sessionId, { date, startedAt, sets }]): SessionPoint => {
      const top = loaded
        ? sets
            .filter((s) => load(s) !== null && (s.reps ?? 0) > 0)
            .sort((a, b) => load(b)! - load(a)! || (b.reps ?? 0) - (a.reps ?? 0))[0]
        : undefined;
      return {
        sessionId,
        date,
        startedAt,
        sets: sets.length,
        topWeightKg: top ? load(top) : null,
        topWeightReps: top ? top.reps : null,
        bestE1rmKg: tracking === "weight_reps" ? maxOf(sets.map((s) => estimatedOneRepMax(s.weight_kg, s.reps))) : null,
        volumeKg: loaded ? Math.round(sets.reduce((t, s) => t + (load(s) ?? 0) * (s.reps ?? 0), 0) * 10) / 10 : null,
        totalReps: sets.reduce((t, s) => t + (s.reps ?? 0), 0),
        maxReps: maxOf(sets.map((s) => s.reps)),
        leastAssistanceKg:
          tracking === "assisted_bodyweight"
            ? minOf(sets.filter((s) => (s.reps ?? 0) > 0).map((s) => s.assistance_kg))
            : null,
        longestSeconds: maxOf(sets.map((s) => s.duration_seconds)),
        totalSeconds: sets.reduce((t, s) => t + (s.duration_seconds ?? 0), 0),
      };
    })
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.startedAt.localeCompare(b.startedAt) ||
        a.sessionId.localeCompare(b.sessionId),
    );
}

export type ProgressMetric =
  "topWeightKg" | "bestE1rmKg" | "volumeKg" | "maxReps" | "totalReps" | "leastAssistanceKg" | "longestSeconds";

/** The charts that make sense for each way of tracking, main measure first (§15 handles them separately). */
export const metricsFor: Record<TrackingType, ProgressMetric[]> = {
  weight_reps: ["bestE1rmKg", "topWeightKg", "maxReps", "volumeKg"],
  weighted_bodyweight: ["topWeightKg", "maxReps", "volumeKg"],
  bodyweight_reps: ["maxReps", "totalReps"],
  assisted_bodyweight: ["leastAssistanceKg", "maxReps", "totalReps"],
  duration: ["longestSeconds"],
  distance_duration: ["longestSeconds"],
};

export const metricLabels: Record<ProgressMetric, string> = {
  topWeightKg: "Top set weight",
  bestE1rmKg: "Estimated 1-rep max",
  volumeKg: "Volume",
  maxReps: "Most reps in a set",
  totalReps: "Total reps",
  leastAssistanceKg: "Least assistance",
  longestSeconds: "Longest set",
};

export const lowerIsBetterMetric = (m: ProgressMetric) => m === "leastAssistanceKg";

export interface Trend {
  /** Sessions with a value in the range. */
  sessions: number;
  first: number | null;
  latest: number | null;
  best: number | null;
  bestDate: IsoDate | null;
  /** Change from first to latest, as a fraction (0.05 = 5% better). Positive means better. */
  change: number | null;
  /** Sessions since the best was set (0 when the latest session is the best). */
  sessionsSinceBest: number | null;
}

/** Plain facts about a measure over the chosen range. No advice is given (§15). */
export function trend(points: readonly SessionPoint[], metric: ProgressMetric): Trend {
  const withValue = points.filter((p) => p[metric] !== null) as (SessionPoint & Record<ProgressMetric, number>)[];
  if (!withValue.length)
    return {
      sessions: 0,
      first: null,
      latest: null,
      best: null,
      bestDate: null,
      change: null,
      sessionsSinceBest: null,
    };
  const lower = lowerIsBetterMetric(metric);
  let bestIndex = 0;
  withValue.forEach((p, i) => {
    const b = withValue[bestIndex][metric];
    if (lower ? p[metric] <= b : p[metric] >= b) bestIndex = i;
  });
  const first = withValue[0][metric];
  const latest = withValue[withValue.length - 1][metric];
  const raw = first === 0 ? null : (latest - first) / first;
  return {
    sessions: withValue.length,
    first,
    latest,
    best: withValue[bestIndex][metric],
    bestDate: withValue[bestIndex].date,
    change: raw === null ? null : lower ? -raw : raw,
    sessionsSinceBest: withValue.length - 1 - bestIndex,
  };
}

/** A plateau: at least this many sessions since the best, out of enough sessions to say so. */
export const PLATEAU_SESSIONS = 4;
export function isPlateau(t: Trend): boolean {
  return t.sessions >= PLATEAU_SESSIONS + 1 && (t.sessionsSinceBest ?? 0) >= PLATEAU_SESSIONS;
}

export interface WeeklyInput {
  sessions: { id: string; session_date: IsoDate; duration_seconds: number | null }[];
  exercises: LoggedExercise[];
  /** Muscles each exercise works, by exercise id. */
  muscles: ReadonlyMap<string, { primary: string[]; secondary: string[] }>;
  /** Dates in the week that had a workout planned. */
  plannedDates: readonly IsoDate[];
}

export interface WeeklySummary {
  workouts: number;
  workingSets: number;
  trainingDays: number;
  durationSeconds: number;
  /** Primary muscles count a full set and secondary muscles half a set. */
  setsByMuscle: { muscleId: string; sets: number }[];
  planned: number;
  plannedDone: number;
  /** null when nothing was planned. */
  completion: number | null;
}

export function weeklySummary(input: WeeklyInput): WeeklySummary {
  const sessionDates = new Set(input.sessions.map((s) => s.session_date));
  const byMuscle = new Map<string, number>();
  let workingSets = 0;
  for (const ex of input.exercises) {
    const n = ex.sets.filter(counted).length;
    if (!n) continue;
    workingSets += n;
    const m = input.muscles.get(ex.exercise_id);
    for (const id of m?.primary ?? []) byMuscle.set(id, (byMuscle.get(id) ?? 0) + n);
    for (const id of m?.secondary ?? []) byMuscle.set(id, (byMuscle.get(id) ?? 0) + n / 2);
  }
  const planned = new Set(input.plannedDates);
  const plannedDone = [...planned].filter((d) => sessionDates.has(d)).length;
  return {
    workouts: input.sessions.length,
    workingSets,
    trainingDays: sessionDates.size,
    durationSeconds: input.sessions.reduce((t, s) => t + (s.duration_seconds ?? 0), 0),
    setsByMuscle: [...byMuscle]
      .map(([muscleId, sets]) => ({ muscleId, sets }))
      .sort((a, b) => b.sets - a.sets || a.muscleId.localeCompare(b.muscleId)),
    planned: planned.size,
    plannedDone,
    completion: planned.size ? plannedDone / planned.size : null,
  };
}

/** Start date of a range ending today: 30 days, 90 days, 6 months, 1 year, or everything. */
export const progressRanges = [
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
  { id: "6m", label: "6 months", days: 182 },
  { id: "1y", label: "1 year", days: 365 },
  { id: "all", label: "All time", days: null },
] as const;
