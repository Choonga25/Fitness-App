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

  it("links a logged planned meal to its entry and copies plans privately", async () => {
    const { data: recipe } = await dana.client
      .from("recipes")
      .select("id, title")
      .is("user_id", null)
      .limit(1)
      .single();
    const { data: plan } = await dana.client
      .from("meal_plans")
      .insert({ name: "Week", start_date: "2026-12-21", end_date: "2026-12-27", mode: "mixed" })
      .select("id")
      .single();
    const { data: entry } = await dana.client
      .from("meal_plan_entries")
      .insert({
        meal_plan_id: plan!.id,
        plan_date: "2026-12-21",
        slot: 1,
        recipe_id: recipe!.id,
        recipe_title: recipe!.title,
        servings: 1,
        scheduled_time: "07:30",
        energy_kcal: 450,
      })
      .select("id")
      .single();
    const { data: meal } = await dana.client.from("meal_categories").select("id").limit(1).single();
    const diary = {
      entry_date: "2026-12-21",
      meal_category_id: meal!.id,
      recipe_id: recipe!.id,
      meal_plan_entry_id: entry!.id,
      quantity: 1,
      unit: "serving",
      food_name: recipe!.title,
      data_quality: "verified",
      source: "recipe",
      energy_kcal: 450,
    };
    const logged = await dana.client
      .from("food_diary_entries")
      .insert({ ...diary, user_id: dana.id })
      .select("id")
      .single();
    expect(logged.error).toBeNull();

    // Another user can't link their diary to Dana's planned meal.
    const { data: eliMeal } = await eli.client.from("meal_categories").select("id").limit(1).single();
    const planted = await eli.client
      .from("food_diary_entries")
      .insert({ ...diary, meal_category_id: eliMeal!.id, user_id: eli.id });
    expect(planted.error).not.toBeNull();

    // A copy records where it came from and stays private.
    const { data: copy, error } = await dana.client
      .from("meal_plans")
      .insert({
        name: "Week (copy)",
        start_date: "2027-01-04",
        end_date: "2027-01-10",
        mode: "mixed",
        duplicated_from_id: plan!.id,
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    expect((await eli.client.from("meal_plans").select("id").eq("id", copy!.id)).data).toEqual([]);
    const eliCopy = await eli.client
      .from("meal_plans")
      .insert({ name: "Stolen", start_date: "2027-01-04", end_date: "2027-01-10", duplicated_from_id: plan!.id });
    expect(eliCopy.error).not.toBeNull();

    // Removing the planned meal keeps the diary entry and clears the link.
    await dana.client.from("meal_plan_entries").delete().eq("id", entry!.id);
    const { data: kept } = await dana.client
      .from("food_diary_entries")
      .select("meal_plan_entry_id")
      .eq("id", logged.data!.id)
      .single();
    expect(kept).toEqual({ meal_plan_entry_id: null });
  });
});
