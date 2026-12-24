"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { GOAL_COLUMNS, type GoalRow } from "@/components/goals/use-goals-data";
import type { Measurement, MeasurementType, Side } from "@/lib/domain/body";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface BodyData {
  measurements: Measurement[];
  goals: GoalRow[];
  profile: { sex: "male" | "female" | null; heightCm: number | null };
}

/** Every body reading, the active body goals and what the tape estimate needs (§19). */
export function useBodyData() {
  const [data, setData] = useState<BodyData | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from("body_measurements")
        .select("id, measured_on, measurement_type, side, value, is_estimate, method, notes, created_at")
        .is("deleted_at", null)
        .order("measured_on", { ascending: true })
        .limit(5000),
      supabase
        .from("goals")
        .select(GOAL_COLUMNS)
        .is("deleted_at", null)
        .in("goal_type", ["body_weight", "body_fat"])
        .eq("status", "active"),
      supabase.from("profiles").select("sex_for_calculation, height_cm").maybeSingle(),
    ]).then(([m, g, p]) => {
      if (cancelled) return;
      if (m.error) toast.error("Couldn't load your body measurements. Check your connection and refresh.");
      setData({
        measurements: ((m.data ?? []) as Record<string, unknown>[]).map((r) => ({
          id: r.id as string,
          measured_on: r.measured_on as string,
          measurement_type: r.measurement_type as MeasurementType,
          side: r.side as Side,
          value: Number(r.value),
          is_estimate: Boolean(r.is_estimate),
          method: (r.method as string | null) ?? null,
          notes: (r.notes as string | null) ?? null,
          created_at: r.created_at as string,
        })),
        goals: (g.data ?? []) as GoalRow[],
        profile: {
          sex: (p.data?.sex_for_calculation as "male" | "female" | null) ?? null,
          heightCm: p.data?.height_cm != null ? Number(p.data.height_cm) : null,
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  return { data, reload };
}
