import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Shopping lists made from meal plans (PROJECT_SPEC.md §11). */
describe.skipIf(!enabled)("shopping lists", () => {
  let dana: TestUser;
  let eli: TestUser;

  beforeAll(async () => {
    dana = await createTestUser("dana-shopping");
    eli = await createTestUser("eli-shopping");
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("keeps lists private and links items to shared foods and starter prices", async () => {
    const { data: plan } = await dana.client
      .from("meal_plans")
      .insert({ name: "Week", start_date: "2026-12-28", end_date: "2027-01-03", mode: "variety" })
      .select("id")
      .single();
    const { data: store } = await dana.client.from("supermarkets").select("id").eq("slug", "coles").single();
    const { data: product } = await dana.client
      .from("grocery_products")
      .select("id, food_id")
      .is("user_id", null)
      .limit(1)
      .single();

    const { data: list, error } = await dana.client
      .from("shopping_lists")
      .insert({
        name: "Shopping for Week",
        meal_plan_id: plan!.id,
        supermarket_id: store!.id,
        date_from: "2026-12-28",
        date_to: "2027-01-03",
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    const items = await dana.client.from("shopping_list_items").insert([
      {
        shopping_list_id: list!.id,
        food_id: product!.food_id,
        grocery_product_id: product!.id,
        name: "From the plan",
        category: "meat_poultry",
        quantity: 850,
        unit: "g",
        packs_needed: 1,
        consumed_cost_aud: 11.9,
        purchase_cost_aud: 14,
        is_custom: false,
      },
      { shopping_list_id: list!.id, name: "Paper towel", category: "other", is_custom: true },
    ]);
    expect(items.error).toBeNull();

    // Ticking off and marking as owned
    const tick = await dana.client
      .from("shopping_list_items")
      .update({ is_purchased: true })
      .eq("shopping_list_id", list!.id)
      .eq("name", "Paper towel")
      .select("is_purchased");
    expect(tick.data).toEqual([{ is_purchased: true }]);

    // Only the nine spec categories
    const bad = await dana.client
      .from("shopping_list_items")
      .insert({ shopping_list_id: list!.id, name: "Odd", category: "toys" });
    expect(bad.error).not.toBeNull();

    // Eli can't see, add to or link to Dana's list and plan
    expect((await eli.client.from("shopping_lists").select("id").eq("id", list!.id)).data).toEqual([]);
    expect((await eli.client.from("shopping_list_items").select("id").eq("shopping_list_id", list!.id)).data).toEqual(
      [],
    );
    const planted = await eli.client
      .from("shopping_list_items")
      .insert({ shopping_list_id: list!.id, name: "Planted", category: "other" });
    expect(planted.error).not.toBeNull();
    const linked = await eli.client.from("shopping_lists").insert({ name: "Linked", meal_plan_id: plan!.id });
    expect(linked.error).not.toBeNull();
    const changed = await eli.client
      .from("shopping_list_items")
      .update({ is_purchased: false })
      .eq("shopping_list_id", list!.id)
      .select("id");
    expect(changed.data).toEqual([]);

    // Deleting the plan keeps the list
    await dana.client.from("meal_plans").delete().eq("id", plan!.id);
    const { data: kept } = await dana.client.from("shopping_lists").select("meal_plan_id").eq("id", list!.id).single();
    expect(kept).toEqual({ meal_plan_id: null });
  });
});
