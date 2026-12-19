import { describe, expect, it } from "vitest";
import { exerciseInputSchema, filterExercises, libraryExercises, type ExerciseRow } from "@/lib/domain/exercises";

const CHEST = "00000000-0000-4000-8000-000000000001";
const TRICEPS = "00000000-0000-4000-8000-000000000002";
const LATS = "00000000-0000-4000-8000-000000000003";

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

const bench = ex({
  id: "bench",
  name: "Barbell bench press",
  aliases: ["Bench press"],
  primary: [CHEST],
  secondary: [TRICEPS],
});
const pushdown = ex({ id: "pushdown", name: "Rope triceps pushdown", equipment: "cable", primary: [TRICEPS] });
const pullup = ex({
  id: "pullup",
  name: "Pull-up",
  equipment: "bodyweight",
  tracking_type: "bodyweight_reps",
  primary: [LATS],
});

describe("libraryExercises", () => {
  it("shows the owner's version in place of the built-in it replaces, and hides archived ones", () => {
    const mine = ex({ id: "mine", user_id: "u1", based_on_id: "bench", name: "Bench (paused)", primary: [CHEST] });
    const archived = ex({ id: "old", user_id: "u1", name: "Old thing", is_archived: true });
    const names = libraryExercises([bench, pushdown, mine, archived]).map((e) => e.name);
    expect(names).toEqual(["Bench (paused)", "Rope triceps pushdown"]);
  });

  it("shows the built-in again when the owner's version is archived", () => {
    const mine = ex({ id: "mine", user_id: "u1", based_on_id: "bench", is_archived: true });
    expect(libraryExercises([bench, mine]).map((e) => e.id)).toEqual(["bench"]);
  });
});

describe("filterExercises", () => {
  const all = [bench, pushdown, pullup];

  it("matches every word in names and aliases, ignoring case and punctuation", () => {
    expect(filterExercises(all, { query: "PULL up" }).map((e) => e.id)).toEqual(["pullup"]);
    expect(filterExercises(all, { query: "bench press" }).map((e) => e.id)).toEqual(["bench"]);
    expect(filterExercises(all, { query: "triceps rope" }).map((e) => e.id)).toEqual(["pushdown"]);
  });

  it("filters by muscle, as primary only or any role, and by equipment", () => {
    expect(filterExercises(all, { muscleId: TRICEPS }).map((e) => e.id)).toEqual(["bench", "pushdown"]);
    expect(filterExercises(all, { muscleId: TRICEPS, muscleRole: "primary" }).map((e) => e.id)).toEqual(["pushdown"]);
    expect(filterExercises(all, { equipment: "bodyweight" }).map((e) => e.id)).toEqual(["pullup"]);
  });
});

describe("exerciseInputSchema", () => {
  const valid = {
    name: " Paused bench ",
    equipment: "barbell",
    tracking_type: "weight_reps",
    is_unilateral: false,
    primary: [CHEST],
    secondary: [TRICEPS],
    instructions: "",
  } as const;

  it("trims and accepts a valid exercise", () => {
    const parsed = exerciseInputSchema.parse(valid);
    expect(parsed.name).toBe("Paused bench");
    expect(parsed.instructions).toBeNull();
  });

  it("needs a primary muscle and keeps primary and secondary apart", () => {
    expect(exerciseInputSchema.safeParse({ ...valid, primary: [] }).success).toBe(false);
    expect(exerciseInputSchema.safeParse({ ...valid, secondary: [CHEST] }).success).toBe(false);
  });
});
