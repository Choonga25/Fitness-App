"use server";

import { z } from "zod";
import { amountFor, nutrientsForAmount, rescaleEntry, NUTRIENTS } from "@/lib/domain/nutrition";
import {
  DIARY_COLUMNS,
  categoryNameSchema,
  copyMealSchema,
  logFoodSchema,
  logSavedMealSchema,
  saveMealSchema,
  toDiaryEntry,
  updateEntrySchema,
} from "@/lib/nutrition/diary";
import { FOOD_COLUMNS, toFoodRow, type FoodRow } from "@/lib/food/types";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type DiaryResult = { ok: true; count?: number } | { ok: false; error: string };

async function session() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}
const expired = { ok: false as const, error: "Your session has expired. Sign in again." };
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Check the values entered.";

/** The diary row for a food and amount: a snapshot, so later edits to the food never change it (§7). */
function snapshot(food: FoodRow, quantity: number, unit: "g" | "ml" | "serving") {
  const amount = amountFor(quantity, unit, food);
  if (amount === null) return null;
  return {
    food_id: food.id,
    quantity,
    unit,
    amount_g: amount,
    raw_or_cooked: food.raw_or_cooked,
    food_name: food.name,
    brand: food.brand,
    data_quality: food.data_quality,
    source: food.source,
    ...nutrientsForAmount(food, amount),
  };
}

/** Logs a food to a meal. */
export async function logFood(raw: unknown): Promise<DiaryResult> {
  const parsed = logFoodSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data: food } = await supabase.from("foods").select(FOOD_COLUMNS).eq("id", parsed.data.foodId).maybeSingle();
  if (!food) return { ok: false, error: "That food is no longer available." };
  const row = snapshot(toFoodRow(food as Record<string, unknown>), parsed.data.quantity, parsed.data.unit);
  if (!row) return { ok: false, error: "This food has no serving size. Enter the amount in grams or millilitres." };
  const { error } = await supabase.from("food_diary_entries").insert({
    ...row,
    user_id: userId,
    entry_date: parsed.data.entryDate,
    meal_category_id: parsed.data.mealCategoryId,
  });
  if (error) return { ok: false, error: "Couldn't add the food. Try again." };
  return { ok: true };
}

/** Changes an entry's amount, meal or date. Nutrients are rescaled from the entry itself. */
export async function updateEntry(raw: unknown): Promise<DiaryResult> {
  const parsed = updateEntrySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data } = await supabase
    .from("food_diary_entries")
    .select(DIARY_COLUMNS)
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!data) return { ok: false, error: "That entry no longer exists." };
  const entry = toDiaryEntry(data as Record<string, unknown>);
  // A serving is whatever the entry was logged as: keep its size from the snapshot.
  const servingSize = entry.unit === "serving" && entry.amount_g ? entry.amount_g / entry.quantity : null;
  const newAmount = amountFor(parsed.data.quantity, parsed.data.unit, { serving_size: servingSize });
  if (newAmount === null || !entry.amount_g) {
    return { ok: false, error: "This entry can't be measured in servings. Use grams or millilitres." };
  }
  const { error } = await supabase
    .from("food_diary_entries")
    .update({
      entry_date: parsed.data.entryDate,
      meal_category_id: parsed.data.mealCategoryId,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
      amount_g: newAmount,
      ...rescaleEntry(entry, entry.amount_g, newAmount),
    })
    .eq("id", entry.id);
  if (error) return { ok: false, error: "Couldn't save the change. Try again." };
  return { ok: true };
}

const copyable = (e: Record<string, unknown>, overrides: Record<string, unknown>) => {
  const row: Record<string, unknown> = {};
  for (const k of [
    "food_id",
    "saved_meal_id",
    "quantity",
    "unit",
    "amount_g",
    "raw_or_cooked",
    "food_name",
    "brand",
    "data_quality",
    "source",
    ...NUTRIENTS,
  ]) {
    row[k] = e[k];
  }
  return { ...row, ...overrides };
};

/** Logs another copy of an entry. */
export async function duplicateEntry(entryId: string): Promise<DiaryResult> {
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data } = await supabase
    .from("food_diary_entries")
    .select(DIARY_COLUMNS)
    .eq("id", z.uuid().parse(entryId))
    .maybeSingle();
  if (!data) return { ok: false, error: "That entry no longer exists." };
  const { error } = await supabase.from("food_diary_entries").insert(
    copyable(data, {
      user_id: userId,
      entry_date: data.entry_date,
      meal_category_id: data.meal_category_id,
    }),
  );
  if (error) return { ok: false, error: "Couldn't duplicate the entry. Try again." };
  return { ok: true };
}

export async function deleteEntry(entryId: string): Promise<DiaryResult> {
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { error } = await supabase
    .from("food_diary_entries")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", z.uuid().parse(entryId));
  if (error) return { ok: false, error: "Couldn't remove the entry. Try again." };
  return { ok: true };
}

/** Copies a meal from another day, keeping the values as they were logged. */
export async function copyMeal(raw: unknown): Promise<DiaryResult> {
  const parsed = copyMealSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data } = await supabase
    .from("food_diary_entries")
    .select(DIARY_COLUMNS)
    .eq("entry_date", parsed.data.fromDate)
    .eq("meal_category_id", parsed.data.fromCategoryId)
    .is("deleted_at", null)
    .order("logged_at");
  if (!data?.length) return { ok: false, error: "There's nothing logged in that meal on that day." };
  const { error } = await supabase
    .from("food_diary_entries")
    .insert(
      data.map((e) =>
        copyable(e, { user_id: userId, entry_date: parsed.data.toDate, meal_category_id: parsed.data.toCategoryId }),
      ),
    );
  if (error) return { ok: false, error: "Couldn't copy the meal. Try again." };
  return { ok: true, count: data.length };
}

/** Saves the foods in a meal as a reusable saved meal. */
export async function saveMeal(raw: unknown): Promise<DiaryResult> {
  const parsed = saveMealSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data: entries } = await supabase
    .from("food_diary_entries")
    .select("food_id, quantity, unit, logged_at")
    .in("id", parsed.data.entryIds)
    .is("deleted_at", null)
    .order("logged_at");
  const items = (entries ?? []).filter((e) => e.food_id && e.unit !== "portion");
  if (items.length === 0) return { ok: false, error: "None of these foods can be saved as a meal." };
  const { data: meal, error } = await supabase
    .from("saved_meals")
    .insert({ user_id: userId, name: parsed.data.name })
    .select("id")
    .single();
  if (error || !meal) return { ok: false, error: "Couldn't save the meal. Try again." };
  const { error: itemsError } = await supabase.from("saved_meal_items").insert(
    items.map((e, i) => ({
      user_id: userId,
      saved_meal_id: meal.id,
      food_id: e.food_id,
      quantity: e.quantity,
      unit: e.unit,
      sort_order: i,
    })),
  );
  if (itemsError) {
    await supabase.from("saved_meals").delete().eq("id", meal.id);
    return { ok: false, error: "Couldn't save the meal. Try again." };
  }
  return { ok: true, count: items.length };
}

/** Logs every food in a saved meal, using the foods' current values. */
export async function logSavedMeal(raw: unknown): Promise<DiaryResult> {
  const parsed = logSavedMealSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data: items } = await supabase
    .from("saved_meal_items")
    .select(`quantity, unit, foods(${FOOD_COLUMNS})`)
    .eq("saved_meal_id", parsed.data.savedMealId)
    .order("sort_order");
  const rows = (items ?? [])
    .map((i) => {
      const food = (i as unknown as { foods: Record<string, unknown> | null }).foods;
      return food ? snapshot(toFoodRow(food), Number(i.quantity), i.unit as "g" | "ml" | "serving") : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  if (rows.length === 0) return { ok: false, error: "That saved meal has no foods that can be logged." };
  const { error } = await supabase.from("food_diary_entries").insert(
    rows.map((r) => ({
      ...r,
      user_id: userId,
      entry_date: parsed.data.entryDate,
      meal_category_id: parsed.data.mealCategoryId,
      saved_meal_id: parsed.data.savedMealId,
    })),
  );
  if (error) return { ok: false, error: "Couldn't log the meal. Try again." };
  return { ok: true, count: rows.length };
}

export async function deleteSavedMeal(savedMealId: string): Promise<DiaryResult> {
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { error } = await supabase
    .from("saved_meals")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", z.uuid().parse(savedMealId));
  if (error) return { ok: false, error: "Couldn't remove the saved meal. Try again." };
  return { ok: true };
}

/** Adds a custom meal category such as "Pre-workout". */
export async function addMealCategory(rawName: string): Promise<DiaryResult> {
  const name = categoryNameSchema.safeParse(rawName);
  if (!name.success) return { ok: false, error: firstIssue(name.error) };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data: last } = await supabase
    .from("meal_categories")
    .select("sort_order")
    .is("deleted_at", null)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("meal_categories")
    .insert({ user_id: userId, name: name.data, sort_order: (last?.sort_order ?? 0) + 1 });
  if (error?.code === "23505") return { ok: false, error: "You already have a meal with that name." };
  if (error) return { ok: false, error: "Couldn't add the meal. Try again." };
  return { ok: true };
}

export async function renameMealCategory(categoryId: string, rawName: string): Promise<DiaryResult> {
  const name = categoryNameSchema.safeParse(rawName);
  if (!name.success) return { ok: false, error: firstIssue(name.error) };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { error } = await supabase
    .from("meal_categories")
    .update({ name: name.data })
    .eq("id", z.uuid().parse(categoryId));
  if (error?.code === "23505") return { ok: false, error: "You already have a meal with that name." };
  if (error) return { ok: false, error: "Couldn't rename the meal. Try again." };
  return { ok: true };
}

/** Moves a category up or down in the diary. */
export async function moveMealCategory(categoryId: string, direction: "up" | "down"): Promise<DiaryResult> {
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data } = await supabase
    .from("meal_categories")
    .select("id, sort_order")
    .is("deleted_at", null)
    .order("sort_order")
    .order("created_at");
  const list = data ?? [];
  const i = list.findIndex((c) => c.id === categoryId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  const results = await Promise.all(
    list.map((c, index) => supabase.from("meal_categories").update({ sort_order: index }).eq("id", c.id)),
  );
  if (results.some((r) => r.error)) return { ok: false, error: "Couldn't reorder the meals. Try again." };
  return { ok: true };
}

/** Removes a category that has nothing logged in it. */
export async function deleteMealCategory(categoryId: string): Promise<DiaryResult> {
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const id = z.uuid().parse(categoryId);
  const { count } = await supabase
    .from("food_diary_entries")
    .select("id", { count: "exact", head: true })
    .eq("meal_category_id", id)
    .is("deleted_at", null);
  if (count)
    return { ok: false, error: "This meal has food logged on some days, so it can't be removed. Rename it instead." };
  const { error } = await supabase
    .from("meal_categories")
    .update({ deleted_at: new Date().toISOString(), name: `deleted-${id}`.slice(0, 40) })
    .eq("id", id);
  if (error) return { ok: false, error: "Couldn't remove the meal. Try again." };
  return { ok: true };
}
