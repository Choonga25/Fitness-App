import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ExerciseRow } from "@/lib/domain/exercises";
import {
  defaultSets,
  exerciseFinder,
  moveDay,
  presets,
  programmeStart,
  restSecondsFor,
  splitTypes,
  swapCandidates,
  templateInputSchema,
  weekPlan,
  type PlanDay,
} from "@/lib/domain/programmes";

const ex = (over: Partial<ExerciseRow>): ExerciseRow => ({
  id: over.name ?? "x",
  user_id: null,
  based_on_id: null,
  name: "Exercise",
  aliases: [],
  equipment: "barbell",
  tracking_type: "weight_reps",
  is_unilateral: false,
  instructions: null,
  is_archived: false,
  primary: [],
  secondary: [],
  ...over,
});

describe("presets", () => {
  const sql = readFileSync("supabase/migrations/20261219000100_exercise_library.sql", "utf8");

  it("only suggests built-in exercises that exist, and every week has seven days", () => {
    for (const split of splitTypes) {
      const preset = presets[split];
      expect(preset.week).toHaveLength(7);
      for (const day of preset.days) for (const name of day.exercises) expect(sql).toContain(`('${name}',`);
      // Every day in the preset is used in the week.
      preset.days.forEach((_, i) => expect(preset.week).toContain(i));
    }
  });
});

describe("defaultSets", () => {
  it("gives three working sets with a range by exercise type", () => {
    expect(defaultSets(ex({ primary: ["chest", "triceps"] }))[0]).toMatchObject({
      target_reps_min: 6,
      target_reps_max: 10,
    });
    expect(defaultSets(ex({ equipment: "cable", primary: ["triceps"] }))[0]).toMatchObject({ target_reps_min: 10 });
    expect(defaultSets(ex({ tracking_type: "duration" }))[0]).toMatchObject({ target_duration_seconds: 45 });
    expect(defaultSets(ex({}))).toHaveLength(3);
  });
});

describe("swapCandidates", () => {
  const bench = ex({ id: "bench", name: "Barbell bench press", primary: ["chest"] });
  const db = ex({ id: "db", name: "Dumbbell bench press", equipment: "dumbbell", primary: ["chest"] });
  const smith = ex({ id: "smith", name: "Smith machine bench press", equipment: "smith_machine", primary: ["chest"] });
  const cgbp = ex({ id: "cgbp", name: "Close-grip bench", primary: ["triceps"], secondary: ["chest"] });
  const dips = ex({
    id: "dips",
    name: "Chest dip",
    equipment: "bodyweight",
    tracking_type: "bodyweight_reps",
    primary: ["chest", "triceps"],
  });
  const plank = ex({ id: "plank", name: "Plank", tracking_type: "duration", primary: ["chest"] });

  it("suggests exercises for the same main muscle, closest match first, never itself", () => {
    const ids = swapCandidates(bench, [bench, db, smith, cgbp, dips, plank]).map((e) => e.id);
    expect(ids).toEqual(["db", "smith", "dips"]);
  });

  it("prefers alternatives that also share the secondary muscles", () => {
    const press = { ...bench, secondary: ["triceps", "front-delts"] };
    const fly = ex({ id: "fly", name: "Assisted fly", equipment: "machine", primary: ["chest"] });
    const dbPress = { ...db, secondary: ["triceps", "front-delts"] };
    expect(swapCandidates(press, [press, fly, dbPress]).map((e) => e.id)).toEqual(["db", "fly"]);
  });
});

describe("weekPlan", () => {
  const dates = ["2026-12-21", "2026-12-22", "2026-12-23"]; // Mon, Tue, Wed
  const pattern = [
    { weekday: 1, workout_template_id: "push", is_rest_day: false },
    { weekday: 2, workout_template_id: null, is_rest_day: true },
  ];

  it("follows the pattern, with days changed for that week taking priority", () => {
    const plan = weekPlan(dates, pattern, [
      {
        id: "s1",
        scheduled_date: "2026-12-22",
        workout_template_id: "push",
        is_rest_day: false,
        status: "planned",
        moved_from_date: "2026-12-21",
      },
    ]);
    expect(plan.map((d) => [d.templateId, d.rest, d.source])).toEqual([
      ["push", false, "programme"],
      ["push", false, "week"],
      [null, false, "none"],
    ]);
  });

  it("is empty without an active programme", () => {
    expect(weekPlan(dates, null, []).every((d) => d.source === "none")).toBe(true);
  });
});

describe("templateInputSchema", () => {
  it("refuses an upside-down rep range and an exercise without sets", () => {
    const exercise = {
      exercise_id: "00000000-0000-4000-8000-000000000001",
      superset_group: null,
      rest_seconds: null,
      notes: null,
    };
    const set = {
      set_type: "working",
      target_reps_min: 12,
      target_reps_max: 8,
      target_weight_kg: null,
      target_rir: null,
      target_duration_seconds: null,
    };
    const base = { name: "Push", notes: null, rest_timer_enabled: null };
    expect(templateInputSchema.safeParse({ ...base, exercises: [{ ...exercise, sets: [set] }] }).success).toBe(false);
    expect(templateInputSchema.safeParse({ ...base, exercises: [{ ...exercise, sets: [] }] }).success).toBe(false);
    expect(
      templateInputSchema.safeParse({
        ...base,
        exercises: [{ ...exercise, sets: [{ ...set, target_reps_min: 8, target_reps_max: 12 }] }],
      }).success,
    ).toBe(true);
  });
});

describe("programme start, rest and moves", () => {
  const row = (over: Partial<ExerciseRow>): ExerciseRow => ({
    id: "x",
    user_id: null,
    based_on_id: null,
    name: "X",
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

  it("uses suggested exercises only when asked, preferring the owner's own version", () => {
    const rows = [
      row({ id: "bench", name: "Barbell bench press" }),
      row({ id: "mine", user_id: "u", based_on_id: "bench", name: "Bench (comp grip)" }),
      row({ id: "ohp", name: "Overhead press" }),
    ];
    const find = exerciseFinder(rows);
    const suggested = programmeStart("push_pull_legs", true, find);
    expect(suggested.days.map((d) => d.name)).toEqual(["Push", "Pull", "Legs"]);
    expect(suggested.days[0].exercises.map((e) => e.exercise_id)).toEqual(["mine", "ohp"]);
    expect(suggested.days[0].exercises[0].sets).toHaveLength(3);
    const empty = programmeStart("push_pull_legs", false, find);
    expect(empty.days.every((d) => d.exercises.length === 0)).toBe(true);
    expect(empty.week).toEqual([0, 1, 2, 0, 1, 2, null]);
  });

  it("gives no rest when the timer is N/A, and falls back to the programme defaults", () => {
    const prog = { rest_timer_enabled: true, default_rest_seconds: 120, warmup_rest_seconds: 60 };
    const working = { set_type: "working" as const };
    const warmup = { set_type: "warmup" as const };
    expect(restSecondsFor(working, { rest_seconds: null }, { rest_timer_enabled: null }, prog)).toBe(120);
    expect(restSecondsFor(warmup, { rest_seconds: null }, { rest_timer_enabled: null }, prog)).toBe(60);
    expect(restSecondsFor(working, { rest_seconds: 90 }, { rest_timer_enabled: null }, prog)).toBe(90);
    expect(restSecondsFor(working, { rest_seconds: 90 }, { rest_timer_enabled: false }, prog)).toBeNull();
    expect(
      restSecondsFor(
        working,
        { rest_seconds: null },
        { rest_timer_enabled: true },
        { ...prog, rest_timer_enabled: false },
      ),
    ).toBe(120);
    expect(
      restSecondsFor(
        working,
        { rest_seconds: null },
        { rest_timer_enabled: null },
        { ...prog, rest_timer_enabled: false },
      ),
    ).toBeNull();
  });

  it("swaps two days when one is moved", () => {
    const mon: PlanDay = { date: "2026-12-21", templateId: "push", rest: false, source: "programme", scheduled: null };
    const sun: PlanDay = { date: "2026-12-27", templateId: null, rest: true, source: "programme", scheduled: null };
    expect(moveDay(mon, sun)).toEqual([
      { date: "2026-12-27", templateId: "push", rest: false, movedFrom: "2026-12-21" },
      { date: "2026-12-21", templateId: null, rest: true, movedFrom: null },
    ]);
  });
});
