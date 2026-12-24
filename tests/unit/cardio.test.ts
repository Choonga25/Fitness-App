import { describe, expect, it } from "vitest";
import {
  acsmMet,
  cardioInputSchema,
  estimateCalories,
  speedFrom,
  targetWithExercise,
  totals,
  weeklyBars,
  type CardioSession,
} from "@/lib/domain/cardio";

const session = (over: Partial<CardioSession>): CardioSession => ({
  id: crypto.randomUUID(),
  session_date: "2026-12-21",
  activity_type: "running",
  custom_activity_name: null,
  duration_seconds: 1800,
  distance_m: 5000,
  avg_speed_kmh: 10,
  incline_percent: null,
  resistance_level: null,
  avg_heart_rate: null,
  max_heart_rate: null,
  calories_kcal: 300,
  calories_source: "estimated",
  intensity: "moderate",
  notes: null,
  ...over,
});

describe("cardio calories", () => {
  it("uses the ACSM walking and running equations when speed is known", () => {
    // 5 km/h at 12% incline: 83.3 m/min → VO2 = 8.33 + 18 + 3.5 ≈ 29.8 → 8.5 MET.
    expect(acsmMet(5, 12)).toBeCloseTo(8.52, 1);
    // 10 km/h flat running: 166.7 m/min → VO2 = 33.3 + 3.5 → 10.5 MET.
    expect(acsmMet(10, 0)).toBeCloseTo(10.52, 1);
  });

  it("estimates net exercise calories and needs a body weight", () => {
    const walk = estimateCalories({
      activity: "incline_walk",
      durationSeconds: 1800,
      weightKg: 90,
      intensity: null,
      speedKmh: 5,
      inclinePercent: 12,
    });
    expect(walk).toBe(Math.round((acsmMet(5, 12) - 1) * 90 * 0.5));
    // Rowing has no speed equation: falls back to the effort table.
    expect(estimateCalories({ activity: "rowing", durationSeconds: 3600, weightKg: 80, intensity: "high" })).toBe(
      Math.round(7.5 * 80),
    );
    expect(
      estimateCalories({ activity: "rowing", durationSeconds: 3600, weightKg: null, intensity: "high" }),
    ).toBeNull();
  });

  it("works out speed from distance and time", () => {
    expect(speedFrom(5000, 1800)).toBe(10);
    expect(speedFrom(null, 1800)).toBeNull();
  });

  it("adds exercise calories to the food target only when switched on", () => {
    const t = { calories_kcal: 2200, protein_g: 180 };
    expect(targetWithExercise(t, 350, false)).toEqual({ ...t, exercise_kcal: 0 });
    expect(targetWithExercise(t, 350, true)).toEqual({ ...t, calories_kcal: 2550, exercise_kcal: 350 });
    expect(targetWithExercise(null, 350, true)).toBeNull();
  });
});

describe("cardio totals", () => {
  it("sums sessions, keeping measured and estimated calories apart", () => {
    const t = totals([session({}), session({ calories_source: "measured", calories_kcal: 200, distance_m: null })]);
    expect(t).toMatchObject({
      sessions: 2,
      minutes: 60,
      distanceM: 5000,
      calories: 500,
      estimated: true,
      measured: true,
    });
  });

  it("builds weekly bars up to this week", () => {
    const bars = weeklyBars(
      [
        session({ session_date: "2026-12-21" }),
        session({ session_date: "2026-12-16" }),
        session({ session_date: "2026-12-14" }),
      ],
      "2026-12-22",
    );
    expect(bars).toHaveLength(12);
    expect(bars.at(-1)).toMatchObject({ start: "2026-12-21", sessions: 1 });
    expect(bars.at(-2)).toMatchObject({ start: "2026-12-14", sessions: 2, minutes: 60 });
  });

  it("checks entries", () => {
    const base = {
      id: null,
      session_date: "2026-12-21",
      activity_type: "running",
      custom_activity_name: null,
      duration_seconds: 1800,
      distance_m: 5000,
      avg_speed_kmh: null,
      incline_percent: null,
      resistance_level: null,
      avg_heart_rate: 150,
      max_heart_rate: 172,
      calories_kcal: null,
      calories_source: "none",
      intensity: "moderate",
      notes: null,
    };
    expect(cardioInputSchema.safeParse(base).success).toBe(true);
    expect(cardioInputSchema.safeParse({ ...base, activity_type: "custom" }).success).toBe(false);
    expect(cardioInputSchema.safeParse({ ...base, calories_kcal: 300 }).success).toBe(false);
    expect(cardioInputSchema.safeParse({ ...base, max_heart_rate: 120 }).success).toBe(false);
  });
});
