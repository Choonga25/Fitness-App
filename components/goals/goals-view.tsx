"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { usePreferences } from "@/components/providers/preferences-provider";
import { CalorieCalculator } from "./calorie-calculator";
import { TargetHistory } from "./target-history";
import { useGoalsData } from "./use-goals-data";

export function GoalsView() {
  const { data, reload } = useGoalsData();
  const { loaded } = usePreferences();

  if (!data || !loaded) {
    return (
      <div className="grid gap-5 xl:grid-cols-2" aria-busy="true" aria-label="Loading goals">
        <Skeleton className="h-[34rem] rounded-2xl" />
        <Skeleton className="h-[34rem] rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <CalorieCalculator data={data} onSaved={reload} />
      <TargetHistory targets={data.targets} onChanged={reload} />
    </div>
  );
}
