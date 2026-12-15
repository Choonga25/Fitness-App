"use client";

import { useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePreferences } from "@/components/providers/preferences-provider";
import { addDays, startOfWeek, todayIn } from "@/lib/domain/dates";
import { CalorieCalculator } from "./calorie-calculator";
import { GoalsSection } from "./goals-section";
import { TargetHistory } from "./target-history";
import { useGoalsData } from "./use-goals-data";

export function GoalsView() {
  const { preferences: p, loaded } = usePreferences();
  // The date is read only in the browser, once preferences have loaded.
  const period = useMemo(() => {
    if (!loaded) return null;
    const today = todayIn(p.timezone);
    const weekStart = startOfWeek(today, p.week_starts_on);
    return { today, weekStart, weekEnd: addDays(weekStart, 6) };
  }, [loaded, p.timezone, p.week_starts_on]);
  const { data, reload } = useGoalsData(period);
  const [tab, setTab] = useState("goals");

  if (!data || !loaded) {
    return (
      <div className="grid gap-5 xl:grid-cols-2" aria-busy="true" aria-label="Loading goals">
        <Skeleton className="h-[34rem] rounded-2xl" />
        <Skeleton className="h-[34rem] rounded-2xl" />
      </div>
    );
  }

  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-5">
      <TabsList className="h-11 w-full sm:w-auto">
        <TabsTrigger value="goals" className="px-4">
          Goals
        </TabsTrigger>
        <TabsTrigger value="calculator" className="px-4">
          Calculator and targets
        </TabsTrigger>
      </TabsList>
      <TabsContent value="goals">
        <GoalsSection data={data} onChanged={reload} onOpenCalculator={() => setTab("calculator")} />
      </TabsContent>
      <TabsContent value="calculator" className="space-y-5">
        <CalorieCalculator data={data} onSaved={reload} />
        <TargetHistory targets={data.targets} onChanged={reload} />
      </TabsContent>
    </Tabs>
  );
}
