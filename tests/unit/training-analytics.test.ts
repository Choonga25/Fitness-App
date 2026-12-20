import { describe, expect, it } from "vitest";
import {
  exerciseProgress,
  isPlateau,
  trend,
  weeklySummary,
  type LoggedExercise,
  type LoggedSet,
} from "@/lib/domain/training-analytics";

const s = (over: Partial<LoggedSet>): LoggedSet => ({
  set_type: "working",
  reps: null,
  weight_kg: null,
  added_weight_kg: null,
  assistance_kg: null,
  duration_seconds: null,
  distance_m: null,
  is_completed: true,
  ...over,
});
const ex = (session: string, date: string, sets: LoggedSet[], over: Partial<LoggedExercise> = {}): LoggedExercise => ({
  session_id: session,
  session_date: date,
  exercise_id: "bench",
  tracking_type: "weight_reps",
  sets,
  ...over,
});

describe("exerciseProgress", () => {
  it("summarises each session from completed working and drop sets, oldest first", () => {
    const points = exerciseProgress(
      [
        ex("b", "2026-12-10", [s({ weight_kg: 82.5, reps: 6 }), s({ weight_kg: 82.5, reps: 8 })]),
        ex("a", "2026-12-03", [
          s({ set_type: "warmup", weight_kg: 120, reps: 1 }),
          s({ weight_kg: 80, reps: 8 }),
          s({ set_type: "drop", weight_kg: 60, reps: 10 }),
          s({ weight_kg: 100, reps: 8, is_completed: false }),
        ]),
      ],
      "weight_reps",
    );
    expect(points.map((p) => p.date)).toEqual(["2026-12-03", "2026-12-10"]);
    expect(points[0]).toMatchObject({ sets: 2, topWeightKg: 80, topWeightReps: 8, volumeKg: 1240, maxReps: 10 });
    expect(points[0].bestE1rmKg).toBe(101.3);
    expect(points[1]).toMatchObject({ topWeightKg: 82.5, topWeightReps: 8, volumeKg: 1155 });
  });

  it("orders two sessions on the same day by start time", () => {
    const points = exerciseProgress(
      [
        ex("z-first", "2026-12-10", [s({ weight_kg: 60, reps: 8 })], { started_at: "2026-12-10T07:00:00Z" }),
        ex("a-second", "2026-12-10", [s({ weight_kg: 65, reps: 8 })], { started_at: "2026-12-10T18:00:00Z" }),
      ],
      "weight_reps",
    );
    expect(points.map((p) => p.topWeightKg)).toEqual([60, 65]);
  });

  it("keeps different ways of tracking apart, and handles assisted and timed exercises", () => {
    const rows = [
      ex("a", "2026-12-01", [s({ reps: 8, assistance_kg: 30 }), s({ reps: 6, assistance_kg: 20 })], {
        tracking_type: "assisted_bodyweight",
      }),
      ex("b", "2026-12-02", [s({ reps: 10, weight_kg: 50 })]),
    ];
    const assisted = exerciseProgress(rows, "assisted_bodyweight");
    expect(assisted).toHaveLength(1);
    expect(assisted[0]).toMatchObject({
      leastAssistanceKg: 20,
      maxReps: 8,
      totalReps: 14,
      volumeKg: null,
      topWeightKg: null,
    });
    const timed = exerciseProgress(
      [
        ex("c", "2026-12-03", [s({ duration_seconds: 45 }), s({ duration_seconds: 60 })], {
          tracking_type: "duration",
        }),
      ],
      "duration",
    );
    expect(timed[0]).toMatchObject({ longestSeconds: 60, totalSeconds: 105 });
  });
});

describe("trend", () => {
  const pts = (values: number[]) =>
    exerciseProgress(
      values.map((w, i) => ex(`s${i}`, `2026-11-${String(10 + i).padStart(2, "0")}`, [s({ weight_kg: w, reps: 5 })])),
      "weight_reps",
    );

  it("reports first, latest, best and change without advice", () => {
    const t = trend(pts([100, 102.5, 105, 102.5]), "topWeightKg");
    expect(t).toMatchObject({
      sessions: 4,
      first: 100,
      latest: 102.5,
      best: 105,
      bestDate: "2026-11-12",
      sessionsSinceBest: 1,
    });
    expect(t.change).toBeCloseTo(0.025);
    expect(isPlateau(t)).toBe(false);
  });

  it("flags a plateau after four sessions without a new best", () => {
    expect(isPlateau(trend(pts([100, 105, 105, 100, 102.5, 105]), "topWeightKg"))).toBe(false); // equal counts as matching the best
    expect(isPlateau(trend(pts([100, 105, 100, 102.5, 102.5, 100]), "topWeightKg"))).toBe(true);
    expect(trend([], "topWeightKg").sessions).toBe(0);
  });

  it("treats less assistance as better", () => {
    const points = exerciseProgress(
      [30, 25, 20].map((a, i) =>
        ex(`s${i}`, `2026-11-1${i}`, [s({ reps: 5, assistance_kg: a })], { tracking_type: "assisted_bodyweight" }),
      ),
      "assisted_bodyweight",
    );
    const t = trend(points, "leastAssistanceKg");
    expect(t).toMatchObject({ best: 20, sessionsSinceBest: 0 });
    expect(t.change).toBeCloseTo(1 / 3);
  });
});

describe("weeklySummary", () => {
  it("counts workouts, working sets, sets per muscle and planned workouts done", () => {
    const w = weeklySummary({
      sessions: [
        { id: "a", session_date: "2026-12-21", duration_seconds: 3600 },
        { id: "b", session_date: "2026-12-21", duration_seconds: 600 },
        { id: "c", session_date: "2026-12-23", duration_seconds: null },
      ],
      exercises: [
        ex("a", "2026-12-21", [
          s({ set_type: "warmup", reps: 5 }),
          s({ reps: 8 }),
          s({ reps: 8 }),
          s({ reps: 8, is_completed: false }),
        ]),
        ex("c", "2026-12-23", [s({ reps: 10 })], { exercise_id: "row" }),
      ],
      muscles: new Map([
        ["bench", { primary: ["chest"], secondary: ["triceps"] }],
        ["row", { primary: ["lats"], secondary: [] }],
      ]),
      plannedDates: ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-25"],
    });
    expect(w).toMatchObject({
      workouts: 3,
      workingSets: 3,
      trainingDays: 2,
      durationSeconds: 4200,
      planned: 4,
      plannedDone: 2,
      completion: 0.5,
    });
    expect(w.setsByMuscle).toEqual([
      { muscleId: "chest", sets: 2 },
      { muscleId: "lats", sets: 1 },
      { muscleId: "triceps", sets: 1 },
    ]);
    expect(weeklySummary({ sessions: [], exercises: [], muscles: new Map(), plannedDates: [] }).completion).toBeNull();
  });
});
