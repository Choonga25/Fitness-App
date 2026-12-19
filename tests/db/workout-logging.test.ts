import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Logged workouts are saved whole from the device's draft, privately (§14, §27). */
describe.skipIf(!enabled)("workout logging", () => {
  let dana: TestUser;
  let eli: TestUser;
  let bench: string;

  const set = (over: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    set_type: "working",
    reps: 8,
    weight_kg: 80,
    is_completed: true,
    completed_at: new Date().toISOString(),
    ...over,
  });
  const draft = (over: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    name: "Push",
    session_date: "2026-12-21",
    programme_id: null,
    workout_template_id: null,
    started_at: "2026-12-20T22:00:00Z",
    notes: null,
    exercises: [
      {
        id: randomUUID(),
        exercise_id: bench,
        exercise_name: "Barbell bench press",
        tracking_type: "weight_reps",
        superset_group: null,
        notes: null,
        sets: [set({ set_type: "warmup", weight_kg: 40, reps: 10 }), set(), set({ is_completed: false, reps: null })],
      },
    ],
    ...over,
  });

  beforeAll(async () => {
    dana = await createTestUser("dana");
    eli = await createTestUser("eli");
    const { data } = await dana.client
      .from("exercises")
      .select("id")
      .is("user_id", null)
      .eq("name", "Barbell bench press")
      .single();
    bench = data!.id;
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("saves a draft repeatedly without duplicating, and removes sets taken out", async () => {
    const d = draft();
    expect((await dana.client.rpc("save_workout_session", { p_draft: d })).error).toBeNull();
    expect((await dana.client.rpc("save_workout_session", { p_draft: d })).error).toBeNull();
    const { data: sets } = await dana.client.from("workout_sets").select("id, set_number");
    expect(sets).toHaveLength(3);

    d.exercises[0].sets = d.exercises[0].sets.slice(0, 2);
    expect((await dana.client.rpc("save_workout_session", { p_draft: d })).error).toBeNull();
    const { data: after } = await dana.client
      .from("workout_sessions")
      .select("status, workout_exercises(exercise_name, workout_sets(set_number, weight_kg))")
      .eq("id", d.id)
      .single();
    expect(after!.status).toBe("in_progress");
    expect(after!.workout_exercises[0].workout_sets).toHaveLength(2);

    // Eli can't read it, overwrite it, or move a set into his own workout.
    const { data: seen } = await eli.client.from("workout_sessions").select("id").eq("id", d.id);
    expect(seen).toHaveLength(0);
    expect((await eli.client.rpc("save_workout_session", { p_draft: d })).error).not.toBeNull();
    const mine = draft();
    mine.exercises[0].sets = [d.exercises[0].sets[0]];
    expect((await eli.client.rpc("save_workout_session", { p_draft: mine })).error).not.toBeNull();
  });

  it("finishing records the duration and marks the planned day done", async () => {
    const { data: prog } = await dana.client.rpc("create_programme", {
      p_name: "PPL",
      p_split_type: "custom",
      p_days: [{ name: "Push", exercises: [] }],
      p_week: [0, null, null, null, null, null, null],
    });
    const { data: tpl } = await dana.client.from("workout_templates").select("id").eq("programme_id", prog).single();
    const d = draft({ programme_id: prog, workout_template_id: tpl!.id, session_date: "2026-12-28" });
    const { error } = await dana.client.rpc("save_workout_session", {
      p_draft: d,
      p_status: "completed",
      p_ended_at: "2026-12-20T23:05:00Z",
    });
    expect(error).toBeNull();
    const { data: s } = await dana.client
      .from("workout_sessions")
      .select("status, duration_seconds, scheduled_workout_id")
      .eq("id", d.id)
      .single();
    expect(s).toMatchObject({ status: "completed", duration_seconds: 3900 });
    const { data: day } = await dana.client
      .from("scheduled_workouts")
      .select("id, status, workout_template_id")
      .eq("scheduled_date", "2026-12-28")
      .single();
    expect(day).toMatchObject({ id: s!.scheduled_workout_id, status: "completed", workout_template_id: tpl!.id });

    // A finished workout needs an end time.
    const bad = await dana.client.rpc("save_workout_session", { p_draft: draft(), p_status: "completed" });
    expect(bad.error).not.toBeNull();
  });
});
