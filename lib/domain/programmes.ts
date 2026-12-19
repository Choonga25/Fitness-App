/**
 * Training programmes and the weekly planner (PROJECT_SPEC.md §12): split
 * presets, default sets, the week a programme gives, and exercise swaps.
 */
import { z } from "zod";
import { isoWeekday, type IsoDate } from "./dates";
import type { ExerciseRow } from "./exercises";

export const splitTypes = ["push_pull_legs", "upper_lower", "full_body", "bro_split", "custom"] as const;
export type SplitType = (typeof splitTypes)[number];

export const splitLabels: Record<SplitType, string> = {
  push_pull_legs: "Push, pull, legs",
  upper_lower: "Upper and lower",
  full_body: "Full body",
  bro_split: "Bro split",
  custom: "Custom",
};

export interface PresetDay {
  name: string;
  /** Built-in exercise names, used only when suggested exercises are wanted. */
  exercises: string[];
}

export interface Preset {
  days: PresetDay[];
  /** Monday to Sunday: index into days, or null for a rest day. */
  week: (number | null)[];
}

/**
 * Starting points for each split. Suggested exercises are an optional
 * starting point the owner can change or swap; they aren't a prescription.
 */
export const presets: Record<SplitType, Preset> = {
  push_pull_legs: {
    days: [
      {
        name: "Push",
        exercises: [
          "Barbell bench press",
          "Overhead press",
          "Incline dumbbell press",
          "Dumbbell lateral raise",
          "Rope triceps pushdown",
          "Overhead cable triceps extension",
        ],
      },
      {
        name: "Pull",
        exercises: ["Barbell row", "Lat pulldown", "Seated cable row", "Face pull", "EZ-bar curl", "Hammer curl"],
      },
      {
        name: "Legs",
        exercises: [
          "Back squat",
          "Romanian deadlift",
          "Leg press",
          "Lying leg curl",
          "Leg extension",
          "Standing calf raise",
        ],
      },
    ],
    week: [0, 1, 2, 0, 1, 2, null],
  },
  upper_lower: {
    days: [
      {
        name: "Upper A",
        exercises: [
          "Barbell bench press",
          "Barbell row",
          "Overhead press",
          "Lat pulldown",
          "Barbell curl",
          "Skull crusher",
        ],
      },
      {
        name: "Lower A",
        exercises: ["Back squat", "Romanian deadlift", "Leg extension", "Lying leg curl", "Standing calf raise"],
      },
      {
        name: "Upper B",
        exercises: [
          "Incline dumbbell press",
          "Pull-up",
          "Seated dumbbell shoulder press",
          "Seated cable row",
          "Dumbbell lateral raise",
          "Hammer curl",
          "Rope triceps pushdown",
        ],
      },
      {
        name: "Lower B",
        exercises: ["Deadlift", "Leg press", "Bulgarian split squat", "Seated leg curl", "Seated calf raise"],
      },
    ],
    week: [0, 1, null, 2, 3, null, null],
  },
  full_body: {
    days: [
      {
        name: "Full body A",
        exercises: ["Back squat", "Barbell bench press", "Barbell row", "Dumbbell lateral raise", "Plank"],
      },
      {
        name: "Full body B",
        exercises: ["Romanian deadlift", "Overhead press", "Lat pulldown", "Leg press", "Dumbbell curl"],
      },
      {
        name: "Full body C",
        exercises: [
          "Front squat",
          "Incline dumbbell press",
          "Seated cable row",
          "Lying leg curl",
          "Rope triceps pushdown",
        ],
      },
    ],
    week: [0, null, 1, null, 2, null, null],
  },
  bro_split: {
    days: [
      {
        name: "Chest",
        exercises: ["Barbell bench press", "Incline dumbbell press", "Machine chest press", "Cable crossover"],
      },
      {
        name: "Back",
        exercises: ["Deadlift", "Pull-up", "Barbell row", "Seated cable row", "Straight-arm pulldown"],
      },
      {
        name: "Shoulders",
        exercises: ["Overhead press", "Dumbbell lateral raise", "Reverse pec deck", "Barbell shrug"],
      },
      {
        name: "Arms",
        exercises: ["Barbell curl", "Skull crusher", "Incline dumbbell curl", "Rope triceps pushdown", "Hammer curl"],
      },
      {
        name: "Legs",
        exercises: [
          "Back squat",
          "Leg press",
          "Romanian deadlift",
          "Leg extension",
          "Lying leg curl",
          "Standing calf raise",
        ],
      },
    ],
    week: [0, 1, 2, 3, 4, null, null],
  },
  custom: {
    days: [{ name: "Workout A", exercises: [] }],
    week: [0, null, null, null, null, null, null],
  },
};

export type SetType = "warmup" | "working" | "drop";

export interface TemplateSet {
  set_type: SetType;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_weight_kg: number | null;
  target_rir: number | null;
  target_duration_seconds: number | null;
}

const isolationEquipment = new Set(["cable", "dumbbell", "machine", "resistance_band"]);

/** Three working sets as a starting point: a rep range by exercise type, or a hold time for timed exercises. */
export function defaultSets(exercise: Pick<ExerciseRow, "tracking_type" | "equipment" | "primary">): TemplateSet[] {
  const base = { set_type: "working" as const, target_weight_kg: null, target_rir: null };
  let set: TemplateSet;
  if (exercise.tracking_type === "duration" || exercise.tracking_type === "distance_duration") {
    set = { ...base, target_reps_min: null, target_reps_max: null, target_duration_seconds: 45 };
  } else if (exercise.tracking_type !== "weight_reps") {
    set = { ...base, target_reps_min: 8, target_reps_max: 15, target_duration_seconds: null };
  } else if (exercise.primary.length === 1 && isolationEquipment.has(exercise.equipment)) {
    set = { ...base, target_reps_min: 10, target_reps_max: 15, target_duration_seconds: null };
  } else {
    set = { ...base, target_reps_min: 6, target_reps_max: 10, target_duration_seconds: null };
  }
  return [set, { ...set }, { ...set }];
}

/** Overlap of two muscle lists, 0 to 1 (1 when both are empty). */
function jaccard(a: readonly string[], b: readonly string[]): number {
  const union = new Set([...a, ...b]).size;
  if (union === 0) return 1;
  const set = new Set(a);
  return b.filter((m) => set.has(m)).length / union;
}

/** Where tracking types can stand in for each other when swapping. */
const trackingFamily = (t: ExerciseRow["tracking_type"]) =>
  t === "duration" || t === "distance_duration" ? "time" : "reps";

/**
 * Alternatives for an exercise (the owner's "swap"): exercises that share its
 * main muscle, ranked by how closely their primary and then secondary muscles match and whether they're logged the same way, preferring
 * a different piece of equipment or angle.
 */
export function swapCandidates(exercise: ExerciseRow, library: readonly ExerciseRow[], limit = 6): ExerciseRow[] {
  const main = exercise.primary[0];
  if (!main) return [];
  const scored = library
    .filter(
      (e) =>
        e.id !== exercise.id &&
        e.primary.includes(main) &&
        trackingFamily(e.tracking_type) === trackingFamily(exercise.tracking_type),
    )
    .map((e) => {
      const secondary = jaccard(e.secondary, exercise.secondary);
      return {
        e,
        score:
          jaccard(e.primary, exercise.primary) +
          0.5 * secondary +
          (e.tracking_type === exercise.tracking_type ? 0.1 : 0) +
          (e.equipment !== exercise.equipment ? 0.05 : 0),
      };
    })
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name, "en-AU"));
  return scored.slice(0, limit).map((s) => s.e);
}

export interface PatternDay {
  weekday: number;
  workout_template_id: string | null;
  is_rest_day: boolean;
}

export interface ScheduledDay {
  id: string;
  scheduled_date: IsoDate;
  workout_template_id: string | null;
  is_rest_day: boolean;
  status: "planned" | "completed" | "skipped" | "moved";
  moved_from_date: IsoDate | null;
}

export interface PlanDay {
  date: IsoDate;
  templateId: string | null;
  rest: boolean;
  /** "week" when this week was changed by hand, "programme" when it follows the weekly pattern. */
  source: "week" | "programme" | "none";
  scheduled: ScheduledDay | null;
}

/**
 * What each date holds: a day changed by hand for that week wins, otherwise
 * the active programme's weekly pattern. Past weeks keep what was scheduled.
 */
export function weekPlan(
  dates: readonly IsoDate[],
  pattern: readonly PatternDay[] | null,
  scheduled: readonly ScheduledDay[],
): PlanDay[] {
  const byDate = new Map(scheduled.map((s) => [s.scheduled_date, s]));
  return dates.map((date) => {
    const s = byDate.get(date);
    if (s) return { date, templateId: s.workout_template_id, rest: s.is_rest_day, source: "week", scheduled: s };
    const p = pattern?.find((d) => d.weekday === isoWeekday(date));
    if (p)
      return { date, templateId: p.workout_template_id, rest: p.is_rest_day, source: "programme", scheduled: null };
    return { date, templateId: null, rest: false, source: "none", scheduled: null };
  });
}

export const templateExerciseSchema = z.object({
  exercise_id: z.uuid(),
  superset_group: z.number().int().min(1).max(50).nullable(),
  rest_seconds: z.number().int().min(0).max(3600).nullable(),
  notes: z.string().trim().max(500).nullable(),
  sets: z
    .array(
      z
        .object({
          set_type: z.enum(["warmup", "working", "drop"]),
          target_reps_min: z.number().int().min(0).max(1000).nullable(),
          target_reps_max: z.number().int().min(0).max(1000).nullable(),
          target_weight_kg: z.number().min(0).max(2000).nullable(),
          target_rir: z.number().min(0).max(10).nullable(),
          target_duration_seconds: z.number().int().min(0).max(86400).nullable(),
        })
        .refine(
          (s) => s.target_reps_min === null || s.target_reps_max === null || s.target_reps_max >= s.target_reps_min,
          {
            message: "The top of a rep range can't be below the bottom.",
          },
        ),
    )
    .min(1, "Each exercise needs at least one set.")
    .max(20),
});

export const templateInputSchema = z.object({
  name: z.string().trim().min(1, "Give the workout a name.").max(120),
  notes: z.string().trim().max(1000).nullable(),
  /** null = follow the programme, false = no rest timer (N/A). */
  rest_timer_enabled: z.boolean().nullable(),
  exercises: z.array(templateExerciseSchema).max(40),
});
export type TemplateInput = z.infer<typeof templateInputSchema>;

export type TemplateExerciseInput = z.infer<typeof templateExerciseSchema>;

/**
 * The workouts and week a new programme starts with. With suggested
 * exercises, each preset exercise is looked up by name (the owner's own
 * version of a built-in wins); without, the days start empty.
 */
export function programmeStart(
  split: SplitType,
  suggested: boolean,
  findExercise: (name: string) => ExerciseRow | undefined,
): { days: { name: string; exercises: TemplateExerciseInput[] }[]; week: (number | null)[] } {
  const preset = presets[split];
  return {
    week: [...preset.week],
    days: preset.days.map((d) => ({
      name: d.name,
      exercises: suggested
        ? d.exercises
            .map(findExercise)
            .filter((e): e is ExerciseRow => !!e)
            .map((e) => ({
              exercise_id: e.id,
              superset_group: null,
              rest_seconds: null,
              notes: null,
              sets: defaultSets(e),
            }))
        : [],
    })),
  };
}

/** Picks the exercise to use for each name: the owner's active version of a built-in, else the built-in. */
export function exerciseFinder(rows: readonly ExerciseRow[]): (name: string) => ExerciseRow | undefined {
  const copies = new Map(rows.filter((r) => r.based_on_id && !r.is_archived).map((r) => [r.based_on_id!, r]));
  const builtIns = new Map(rows.filter((r) => !r.user_id).map((r) => [r.name.toLowerCase(), r]));
  return (name) => {
    const b = builtIns.get(name.toLowerCase());
    return b ? (copies.get(b.id) ?? b) : undefined;
  };
}

/** The rest a set gets: none when the timer is off (N/A), else the exercise's own rest, else the programme default. */
export function restSecondsFor(
  set: { set_type: SetType },
  exercise: { rest_seconds: number | null },
  template: { rest_timer_enabled: boolean | null },
  programme: { rest_timer_enabled: boolean; default_rest_seconds: number; warmup_rest_seconds: number },
): number | null {
  const enabled = template.rest_timer_enabled ?? programme.rest_timer_enabled;
  if (!enabled) return null;
  if (exercise.rest_seconds !== null) return exercise.rest_seconds;
  return set.set_type === "warmup" ? programme.warmup_rest_seconds : programme.default_rest_seconds;
}

/**
 * Moving a day swaps it with the target day, so nothing is lost. Returns
 * the two days' new contents, each remembering where it came from.
 */
export function moveDay(
  from: PlanDay,
  to: PlanDay,
): { date: IsoDate; templateId: string | null; rest: boolean; movedFrom: IsoDate | null }[] {
  return [
    { date: to.date, templateId: from.templateId, rest: from.rest || !from.templateId, movedFrom: from.date },
    {
      date: from.date,
      templateId: to.templateId,
      rest: to.rest || !to.templateId,
      movedFrom: to.templateId ? to.date : null,
    },
  ];
}

export const programmeSettingsSchema = z.object({
  name: z.string().trim().min(1, "Give the programme a name.").max(120),
  rest_timer_enabled: z.boolean(),
  default_rest_seconds: z.number().int().min(0).max(3600),
  warmup_rest_seconds: z.number().int().min(0).max(3600),
});
