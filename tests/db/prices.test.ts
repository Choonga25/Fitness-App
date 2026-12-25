import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Starter prices, your own prices and preferred supermarkets (PROJECT_SPEC.md §11). */
describe.skipIf(!enabled)("grocery prices", () => {
  let dana: TestUser;
  let eli: TestUser;

  beforeAll(async () => {
    dana = await createTestUser("dana-prices");
    eli = await createTestUser("eli-prices");
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("shares starter prices as labelled, read-only estimates", async () => {
    const { data: prices } = await dana.client
      .from("grocery_prices")
      .select("id, source, is_estimate, recorded_on, grocery_product_id")
      .is("user_id", null);
    expect(prices!.length).toBeGreaterThanOrEqual(100);
    expect(prices!.every((p) => p.is_estimate && p.source === "Starter estimate, not checked")).toBe(true);
    const upd = await dana.client
      .from("grocery_prices")
      .update({ price_aud: 0.01 })
      .eq("id", prices![0].id)
      .select("id");
    expect(upd.data).toEqual([]);
    const del = await dana.client
      .from("grocery_products")
      .delete()
      .eq("id", prices![0].grocery_product_id)
      .select("id");
    expect(del.data).toEqual([]);
  });

  it("keeps your own prices private", async () => {
    const { data: coles } = await dana.client.from("supermarkets").select("id").eq("slug", "coles").single();
    const { data: food } = await dana.client.from("foods").select("id").eq("source", "afcd").limit(1).single();
    const { data: product, error } = await dana.client
      .from("grocery_products")
      .insert({
        food_id: food!.id,
        supermarket_id: coles!.id,
        product_name: "Dana's chicken",
        pack_size: 1000,
        pack_unit: "g",
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    const price = await dana.client
      .from("grocery_prices")
      .insert({
        grocery_product_id: product!.id,
        price_aud: 12,
        source: "Receipt",
        is_estimate: false,
        recorded_on: "2026-12-25",
      });
    expect(price.error).toBeNull();
    expect((await eli.client.from("grocery_products").select("id").eq("id", product!.id)).data).toEqual([]);
    const planted = await eli.client
      .from("grocery_prices")
      .insert({ grocery_product_id: product!.id, price_aud: 1, source: "Other", recorded_on: "2026-12-25" });
    expect(planted.error).not.toBeNull();
  });

  it("saves preferred supermarkets for you only", async () => {
    const { data: stores } = await dana.client.from("supermarkets").select("id").in("slug", ["aldi", "coles"]);
    const save = await dana.client
      .from("meal_plan_preferences")
      .upsert({ user_id: dana.id, preferred_supermarket_ids: stores!.map((s) => s.id) }, { onConflict: "user_id" });
    expect(save.error).toBeNull();
    expect((await eli.client.from("meal_plan_preferences").select("user_id").eq("user_id", dana.id)).data).toEqual([]);
  });
});
