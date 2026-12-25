"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { addDays } from "@/lib/domain/dates";
import { activeTargetOn } from "@/lib/domain/energy";
import { DIARY_COLUMNS, toDiaryEntry, type DiaryEntry, type MealCategory } from "@/lib/nutrition/diary";
import { FOOD_COLUMNS, toFoodRow, type FoodRow } from "@/lib/food/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface LoggedFood {
  food: FoodRow;
  logged_at: string;
  food_id: string;
  quantity: number;
  unit: DiaryEntry["unit"];
}

export interface SavedMeal {
  id: string;
  name: string;
  itemCount: number;
}

export interface DiaryData {
  categories: MealCategory[];
  entries: DiaryEntry[];
  target: { calories_kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null;
  /** Foods logged in the last 90 days, for the recent and frequent lists. */
  history: LoggedFood[];
  favourites: FoodRow[];
  ownFoods: FoodRow[];
  savedMeals: SavedMeal[];
  /** Cardio calories logged for the day (§16). */
  exercise: ExerciseCalories;
}

export interface ExerciseCalories {
  kcal: number;
  estimated: boolean;
  measured: boolean;
}

export function exerciseCaloriesFrom(rows: readonly { calories_kcal: unknown; calories_source: unknown }[]) {
  const counted = rows.filter((r) => r.calories_kcal !== null && r.calories_source !== "none");
  return {
    kcal: Math.round(counted.reduce((t, r) => t + Number(r.calories_kcal), 0)),
    estimated: counted.some((r) => r.calories_source === "estimated"),
    measured: counted.some((r) => r.calories_source === "measured"),
  };
}

/** Loads the diary for a day plus the lists used when adding food. */
export function useDiaryData(date: string | null) {
  const [data, setData] = useState<DiaryData | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from("meal_categories")
        .select("id, name, sort_order, is_default")
        .is("deleted_at", null)
        .order("sort_order")
        .order("created_at"),
      supabase
        .from("food_diary_entries")
        .select(DIARY_COLUMNS)
        .eq("entry_date", date)
        .is("deleted_at", null)
        .order("logged_at"),
      supabase
        .from("nutrition_targets")
        .select("effective_from, calories_kcal, protein_g, carbs_g, fat_g")
        .lte("effective_from", date)
        .is("deleted_at", null)
        .order("effective_from", { ascending: false })
        .limit(1),
      supabase
        .from("food_diary_entries")
        .select(`food_id, quantity, unit, logged_at, foods(${FOOD_COLUMNS})`)
        .gte("entry_date", addDays(date, -90))
        .not("food_id", "is", null)
        .is("deleted_at", null)
        .order("logged_at", { ascending: false })
        .limit(500),
      supabase.from("food_favourites").select(`foods(${FOOD_COLUMNS})`).order("created_at", { ascending: false }),
      supabase
        .from("foods")
        .select(FOOD_COLUMNS)
        .not("user_id", "is", null)
        .is("deleted_at", null)
        .eq("is_archived", false)
        .order("name"),
      supabase.from("saved_meals").select("id, name, saved_meal_items(count)").is("deleted_at", null).order("name"),
      supabase
        .from("cardio_sessions")
        .select("calories_kcal, calories_source")
        .eq("session_date", date)
        .is("deleted_at", null),
    ]).then(([categories, entries, targets, history, favourites, own, meals, cardio]) => {
      if (cancelled) return;
      if (categories.error || entries.error)
        toast.error("Couldn't load your diary. Check your connection and refresh.");
      const target = activeTargetOn(targets.data ?? [], date);
      setData({
        exercise: exerciseCaloriesFrom(cardio.data ?? []),
        categories: (categories.data ?? []) as MealCategory[],
        entries: (entries.data ?? []).map((e) => toDiaryEntry(e as Record<string, unknown>)),
        target: target
          ? {
              calories_kcal: Number(target.calories_kcal),
              protein_g: Number(target.protein_g),
              carbs_g: Number(target.carbs_g),
              fat_g: Number(target.fat_g),
            }
          : null,
        history: (history.data ?? [])
          .map((h) => {
            const food = (h as unknown as { foods: Record<string, unknown> | null }).foods;
            return food
              ? {
                  food: toFoodRow(food),
                  food_id: h.food_id as string,
                  logged_at: h.logged_at as string,
                  quantity: Number(h.quantity),
                  unit: h.unit as DiaryEntry["unit"],
                }
              : null;
          })
          .filter((h): h is LoggedFood => h !== null),
        favourites: (favourites.data ?? [])
          .map((f) => (f as unknown as { foods: Record<string, unknown> | null }).foods)
          .filter((f): f is Record<string, unknown> => !!f)
          .map(toFoodRow),
        ownFoods: (own.data ?? []).map((f) => toFoodRow(f as Record<string, unknown>)),
        savedMeals: (meals.data ?? []).map((m) => ({
          id: m.id as string,
          name: m.name as string,
          itemCount: (m.saved_meal_items as unknown as { count: number }[])?.[0]?.count ?? 0,
        })),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [date, version]);

  return { data, reload };
}
