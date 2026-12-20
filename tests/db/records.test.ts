import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Rest timer settings, quick weight step and personal records (§14, §27). */
describe.skipIf(!enabled)("rest timer and personal records", () => {
  let dana: TestUser;
  let eli: TestUser;
  let bench: string;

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

  it("keeps a sensible quick weight step", async () => {
    const ok = await dana.client.from("user_preferences").update({ weight_step_kg: 1.25 }).eq("user_id", dana.id);
    expect(ok.error).toBeNull();
    const bad = await dana.client.from("user_preferences").update({ weight_step_kg: 0 }).eq("user_id", dana.id);
    expect(bad.error).not.toBeNull();
  });

  it("keeps the rest timer with the workout, and stores each record once, privately", async () => {
    const setId = randomUUID();
    const exerciseRowId = randomUUID();
    const draft = {
      id: randomUUID(),
      name: "Push",
      session_date: "2026-12-21",
      programme_id: null,
      workout_template_id: null,
      started_at: "2026-12-20T22:00:00Z",
      notes: null,
      rest_timer: { enabled: false, working_seconds: 90, warmup_seconds: 45 },
      rest_until: null,
      rest_total: null,
      exercises: [
        {
          id: exerciseRowId,
          exercise_id: bench,
          exercise_name: "Barbell bench press",
          tracking_type: "weight_reps",
          superset_group: null,
          rest_seconds: 180,
          notes: null,
          sets: [{ id: setId, set_type: "working", reps: 5, weight_kg: 100, is_completed: true }],
        },
      ],
    };
    expect((await dana.client.rpc("save_workout_session", { p_draft: draft })).error).toBeNull();
    const { data: s } = await dana.client
      .from("workout_sessions")
      .select("template_snapshot")
      .eq("id", draft.id)
      .single();
    expect(s!.template_snapshot).toMatchObject({
      rest_timer: { enabled: false, working_seconds: 90 },
      exercise_rest: { [exerciseRowId]: 180 },
    });

    const record = {
      exercise_id: bench,
      workout_set_id: setId,
      record_type: "max_weight",
      value: 100,
      reps: 5,
      weight_kg: 100,
      achieved_at: new Date().toISOString(),
    };
    expect(
      (await dana.client.from("personal_records").upsert(record, { onConflict: "workout_set_id,record_type" })).error,
    ).toBeNull();
    expect(
      (
        await dana.client
          .from("personal_records")
          .upsert({ ...record, value: 101 }, { onConflict: "workout_set_id,record_type" })
      ).error,
    ).toBeNull();
    const { data: rows } = await dana.client.from("personal_records").select("value");
    expect(rows).toEqual([{ value: 101 }]);

    const { data: seen } = await eli.client.from("personal_records").select("id");
    expect(seen).toHaveLength(0);
    // Eli can't attach a record to Dana's set.
    const { error } = await eli.client.from("personal_records").insert({ ...record, record_type: "best_e1rm" });
    expect(error).not.toBeNull();
  });
});
