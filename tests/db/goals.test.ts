import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Goals keep their history when changed (PROJECT_SPEC.md §25). */
describe.skipIf(!enabled)("goal changes", () => {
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

  const start = (user: TestUser, args: Record<string, unknown>) =>
    user.client.rpc("start_goal", { p_start_date: "2026-12-15", ...args });

  it("supersedes the open goal of the same type and links the new one to it", async () => {
    const first = await start(dana, {
      p_goal_type: "body_weight",
      p_title: "Reach 85 kg",
      p_target_value: 85,
      p_unit: "kg",
    });
    expect(first.error).toBeNull();
    await start(eli, { p_goal_type: "body_weight", p_title: "Eli's goal", p_target_value: 70, p_unit: "kg" });

    const second = await start(dana, {
      p_goal_type: "body_weight",
      p_title: "Reach 82 kg",
      p_target_value: 82,
      p_unit: "kg",
    });
    expect(second.error).toBeNull();

    const { data } = await dana.client
      .from("goals")
      .select("id, status, supersedes_id, target_value")
      .eq("goal_type", "body_weight")
      .order("created_at");
    expect(data).toHaveLength(2);
    expect(data![0]).toMatchObject({ id: first.data, status: "superseded" });
    expect(data![1]).toMatchObject({ id: second.data, status: "active", supersedes_id: first.data });

    // The other user's goal is untouched.
    const { data: eliGoals } = await eli.client.from("goals").select("status");
    expect(eliGoals).toEqual([{ status: "active" }]);
  });

  it("allows only one open goal of a type but any number of milestones", async () => {
    const { error } = await dana.client
      .from("goals")
      .insert({ goal_type: "body_weight", title: "Duplicate", target_value: 80, start_date: "2026-12-15" });
    expect(error?.code).toBe("23505");

    expect((await start(dana, { p_goal_type: "milestone", p_title: "First chin-up" })).error).toBeNull();
    expect((await start(dana, { p_goal_type: "milestone", p_title: "100 kg bench" })).error).toBeNull();
    const { count } = await dana.client
      .from("goals")
      .select("id", { count: "exact", head: true })
      .eq("goal_type", "milestone")
      .eq("status", "active");
    expect(count).toBe(2);
  });

  it("requires completed goals to record when they were completed", async () => {
    const { data: goal } = await dana.client
      .from("goals")
      .select("id")
      .eq("status", "active")
      .eq("goal_type", "body_weight")
      .single();
    const bad = await dana.client.from("goals").update({ status: "completed" }).eq("id", goal!.id);
    expect(bad.error?.code).toBe("23514");
    const ok = await dana.client
      .from("goals")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", goal!.id);
    expect(ok.error).toBeNull();
  });

  it("can't be called without signing in", async () => {
    const { error } = await anonClient().rpc("start_goal", {
      p_goal_type: "milestone",
      p_title: "Nope",
      p_start_date: "2026-12-15",
    });
    expect(error).not.toBeNull();
  });
});
