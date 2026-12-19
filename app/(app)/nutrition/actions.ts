"use server";

import { z } from "zod";
import { normaliseBarcode } from "@/lib/food/barcode";
import { lookupBarcode, type BarcodeLookup } from "@/lib/food/barcode-lookup";
import { customFoodSchema, toStoredFood } from "@/lib/food/custom";
import { createRateLimiter } from "@/lib/food/rate-limit";
import { searchFoods, type FoodSearchResult } from "@/lib/food/search";
import { normaliseQuery } from "@/lib/food/search-helpers";
import { getSupabaseServerClient } from "@/lib/supabase/server";

// Our own limit per person, on top of the limits for each food API (§27).
const searchLimiter = createRateLimiter(20, 60_000);

async function currentUser() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

export type SearchFoodsResult = ({ ok: true } & FoodSearchResult) | { ok: false; error: string };

/** Searches your foods and the food databases. Runs on submit, never as you type (§7, §30). */
export async function searchFoodDatabase(rawQuery: string): Promise<SearchFoodsResult> {
  const query = normaliseQuery(String(rawQuery ?? ""));
  if (!query) return { ok: false, error: "Type at least 2 characters to search." };
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Your session has expired. Sign in again." };
  if (!searchLimiter.tryTake(userId))
    return { ok: false, error: "That's a lot of searches. Wait a minute and try again." };
  try {
    return { ok: true, ...(await searchFoods(supabase, userId, query)) };
  } catch {
    return { ok: false, error: "Search failed. Check your connection and try again." };
  }
}

export type FoodActionResult = { ok: true; id: string } | { ok: false; error: string };

/** Creates or edits one of your own foods. Diary entries keep their own copy of the values, so history doesn't change. */
export async function saveCustomFood(raw: unknown, id?: string): Promise<FoodActionResult> {
  const parsed = customFoodSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the values entered." };
  const converted = toStoredFood(parsed.data);
  if (!converted.ok) return converted;
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Your session has expired. Sign in again." };

  const write = id
    ? supabase
        .from("foods")
        .update(converted.food)
        .eq("id", z.uuid().parse(id))
        .eq("user_id", userId)
        .select("id")
        .single()
    : supabase
        .from("foods")
        .insert({ ...converted.food, user_id: userId })
        .select("id")
        .single();
  const { data, error } = await write;
  if (error || !data) return { ok: false, error: "Couldn't save the food. Try again." };
  return { ok: true, id: data.id };
}

/** Hides one of your foods from search. Past diary entries keep their values. */
export async function archiveCustomFood(id: string): Promise<FoodActionResult> {
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Your session has expired. Sign in again." };
  const { data, error } = await supabase
    .from("foods")
    .update({ is_archived: true })
    .eq("id", z.uuid().parse(id))
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't remove the food. Try again." };
  return { ok: true, id: data.id };
}

/** Adds or removes a favourite. */
export async function setFavourite(foodId: string, favourite: boolean): Promise<FoodActionResult> {
  const id = z.uuid().parse(foodId);
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Your session has expired. Sign in again." };
  const { error } = favourite
    ? await supabase.from("food_favourites").upsert({ user_id: userId, food_id: id }, { onConflict: "user_id,food_id" })
    : await supabase.from("food_favourites").delete().eq("food_id", id).eq("user_id", userId);
  if (error) return { ok: false, error: "Couldn't update favourites. Try again." };
  return { ok: true, id };
}

const barcodeLimiter = createRateLimiter(30, 60_000);

export type BarcodeResult = BarcodeLookup | { status: "invalid"; message: string };

/** Looks up a scanned or typed barcode (§7). */
export async function findByBarcode(raw: string): Promise<BarcodeResult> {
  const code = normaliseBarcode(String(raw ?? ""));
  if (!code) return { status: "invalid", message: "That isn't a valid barcode. Check the numbers under the bars." };
  const { supabase, userId } = await currentUser();
  if (!userId) return { status: "unavailable", message: "Your session has expired. Sign in again." };
  if (!barcodeLimiter.tryTake(userId)) {
    return { status: "unavailable", message: "That's a lot of lookups. Wait a minute and try again." };
  }
  return lookupBarcode(supabase, userId, code);
}
