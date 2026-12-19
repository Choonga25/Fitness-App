import { describe, expect, it } from "vitest";
import {
  bestsFrom,
  estimatedOneRepMax,
  recordsBeatenBySet,
  setRecordValues,
  workoutRecords,
} from "@/lib/domain/records";
import { emptySet, type DraftSet } from "@/lib/domain/workout";

let seq = 0;
const set = (over: Partial<DraftSet>): DraftSet => ({ ...emptySet(`s${++seq}`), is_completed: true, ...over });

describe("estimated one-rep max", () => {
  it("uses Epley up to 12 reps and the weight itself for a single", () => {
    expect(estimatedOneRepMax(100, 1)).toBe(100);
    expect(estimatedOneRepMax(100, 5)).toBe(116.7);
    expect(estimatedOneRepMax(100, 13)).toBeNull();
    expect(estimatedOneRepMax(null, 5)).toBeNull();
  });
});

describe("record values", () => {
  it("ignores warm-ups and unticked sets, and fits each tracking type", () => {
    expect(setRecordValues(set({ set_type: "warmup", weight_kg: 60, reps: 5 }), "weight_reps")).toEqual([]);
    expect(setRecordValues(set({ is_completed: false, weight_kg: 60, reps: 5 }), "weight_reps")).toEqual([]);
    expect(setRecordValues(set({ weight_kg: 100, reps: 5 }), "weight_reps").map((v) => [v.type, v.value])).toEqual([
      ["max_weight", 100],
      ["best_e1rm", 116.7],
      ["best_set_volume", 500],
    ]);
    expect(setRecordValues(set({ reps: 15 }), "bodyweight_reps").map((v) => v.type)).toEqual(["max_reps"]);
    expect(setRecordValues(set({ reps: 8, assistance_kg: 20 }), "assisted_bodyweight").map((v) => v.type)).toEqual([
      "max_reps",
      "least_assistance",
    ]);
    expect(setRecordValues(set({ duration_seconds: 90 }), "duration").map((v) => v.type)).toEqual(["longest_duration"]);
  });
});

describe("workout records", () => {
  it("keeps only the best set of each type, and only when it beats the earlier best", () => {
    const bests = bestsFrom([
      { record_type: "max_weight", value: 100 },
      { record_type: "max_weight", value: 95 },
      { record_type: "best_e1rm", value: 125 },
      { record_type: "best_set_volume", value: 900 },
    ]);
    expect(bests).toEqual({ max_weight: 100, best_e1rm: 125, best_set_volume: 900 });
    const a = set({ weight_kg: 102.5, reps: 3 });
    const b = set({ weight_kg: 105, reps: 2 });
    const records = workoutRecords([a, b, set({ weight_kg: 80, reps: 10 })], "weight_reps", bests);
    expect(records.map((r) => [r.type, r.value, r.set_id === b.id, r.beatPrevious])).toEqual([
      ["max_weight", 105, true, true],
    ]);
  });

  it("stores first-time bests without announcing them, and assistance counts lower as better", () => {
    const first = workoutRecords([set({ reps: 10, assistance_kg: 30 })], "assisted_bodyweight", {});
    expect(first.every((r) => !r.beatPrevious)).toBe(true);
    const better = workoutRecords([set({ reps: 6, assistance_kg: 20 })], "assisted_bodyweight", {
      max_reps: 10,
      least_assistance: 30,
    });
    expect(better.map((r) => r.type)).toEqual(["least_assistance"]);
  });

  it("announces a ticked set only when it beats both earlier records and this workout's earlier sets", () => {
    const bests = { max_weight: 100 };
    const earlier = set({ weight_kg: 105, reps: 1 });
    expect(recordsBeatenBySet(set({ weight_kg: 102.5, reps: 1 }), "weight_reps", bests, [earlier])).toEqual([]);
    expect(
      recordsBeatenBySet(set({ weight_kg: 107.5, reps: 1 }), "weight_reps", bests, [earlier]).map((r) => r.type),
    ).toEqual(["max_weight"]);
    expect(recordsBeatenBySet(set({ weight_kg: 50, reps: 1 }), "weight_reps", {}, [])).toEqual([]);
  });
});
