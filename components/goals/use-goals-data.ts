"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { NUTRITION_TARGET_COLUMNS, type NutritionTargetRow } from "@/lib/nutrition/targets";

export interface GoalsData {
  profile: { date_of_birth: string | null; sex_for_calculation: "male" | "female" | null; height_cm: number | null };
  latestWeightKg: number | null;
  latestBodyFatPercent: number | null;
  targets: NutritionTargetRow[];
}

async function latestMeasurement(type: "body_weight" | "body_fat_percent"): Promise<number | null> {
  const { data } = await getSupabaseBrowserClient()
    .from("body_measurements")
    .select("value")
    .eq("measurement_type", type)
    .is("deleted_at", null)
    .order("measured_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? Number(data.value) : null;
}

/** Loads what the calculator and target history need. */
export function useGoalsData() {
  const [data, setData] = useState<GoalsData | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase.from("profiles").select("date_of_birth, sex_for_calculation, height_cm").maybeSingle(),
      latestMeasurement("body_weight"),
      latestMeasurement("body_fat_percent"),
      supabase
        .from("nutrition_targets")
        .select(NUTRITION_TARGET_COLUMNS)
        .is("deleted_at", null)
        .order("effective_from", { ascending: false }),
    ]).then(([profile, weight, bodyFat, targets]) => {
      if (cancelled) return;
      if (profile.error || targets.error) toast.error("Couldn't load your goals. Check your connection and refresh.");
      setData({
        profile: {
          date_of_birth: profile.data?.date_of_birth ?? null,
          sex_for_calculation: profile.data?.sex_for_calculation ?? null,
          height_cm: profile.data?.height_cm != null ? Number(profile.data.height_cm) : null,
        },
        latestWeightKg: weight,
        latestBodyFatPercent: bodyFat,
        targets: ((targets.data ?? []) as NutritionTargetRow[]).map((t) => ({
          ...t,
          protein_g: Number(t.protein_g),
          carbs_g: Number(t.carbs_g),
          fat_g: Number(t.fat_g),
        })),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  return { data, reload };
}
