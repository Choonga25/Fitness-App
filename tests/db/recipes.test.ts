import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Starter recipes, your own recipes and logging recipes (PROJECT_SPEC.md §10). */
describe.skipIf(!enabled)("recipe library", () => {
  let dana: TestUser;
  let eli: TestUser;
  const recipeId = crypto.randomUUID();

  beforeAll(async () => {
    dana = await createTestUser("dana-recipes");
    eli = await createTestUser("eli-recipes");
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("shares at least 50 starter recipes built from AFCD ingredients, read-only", async () => {
    const { data: recipes } = await dana.client
      .from("recipes")
      .select("id, title, protein_g_per_serving")
      .is("user_id", null);
    expect(recipes!.length).toBeGreaterThanOrEqual(50);
    const { data: foods } = await dana.client.from("foods").select("id").eq("source", "afcd");
    expect(foods!.length).toBeGreaterThanOrEqual(100);
    const starter = recipes![0];
    const upd = await dana.client.from("recipes").update({ title: "Hacked" }).eq("id", starter.id).select("id");
    expect(upd.data).toEqual([]);
    const del = await dana.client.from("recipe_ingredients").delete().eq("recipe_id", starter.id).select("id");
    expect(del.data).toEqual([]);
  });

  it("keeps your own recipes private and checks ingredient ownership", async () => {
    const { data: chicken } = await dana.client
      .from("foods")
      .select("id")
      .eq("source", "afcd")
      .ilike("name", "Chicken breast%")
      .single();
    const ins = await dana.client.from("recipes").insert({ id: recipeId, title: "Dana's bowl", servings: 2 });
    expect(ins.error).toBeNull();
    const line = await dana.client
      .from("recipe_ingredients")
      .insert({ recipe_id: recipeId, food_id: chicken!.id, quantity: 300, unit: "g", amount_g: 300 });
    expect(line.error).toBeNull();
    expect((await eli.client.from("recipes").select("id").eq("id", recipeId)).data).toEqual([]);
    // Someone else can't add lines to it.
    const planted = await eli.client
      .from("recipe_ingredients")
      .insert({ recipe_id: recipeId, food_id: chicken!.id, quantity: 1, unit: "g" });
    expect(planted.error).not.toBeNull();
  });

  it("logs a recipe to the diary and favourites it", async () => {
    const { data: meal } = await dana.client.from("meal_categories").select("id").limit(1).single();
    const entry = await dana.client.from("food_diary_entries").insert({
      entry_date: "2026-12-25",
      meal_category_id: meal!.id,
      recipe_id: recipeId,
      quantity: 1,
      unit: "serving",
      food_name: "Dana's bowl",
      data_quality: "verified",
      source: "recipe",
      energy_kcal: 300,
    });
    expect(entry.error).toBeNull();
    const fav = await dana.client.from("recipe_favourites").insert({ recipe_id: recipeId });
    expect(fav.error).toBeNull();
    // Eli can't log Dana's recipe.
    const { data: eliMeal } = await eli.client.from("meal_categories").select("id").limit(1).single();
    const bad = await eli.client.from("food_diary_entries").insert({
      entry_date: "2026-12-25",
      meal_category_id: eliMeal!.id,
      recipe_id: recipeId,
      quantity: 1,
      unit: "serving",
      food_name: "Stolen",
      data_quality: "verified",
      source: "recipe",
    });
    expect(bad.error).not.toBeNull();
  });
});
