"use server";

import { z } from "zod";
import { isCheckedSource, priceSources, unitPrice } from "@/lib/domain/costs";
import { isIsoDate } from "@/lib/domain/dates";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type PriceResult = { ok: true } | { ok: false; error: string };

const expired = { ok: false as const, error: "Your session has expired. Sign in again." };

async function session() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

const priceSchema = z.object({
  foodId: z.uuid(),
  supermarketId: z.uuid(),
  productName: z.string().trim().min(1, "Enter the product name.").max(120),
  packSize: z.number().positive("Enter the pack size.").max(100000),
  packUnit: z.enum(["g", "ml", "each"]),
  priceAud: z.number().positive("Enter the price.").max(10000),
  source: z.enum(priceSources),
  recordedOn: z.string().refine(isIsoDate, "Choose a date."),
});
export type PriceInput = z.input<typeof priceSchema>;

/**
 * Records a price you saw. Reuses your product for that food and supermarket
 * when the pack is the same, so its price history builds up (§11).
 */
export async function savePrice(input: PriceInput): Promise<PriceResult> {
  const parsed = priceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the price details." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;

  const [{ data: food }, { data: store }] = await Promise.all([
    supabase.from("foods").select("id, shopping_category").eq("id", v.foodId).maybeSingle(),
    supabase.from("supermarkets").select("id, slug").eq("id", v.supermarketId).maybeSingle(),
  ]);
  if (!food) return { ok: false, error: "That ingredient wasn't found." };
  if (!store || store.slug === "typical") return { ok: false, error: "Choose a supermarket." };

  const { data: existing } = await supabase
    .from("grocery_products")
    .select("id")
    .eq("user_id", userId)
    .eq("food_id", v.foodId)
    .eq("supermarket_id", v.supermarketId)
    .eq("pack_size", v.packSize)
    .eq("pack_unit", v.packUnit)
    .limit(1)
    .maybeSingle();

  let productId = existing?.id as string | undefined;
  if (productId) {
    const { error } = await supabase
      .from("grocery_products")
      .update({ product_name: v.productName })
      .eq("id", productId);
    if (error) return { ok: false, error: "Couldn't save the price. Try again." };
  } else {
    const { data, error } = await supabase
      .from("grocery_products")
      .insert({
        food_id: v.foodId,
        supermarket_id: v.supermarketId,
        product_name: v.productName,
        pack_size: v.packSize,
        pack_unit: v.packUnit,
        shopping_category: (food.shopping_category as string | null) ?? "other",
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: "Couldn't save the price. Try again." };
    productId = data.id as string;
  }

  const up = unitPrice(v.priceAud, v.packSize, v.packUnit);
  const { error } = await supabase.from("grocery_prices").insert({
    grocery_product_id: productId,
    price_aud: v.priceAud,
    unit_price_aud: up.aud,
    unit_price_basis: up.basis,
    source: v.source,
    is_estimate: !isCheckedSource(v.source),
    recorded_on: v.recordedOn,
  });
  if (error) return { ok: false, error: "Couldn't save the price. Try again." };
  return { ok: true };
}

/** Removes one of your recorded prices, and the product once it has none left. */
export async function deletePrice(priceId: string): Promise<PriceResult> {
  if (!z.uuid().safeParse(priceId).success) return { ok: false, error: "That price wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("grocery_prices")
    .delete()
    .eq("id", priceId)
    .eq("user_id", userId)
    .select("grocery_product_id");
  if (error || !data?.length) return { ok: false, error: "Couldn't remove that price." };
  const productId = data[0].grocery_product_id as string;
  const { count } = await supabase
    .from("grocery_prices")
    .select("id", { count: "exact", head: true })
    .eq("grocery_product_id", productId);
  if (!count) await supabase.from("grocery_products").delete().eq("id", productId).eq("user_id", userId);
  return { ok: true };
}

/** Saves your preferred supermarkets, in order (§11). */
export async function savePreferredSupermarkets(ids: string[]): Promise<PriceResult> {
  const parsed = z.array(z.uuid()).max(10).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Choose supermarkets from the list." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const unique = [...new Set(parsed.data)];
  if (unique.length) {
    const { data } = await supabase.from("supermarkets").select("id").in("id", unique).neq("slug", "typical");
    if ((data ?? []).length !== unique.length) return { ok: false, error: "Choose supermarkets from the list." };
  }
  const { error } = await supabase
    .from("meal_plan_preferences")
    .upsert({ user_id: userId, preferred_supermarket_ids: unique }, { onConflict: "user_id" });
  if (error) return { ok: false, error: "Couldn't save your supermarkets. Try again." };
  return { ok: true };
}
