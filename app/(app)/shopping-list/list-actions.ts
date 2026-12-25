"use server";

import { z } from "zod";
import { isIsoDate } from "@/lib/domain/dates";
import { shoppingCategories } from "@/lib/domain/shopping";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type ListResult = { ok: true; id?: string } | { ok: false; error: string };

const expired = { ok: false as const, error: "Your session has expired. Sign in again." };

async function session() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

const money = z.number().min(0).max(100000).nullable();

/** Packs and estimated costs for an item, worked out in the browser from the price table. */
const costSchema = z.object({
  groceryProductId: z.uuid().nullable(),
  packsNeeded: z.number().int().min(0).max(1000).nullable(),
  consumedCostAud: money,
  purchaseCostAud: money,
});

const itemSchema = costSchema.extend({
  foodId: z.uuid().nullable(),
  name: z.string().trim().min(1).max(200),
  category: z.enum(shoppingCategories),
  quantity: z.number().min(0).max(1000000).nullable(),
  unit: z.string().trim().max(20).nullable(),
  alreadyOwned: z.boolean(),
});

const listSchema = z
  .object({
    name: z.string().trim().min(1, "Name the list.").max(120),
    mealPlanId: z.uuid().nullable(),
    supermarketId: z.uuid().nullable(),
    dateFrom: z.string().refine(isIsoDate).nullable(),
    dateTo: z.string().refine(isIsoDate).nullable(),
    items: z.array(itemSchema).max(400),
  })
  .refine((v) => !v.dateFrom || !v.dateTo || v.dateTo >= v.dateFrom, "The end date is before the start date.");
export type ListInput = z.input<typeof listSchema>;
export type ListItemInput = z.input<typeof itemSchema>;

const row = (v: z.infer<typeof itemSchema>, i: number) => ({
  food_id: v.foodId,
  grocery_product_id: v.groceryProductId,
  name: v.name,
  category: v.category,
  quantity: v.quantity,
  unit: v.unit || null,
  packs_needed: v.packsNeeded,
  consumed_cost_aud: v.consumedCostAud,
  purchase_cost_aud: v.purchaseCostAud,
  already_owned: v.alreadyOwned,
  sort_order: i,
});

/** Saves a new shopping list, usually made from a meal plan (§11). */
export async function createShoppingList(input: ListInput): Promise<ListResult> {
  const parsed = listSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the list and try again." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data: list, error } = await supabase
    .from("shopping_lists")
    .insert({
      name: v.name,
      meal_plan_id: v.mealPlanId,
      supermarket_id: v.supermarketId,
      date_from: v.dateFrom,
      date_to: v.dateTo,
    })
    .select("id")
    .single();
  if (error || !list) return { ok: false, error: "Couldn't save the list. Try again." };
  if (v.items.length) {
    const { error: e2 } = await supabase
      .from("shopping_list_items")
      .insert(v.items.map((item, i) => ({ ...row(item, i), shopping_list_id: list.id })));
    if (e2) {
      await supabase.from("shopping_lists").delete().eq("id", list.id);
      return { ok: false, error: "Couldn't save the list. Try again." };
    }
  }
  return { ok: true, id: list.id as string };
}

const listChangeSchema = z.object({
  name: z.string().trim().min(1, "Name the list.").max(120).optional(),
  supermarketId: z.uuid().nullable().optional(),
  status: z.enum(["active", "completed"]).optional(),
  /** New prices for each item when the supermarket changes. */
  costs: z
    .array(costSchema.extend({ id: z.uuid() }))
    .max(400)
    .optional(),
});
export type ListChange = z.input<typeof listChangeSchema>;

/** Renames a list, changes its supermarket (and the item prices that follow) or marks it done. */
export async function updateShoppingList(listId: string, change: ListChange): Promise<ListResult> {
  const parsed = listChangeSchema.safeParse(change);
  if (!z.uuid().safeParse(listId).success || !parsed.success)
    return { ok: false, error: parsed.error?.issues[0]?.message ?? "Check the list and try again." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const fields: Record<string, unknown> = {};
  if (v.name !== undefined) fields.name = v.name;
  if (v.supermarketId !== undefined) fields.supermarket_id = v.supermarketId;
  if (v.status !== undefined) fields.status = v.status;
  if (Object.keys(fields).length) {
    const { data, error } = await supabase.from("shopping_lists").update(fields).eq("id", listId).select("id");
    if (error || !data?.length) return { ok: false, error: "Couldn't update the list. Try again." };
  }
  if (v.costs?.length) {
    const results = await Promise.all(
      v.costs.map((c) =>
        supabase
          .from("shopping_list_items")
          .update({
            grocery_product_id: c.groceryProductId,
            packs_needed: c.packsNeeded,
            consumed_cost_aud: c.consumedCostAud,
            purchase_cost_aud: c.purchaseCostAud,
          })
          .eq("id", c.id)
          .eq("shopping_list_id", listId),
      ),
    );
    if (results.some((r) => r.error)) return { ok: false, error: "Couldn't update the prices. Try again." };
  }
  return { ok: true };
}

/** Deletes a list (kept in the database as deleted, like other history). */
export async function deleteShoppingList(listId: string): Promise<ListResult> {
  if (!z.uuid().safeParse(listId).success) return { ok: false, error: "That list wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("shopping_lists")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", listId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't delete the list." };
  return { ok: true };
}

const itemChangeSchema = costSchema.partial().extend({
  purchased: z.boolean().optional(),
  alreadyOwned: z.boolean().optional(),
  quantity: z.number().min(0).max(1000000).nullable().optional(),
});
export type ItemChange = z.input<typeof itemChangeSchema>;

/** Ticks an item off, marks it as already owned, or changes its quantity (with the costs that follow). */
export async function updateShoppingItem(itemId: string, change: ItemChange): Promise<ListResult> {
  const parsed = itemChangeSchema.safeParse(change);
  if (!z.uuid().safeParse(itemId).success || !parsed.success)
    return { ok: false, error: "Check the item and try again." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const map: [keyof typeof v, string][] = [
    ["purchased", "is_purchased"],
    ["alreadyOwned", "already_owned"],
    ["quantity", "quantity"],
    ["groceryProductId", "grocery_product_id"],
    ["packsNeeded", "packs_needed"],
    ["consumedCostAud", "consumed_cost_aud"],
    ["purchaseCostAud", "purchase_cost_aud"],
  ];
  const fields: Record<string, unknown> = {};
  for (const [k, col] of map) if (v[k] !== undefined) fields[col] = v[k];
  if (!Object.keys(fields).length) return { ok: true };
  const { data, error } = await supabase.from("shopping_list_items").update(fields).eq("id", itemId).select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't update the item. Try again." };
  return { ok: true };
}

/** Adds your own item to a list (§11 "add custom items"). */
export async function addShoppingItem(listId: string, input: ListItemInput): Promise<ListResult> {
  const parsed = itemSchema.safeParse(input);
  if (!z.uuid().safeParse(listId).success || !parsed.success)
    return { ok: false, error: parsed.error?.issues[0]?.message ?? "Enter the item name." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("shopping_list_items")
    .insert({ ...row(parsed.data, 999), shopping_list_id: listId, is_custom: true })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Couldn't add the item. Try again." };
  return { ok: true, id: data.id as string };
}

/** Removes an item from a list. */
export async function deleteShoppingItem(itemId: string): Promise<ListResult> {
  if (!z.uuid().safeParse(itemId).success) return { ok: false, error: "That item wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("shopping_list_items")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", itemId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't remove the item." };
  return { ok: true };
}
