import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Planner settings and saved day plans (PROJECT_SPEC.md §9). */
describe.skipIf(!enabled)("meal planner", () => {
  let dana: TestUser;
  let eli: TestUser;

  beforeAll(async () => {
    dana = await createTestUser("dana-planner");
    eli = await createTestUser("eli-planner");
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("starts with the owner's default tolerances and checks their range", async () => {
    const { data } = await dana.client
      .from("meal_plan_preferences")
      .select("kcal_tolerance_pct, protein_over_pct, macro_tolerance_pct")
      .eq("user_id", dana.id)
      .single();
    expect(data).toEqual({ kcal_tolerance_pct: 5, protein_over_pct: 10, macro_tolerance_pct: 10 });
    const bad = await dana.client
      .from("meal_plan_preferences")
      .update({ kcal_tolerance_pct: 60 })
      .eq("user_id", dana.id);
    expect(bad.error).not.toBeNull();
  });

  it("keeps saved plans private and links entries to shared recipes", async () => {
    const { data: recipe } = await dana.client
      .from("recipes")
      .select("id, title")
      .is("user_id", null)
      .limit(1)
      .single();
    const { data: plan, error } = await dana.client
      .from("meal_plans")
      .insert({ name: "Day plan", start_date: "2026-12-25", end_date: "2026-12-25", mode: "variety" })
      .select("id")
      .single();
    expect(error).toBeNull();
    const entry = await dana.client.from("meal_plan_entries").insert({
      meal_plan_id: plan!.id,
      plan_date: "2026-12-25",
      slot: 1,
      recipe_id: recipe!.id,
      recipe_title: recipe!.title,
      servings: 1.25,
      energy_kcal: 500,
    });
    expect(entry.error).toBeNull();
    expect((await eli.client.from("meal_plans").select("id").eq("id", plan!.id)).data).toEqual([]);
    const planted = await eli.client.from("meal_plan_entries").insert({
      meal_plan_id: plan!.id,
      plan_date: "2026-12-25",
      slot: 2,
      recipe_title: "Planted",
      servings: 1,
    });
    expect(planted.error).not.toBeNull();
  });
});
