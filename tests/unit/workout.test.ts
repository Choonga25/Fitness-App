import { describe, expect, it } from "vitest";
import type { ExerciseRow } from "@/lib/domain/exercises";
import {
  completeSet,
  defaultRestTimer,
  emptySet,
  restAfter,
  exerciseIsComplete,
  fillFromPrevious,
  formatDuration,
  matchPrevious,
  setVolumeKg,
  startDraft,
  stepWeight,
  summarise,
  workoutDraftSchema,
  type DraftExercise,
  type DraftSet,
  type PreviousSet,
} from "@/lib/domain/workout";

const ex = (over: Partial<ExerciseRow>): ExerciseRow => ({
  id: "00000000-0000-4000-8000-000000000001",
  user_id: null,
  based_on_id: null,
  name: "Barbell bench press",
  aliases: [],
  equipment: "barbell",
  tracking_type: "weight_reps",
  is_unilateral: false,
  instructions: null,
  is_archived: false,
  primary: ["chest"],
  secondary: [],
  ...over,
});

const P = "00000000-0000-4000-8000-0000000000aa";
const T = "00000000-0000-4000-8000-0000000000bb";
let seq = 0;
const newId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
const set = (over: Partial<DraftSet>): DraftSet => ({ ...emptySet(newId()), ...over });
const prev = (over: Partial<PreviousSet>): PreviousSet => ({
  set_type: "working",
  reps: null,
  weight_kg: null,
  added_weight_kg: null,
  assistance_kg: null,
  duration_seconds: null,
  distance_m: null,
  ...over,
});

describe("startDraft", () => {
  it("copies a programme workout's exercises, sets and targets, skipping removed exercises", () => {
    const bench = ex({});
    const draft = startDraft({
      id: newId(),
      date: "2026-12-21",
      now: new Date("2026-12-20T22:00:00Z"),
      newId,
      exercises: new Map([[bench.id, bench]]),
      programmeId: P,
      template: {
        id: T,
        name: "Push",
        exercises: [
          {
            exercise_id: bench.id,
            superset_group: 1,
            rest_seconds: null,
            sets: [
              {
                set_type: "warmup",
                target_reps_min: 10,
                target_reps_max: 10,
                target_weight_kg: 40,
                target_rir: null,
                target_duration_seconds: null,
              },
              {
                set_type: "working",
                target_reps_min: 6,
                target_reps_max: 10,
                target_weight_kg: null,
                target_rir: null,
                target_duration_seconds: null,
              },
            ],
          },
          { exercise_id: "gone", superset_group: null, rest_seconds: null, sets: [] },
        ],
      },
    });
    expect(draft).toMatchObject({
      name: "Push",
      programme_id: P,
      workout_template_id: T,
      session_date: "2026-12-21",
    });
    expect(draft.exercises).toHaveLength(1);
    expect(draft.exercises[0]).toMatchObject({ exercise_name: "Barbell bench press", superset_group: 1 });
    expect(draft.exercises[0].sets.map((s) => [s.set_type, s.weight_kg, s.target_reps_max])).toEqual([
      ["warmup", 40, 10],
      ["working", null, 10],
    ]);
    expect(() => workoutDraftSchema.parse(draft)).not.toThrow();
  });

  it("starts an empty workout with no programme", () => {
    const draft = startDraft({ id: newId(), date: "2026-12-21", now: new Date(), newId, exercises: new Map() });
    expect(draft).toMatchObject({ name: "Workout", programme_id: null, workout_template_id: null, exercises: [] });
  });
});

describe("previous session", () => {
  it("matches warm-ups with warm-ups and working sets with working sets", () => {
    const sets = [set({ set_type: "warmup" }), set({}), set({}), set({})];
    const last = [prev({ set_type: "warmup", reps: 10 }), prev({ reps: 8 }), prev({ reps: 7 })];
    expect(matchPrevious(sets, last).map((p) => p?.reps ?? null)).toEqual([10, 8, 7, null]);
  });

  it("fills only empty measures when a set is ticked without typing", () => {
    const filled = fillFromPrevious(set({ reps: 9 }), prev({ reps: 8, weight_kg: 80 }), "weight_reps");
    expect([filled.weight_kg, filled.reps]).toEqual([80, 9]);
    expect(fillFromPrevious(set({}), null, "weight_reps").weight_kg).toBeNull();
  });
});

describe("summary and volume", () => {
  it("counts load volume for weighted sets only, and leaves warm-ups out of volume", () => {
    expect(setVolumeKg({ reps: 8, weight_kg: 80, added_weight_kg: null }, "weight_reps")).toBe(640);
    expect(setVolumeKg({ reps: 10, weight_kg: null, added_weight_kg: 20 }, "weighted_bodyweight")).toBe(200);
    expect(setVolumeKg({ reps: 12, weight_kg: null, added_weight_kg: null }, "bodyweight_reps")).toBe(0);

    const summary = summarise(
      {
        started_at: "2026-12-21T08:00:00Z",
        exercises: [
          {
            id: "a",
            exercise_id: "a",
            exercise_name: "Bench",
            tracking_type: "weight_reps",
            superset_group: null,
            notes: null,
            sets: [
              set({ set_type: "warmup", reps: 10, weight_kg: 40, is_completed: true }),
              set({ reps: 8, weight_kg: 80, is_completed: true }),
              set({ reps: 8, weight_kg: 80, is_completed: false }),
            ],
          },
          {
            id: "b",
            exercise_id: "b",
            exercise_name: "Plank",
            tracking_type: "duration",
            superset_group: null,
            notes: null,
            sets: [set({ duration_seconds: 60, is_completed: true })],
          },
          {
            id: "c",
            exercise_id: "c",
            exercise_name: "Skipped",
            tracking_type: "weight_reps",
            superset_group: null,
            notes: null,
            sets: [set({})],
          },
        ],
      },
      new Date("2026-12-21T09:05:09Z"),
    );
    expect(summary).toMatchObject({
      durationSeconds: 3909,
      totalSets: 3,
      totalReps: 18,
      volumeKg: 640,
      timedSeconds: 60,
    });
    expect(summary.exercises.map((e) => e.name)).toEqual(["Bench", "Plank"]);
  });

  it("marks an exercise complete only when every set is ticked", () => {
    const base = {
      id: "a",
      exercise_id: "a",
      exercise_name: "A",
      tracking_type: "weight_reps" as const,
      superset_group: null,
      notes: null,
    };
    expect(exerciseIsComplete({ ...base, sets: [set({ is_completed: true }), set({})] })).toBe(false);
    expect(exerciseIsComplete({ ...base, sets: [set({ is_completed: true })] })).toBe(true);
    expect(exerciseIsComplete({ ...base, sets: [] })).toBe(false);
  });
});

describe("helpers", () => {
  it("formats durations and steps weights cleanly", () => {
    expect(formatDuration(724)).toBe("12:04");
    expect(formatDuration(3909)).toBe("1:05:09");
    expect(stepWeight(80, 2.5)).toBe(82.5);
    expect(stepWeight(1, -2.5)).toBe(0);
    expect(stepWeight(null, 1.25)).toBe(1.25);
    expect(stepWeight(0.1, 0.2)).toBe(0.3);
  });
});

describe("rest timer", () => {
  const exercise = (over: Partial<DraftExercise> = {}): DraftExercise => ({
    id: "e1",
    exercise_id: "x",
    exercise_name: "Bench",
    tracking_type: "weight_reps",
    superset_group: null,
    notes: null,
    sets: [set({}), set({})],
    ...over,
  });

  it("uses the exercise's rest, else warm-up or working rest, and nothing when N/A", () => {
    const timer = { enabled: true, working_seconds: 150, warmup_seconds: 45 };
    expect(restAfter({ rest_timer: timer }, exercise(), set({}))).toBe(150);
    expect(restAfter({ rest_timer: timer }, exercise(), set({ set_type: "warmup" }))).toBe(45);
    expect(restAfter({ rest_timer: timer }, exercise({ rest_seconds: 90 }), set({}))).toBe(90);
    expect(restAfter({ rest_timer: { ...timer, enabled: false } }, exercise({ rest_seconds: 90 }), set({}))).toBeNull();
    expect(restAfter({}, exercise(), set({}))).toBe(120);
  });

  it("starts the timer on a tick and records the rest actually taken since the last set", () => {
    const ex = exercise();
    const draft = startDraft({
      id: newId(),
      date: "2026-12-21",
      now: new Date("2026-12-21T08:00:00Z"),
      newId,
      exercises: new Map(),
    });
    let d = { ...draft, exercises: [ex] };
    d = completeSet(d, "e1", { ...ex.sets[0], reps: 8 }, new Date("2026-12-21T08:01:00Z"));
    expect(d.rest_total).toBe(120);
    expect(d.rest_until).toBe("2026-12-21T08:03:00.000Z");
    d = completeSet(d, "e1", { ...d.exercises[0].sets[1], reps: 8 }, new Date("2026-12-21T08:04:30Z"));
    expect(d.exercises[0].sets[0].rest_seconds).toBe(210);
    expect(d.exercises[0].sets[1]).toMatchObject({ is_completed: true, rest_seconds: null });

    const off = completeSet(
      { ...d, rest_timer: { ...defaultRestTimer, enabled: false } },
      "e1",
      d.exercises[0].sets[1],
      new Date(),
    );
    expect(off.rest_until).toBeNull();
  });
});
