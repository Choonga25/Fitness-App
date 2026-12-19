/**
 * Live workout logging (PROJECT_SPEC.md §14): the draft kept on the device
 * while training, what the previous comparable session did, and the summary.
 */
import { z } from "zod";
import type { IsoDate } from "./dates";
import { trackingTypes, type ExerciseRow, type TrackingType } from "./exercises";
import type { SetType, TemplateSet } from "./programmes";

export interface DraftSet {
  id: string;
  set_type: SetType;
  reps: number | null;
  weight_kg: number | null;
  added_weight_kg: number | null;
  assistance_kg: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
  rir: number | null;
  rpe: number | null;
  rest_seconds: number | null;
  is_completed: boolean;
  completed_at: string | null;
  notes: string | null;
  /** From the programme, shown as a guide; not saved with the set. */
  target_reps_min?: number | null;
  target_reps_max?: number | null;
  target_duration_seconds?: number | null;
}

export interface DraftExercise {
  id: string;
  /** Rest after each set of this exercise, from the programme; null uses the workout's rest timer. */
  rest_seconds?: number | null;
  exercise_id: string;
  exercise_name: string;
  tracking_type: TrackingType;
  superset_group: number | null;
  notes: string | null;
  sets: DraftSet[];
}

export interface WorkoutDraft {
  id: string;
  name: string;
  session_date: IsoDate;
  programme_id: string | null;
  workout_template_id: string | null;
  started_at: string;
  notes: string | null;
  exercises: DraftExercise[];
  /** When the draft last changed on this device. */
  updated_at: string;
  /** Rest timer for this workout (enabled false = N/A). */
  rest_timer?: RestTimer;
  /** When the running rest ends, and how long it was set for. */
  rest_until?: string | null;
  rest_total?: number | null;
}

export interface RestTimer {
  enabled: boolean;
  working_seconds: number;
  warmup_seconds: number;
}

export const defaultRestTimer: RestTimer = { enabled: true, working_seconds: 120, warmup_seconds: 60 };

/** How long to rest after a set: none when the timer is N/A, else the exercise's own rest, else the workout's. */
export function restAfter(
  draft: Pick<WorkoutDraft, "rest_timer">,
  exercise: DraftExercise,
  set: DraftSet,
): number | null {
  const timer = draft.rest_timer ?? defaultRestTimer;
  if (!timer.enabled) return null;
  if (exercise.rest_seconds !== null && exercise.rest_seconds !== undefined) return exercise.rest_seconds;
  return set.set_type === "warmup" ? timer.warmup_seconds : timer.working_seconds;
}

/**
 * Ticks a set: marks it done, records how long the owner actually rested
 * since the last set they ticked, and starts the rest timer when it's on.
 */
export function completeSet(draft: WorkoutDraft, exerciseId: string, set: DraftSet, now: Date): WorkoutDraft {
  let last: { exId: string; set: DraftSet } | null = null;
  for (const e of draft.exercises)
    for (const s of e.sets)
      if (s.is_completed && s.completed_at && s.id !== set.id && (!last || s.completed_at > last.set.completed_at!))
        last = { exId: e.id, set: s };
  const rested =
    last && last.set.rest_seconds === null
      ? Math.min(3600, Math.max(0, Math.round((now.getTime() - new Date(last.set.completed_at!).getTime()) / 1000)))
      : null;
  const exercise = draft.exercises.find((e) => e.id === exerciseId)!;
  const rest = restAfter(draft, exercise, set);
  return {
    ...draft,
    rest_until: rest ? new Date(now.getTime() + rest * 1000).toISOString() : null,
    rest_total: rest,
    exercises: draft.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((s) => {
        if (s.id === set.id) return { ...set, is_completed: true, completed_at: now.toISOString() };
        if (rested !== null && last && s.id === last.set.id) return { ...s, rest_seconds: rested };
        return s;
      }),
    })),
  };
}

export interface TemplateLike {
  id: string;
  name: string;
  exercises: {
    exercise_id: string;
    superset_group: number | null;
    rest_seconds: number | null;
    sets: TemplateSet[];
  }[];
}

export function emptySet(id: string, setType: SetType = "working"): DraftSet {
  return {
    id,
    set_type: setType,
    reps: null,
    weight_kg: null,
    added_weight_kg: null,
    assistance_kg: null,
    duration_seconds: null,
    distance_m: null,
    rir: null,
    rpe: null,
    rest_seconds: null,
    is_completed: false,
    completed_at: null,
    notes: null,
  };
}

export function draftExercise(exercise: ExerciseRow, newId: () => string, sets?: TemplateSet[]): DraftExercise {
  const blank: TemplateSet = {
    set_type: "working",
    target_reps_min: null,
    target_reps_max: null,
    target_weight_kg: null,
    target_rir: null,
    target_duration_seconds: null,
  };
  const planned = sets?.length ? sets : [blank, blank, blank];
  return {
    id: newId(),
    exercise_id: exercise.id,
    exercise_name: exercise.name,
    tracking_type: exercise.tracking_type,
    superset_group: null,
    notes: null,
    sets: planned.map((s) => ({
      ...emptySet(newId(), s.set_type),
      // A target weight from the programme starts in the weight box.
      weight_kg: exercise.tracking_type === "weight_reps" ? s.target_weight_kg : null,
      added_weight_kg: exercise.tracking_type === "weighted_bodyweight" ? s.target_weight_kg : null,
      target_reps_min: s.target_reps_min,
      target_reps_max: s.target_reps_max,
      target_duration_seconds: s.target_duration_seconds,
    })),
  };
}

/**
 * A new workout, empty or from a programme's workout. Names and tracking
 * types are copied so later edits to the programme or library don't change it.
 */
export function startDraft(opts: {
  id: string;
  date: IsoDate;
  now: Date;
  newId: () => string;
  exercises: ReadonlyMap<string, ExerciseRow>;
  template?: TemplateLike | null;
  programmeId?: string | null;
  restTimer?: RestTimer;
}): WorkoutDraft {
  const { template } = opts;
  return {
    id: opts.id,
    name: template?.name ?? "Workout",
    session_date: opts.date,
    programme_id: template ? (opts.programmeId ?? null) : null,
    workout_template_id: template?.id ?? null,
    started_at: opts.now.toISOString(),
    notes: null,
    updated_at: opts.now.toISOString(),
    rest_timer: opts.restTimer ?? defaultRestTimer,
    rest_until: null,
    rest_total: null,
    exercises: (template?.exercises ?? []).flatMap((te) => {
      const ex = opts.exercises.get(te.exercise_id);
      if (!ex) return [];
      return [
        {
          ...draftExercise(ex, opts.newId, te.sets),
          superset_group: te.superset_group,
          rest_seconds: te.rest_seconds,
        },
      ];
    }),
  };
}

/** Which inputs a set needs for each way of tracking an exercise. */
export const trackingFields: Record<
  TrackingType,
  ("weight_kg" | "added_weight_kg" | "assistance_kg" | "reps" | "duration_seconds" | "distance_m")[]
> = {
  weight_reps: ["weight_kg", "reps"],
  bodyweight_reps: ["reps"],
  weighted_bodyweight: ["added_weight_kg", "reps"],
  assisted_bodyweight: ["assistance_kg", "reps"],
  duration: ["duration_seconds"],
  distance_duration: ["distance_m", "duration_seconds"],
};

/** A set counts as done once its main measure is filled in and it's ticked. */
export function setIsFilled(set: DraftSet, tracking: TrackingType): boolean {
  const main = tracking === "duration" || tracking === "distance_duration" ? "duration_seconds" : "reps";
  return set[main] !== null;
}

/** Previous comparable session: what each set of the last completed workout with this exercise did. */
export interface PreviousSet {
  set_type: SetType;
  reps: number | null;
  weight_kg: number | null;
  added_weight_kg: number | null;
  assistance_kg: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
}

/**
 * Lines each set up with the same-numbered set of the same type last time,
 * so warm-ups compare with warm-ups and working sets with working sets.
 */
export function matchPrevious(sets: readonly DraftSet[], previous: readonly PreviousSet[]): (PreviousSet | null)[] {
  const byType = new Map<SetType, PreviousSet[]>();
  for (const p of previous) byType.set(p.set_type, [...(byType.get(p.set_type) ?? []), p]);
  const seen = new Map<SetType, number>();
  return sets.map((s) => {
    const i = seen.get(s.set_type) ?? 0;
    seen.set(s.set_type, i + 1);
    return byType.get(s.set_type)?.[i] ?? null;
  });
}

/** Fills empty measures from the previous session when a set is ticked without typing. */
export function fillFromPrevious(set: DraftSet, previous: PreviousSet | null, tracking: TrackingType): DraftSet {
  if (!previous) return set;
  const next = { ...set };
  for (const f of trackingFields[tracking]) if (next[f] === null) next[f] = previous[f];
  return next;
}

export function exerciseIsComplete(ex: DraftExercise): boolean {
  return ex.sets.length > 0 && ex.sets.every((s) => s.is_completed);
}

/**
 * Load moved in a set, in kg: weight × reps for weighted exercises and the
 * added load for weighted bodyweight exercises. Bodyweight, assisted and
 * timed sets have no load volume (body weight isn't counted, as it isn't
 * known for every set); they're counted as reps or time instead.
 */
export function setVolumeKg(
  set: Pick<DraftSet, "reps" | "weight_kg" | "added_weight_kg">,
  tracking: TrackingType,
): number {
  if (set.reps === null) return 0;
  if (tracking === "weight_reps") return (set.weight_kg ?? 0) * set.reps;
  if (tracking === "weighted_bodyweight") return (set.added_weight_kg ?? 0) * set.reps;
  return 0;
}

export interface WorkoutSummary {
  durationSeconds: number;
  exercises: { name: string; sets: number; reps: number; volumeKg: number; seconds: number; distanceM: number }[];
  totalSets: number;
  totalReps: number;
  volumeKg: number;
  timedSeconds: number;
}

/** Totals from completed sets only (§14 workout summary). Warm-ups count as sets and reps but not volume. */
export function summarise(draft: Pick<WorkoutDraft, "exercises" | "started_at">, end: Date): WorkoutSummary {
  const exercises = draft.exercises
    .map((ex) => {
      const done = ex.sets.filter((s) => s.is_completed);
      return {
        name: ex.exercise_name,
        sets: done.length,
        reps: done.reduce((t, s) => t + (s.reps ?? 0), 0),
        volumeKg: done.filter((s) => s.set_type !== "warmup").reduce((t, s) => t + setVolumeKg(s, ex.tracking_type), 0),
        seconds: done.reduce((t, s) => t + (s.duration_seconds ?? 0), 0),
        distanceM: done.reduce((t, s) => t + (s.distance_m ?? 0), 0),
      };
    })
    .filter((e) => e.sets > 0);
  return {
    durationSeconds: Math.max(0, Math.round((end.getTime() - new Date(draft.started_at).getTime()) / 1000)),
    exercises,
    totalSets: exercises.reduce((t, e) => t + e.sets, 0),
    totalReps: exercises.reduce((t, e) => t + e.reps, 0),
    volumeKg: Math.round(exercises.reduce((t, e) => t + e.volumeKg, 0) * 10) / 10,
    timedSeconds: exercises.reduce((t, e) => t + e.seconds, 0),
  };
}

/** "1:05:09" or "12:04". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Adds a step to a weight without going below zero or picking up floating point noise. */
export function stepWeight(value: number | null, step: number): number {
  return Math.max(0, Math.round(((value ?? 0) + step) * 100) / 100);
}

const n = (max: number) => z.number().min(0).max(max).nullable();

export const draftSetSchema = z.object({
  id: z.uuid(),
  set_type: z.enum(["warmup", "working", "drop"]),
  reps: n(1000),
  weight_kg: n(1000),
  added_weight_kg: n(500),
  assistance_kg: n(500),
  duration_seconds: n(86400),
  distance_m: n(1_000_000),
  rir: n(10),
  rpe: z.number().min(1).max(10).nullable(),
  rest_seconds: n(3600),
  is_completed: z.boolean(),
  completed_at: z.string().nullable(),
  notes: z.string().max(500).nullable(),
});

export const workoutDraftSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  session_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  programme_id: z.uuid().nullable(),
  workout_template_id: z.uuid().nullable(),
  started_at: z.string(),
  notes: z.string().max(2000).nullable(),
  exercises: z
    .array(
      z.object({
        id: z.uuid(),
        exercise_id: z.uuid(),
        exercise_name: z.string().min(1).max(120),
        tracking_type: z.enum(trackingTypes),
        superset_group: z.number().int().min(1).max(50).nullable(),
        rest_seconds: z.number().int().min(0).max(3600).nullable().optional(),
        notes: z.string().max(500).nullable(),
        sets: z.array(draftSetSchema).max(100),
      }),
    )
    .max(60),
  rest_timer: z
    .object({
      enabled: z.boolean(),
      working_seconds: z.number().int().min(0).max(3600),
      warmup_seconds: z.number().int().min(0).max(3600),
    })
    .optional(),
  rest_until: z.string().nullable().optional(),
  rest_total: z.number().int().min(0).max(3600).nullable().optional(),
});
