import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Cardio sessions and the daily cardio goal (PROJECT_SPEC.md §16). */
describe.skipIf(!enabled)("cardio", () => {
  let dana: TestUser;
  let eli: TestUser;

  beforeAll(async () => {
    dana = await createTestUser("dana");
    eli = await createTestUser("eli");
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("accepts a daily cardio minutes goal", async () => {
    const { error } = await dana.client.rpc("start_goal", {
      p_start_date: "2026-12-25",
      p_goal_type: "daily_cardio_minutes",
      p_title: "30 minutes of cardio a day",
      p_target_value: 30,
      p_unit: "min",
    });
    expect(error).toBeNull();
  });

  it("keeps sessions private and labels calories measured or estimated", async () => {
    const { error } = await dana.client.from("cardio_sessions").insert({
      session_date: "2026-12-25",
      activity_type: "incline_walk",
      duration_seconds: 1800,
      calories_kcal: 280,
      calories_source: "estimated",
    });
    expect(error).toBeNull();
    // Calories without a source are refused.
    const bad = await dana.client.from("cardio_sessions").insert({
      session_date: "2026-12-25",
      activity_type: "running",
      duration_seconds: 1800,
      calories_kcal: 280,
    });
    expect(bad.error).not.toBeNull();
    const { data } = await eli.client.from("cardio_sessions").select("id");
    expect(data).toEqual([]);
  });
});
