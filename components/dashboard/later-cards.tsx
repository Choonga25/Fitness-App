"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useDiaryData } from "@/components/medication/use-diary";
import { Sensitive } from "@/components/common/sensitive";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, formatDate } from "@/lib/domain/dates";
import { dueEntries, localParts } from "@/lib/domain/medication";
import { formatEnergy } from "@/lib/domain/units";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="mt-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
    >
      {children} <ChevronRight className="size-4" aria-hidden />
    </Link>
  );
}

/** Next entries from the private diary (§6, §21). Amounts aren't shown here. */
export function MedicationCard() {
  const { preferences: p } = usePreferences();
  const { data } = useDiaryData(p.timezone);
  if (!data) return <Skeleton className="h-20 w-full" />;
  const now = new Date().toISOString();
  const due = dueEntries(data.schedules, data.entries, data.today, addDays(data.today, 7), p.timezone).filter(
    (d) => d.scheduledAt >= now,
  );
  const next = due.slice(0, 3);
  return (
    <div data-testid="medication-card">
      {next.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing due in the next 7 days.</p>
      ) : (
        <Sensitive label="Upcoming diary entries">
          <ul className="space-y-1.5 text-sm">
            {next.map((d) => {
              const { date, time } = localParts(d.scheduledAt, p.timezone);
              return (
                <li key={d.key} className="flex justify-between gap-2">
                  <span>{d.medicationName}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {date === data.today ? "Today" : formatDate(date, p.date_format)} {time}
                  </span>
                </li>
              );
            })}
          </ul>
        </Sensitive>
      )}
      <More href="/diary">Open the diary</More>
    </div>
  );
}

interface TodayMeal {
  id: string;
  slot_label: string | null;
  recipe_title: string;
  energy_kcal: number | null;
  scheduled_time: string | null;
}

/** Today's meals from the saved meal plan that covers today (§6, §9). */
export function PlannedMealsCard({ today }: { today: string }) {
  const { preferences: p } = usePreferences();
  const [meals, setMeals] = useState<{ list: TodayMeal[]; logged: Set<string> } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    (async () => {
      const { data: plans } = await supabase
        .from("meal_plans")
        .select("id")
        .is("deleted_at", null)
        .lte("start_date", today)
        .gte("end_date", today)
        .order("updated_at", { ascending: false })
        .limit(1);
      const planId = plans?.[0]?.id as string | undefined;
      if (!planId) return !cancelled && setMeals({ list: [], logged: new Set() });
      const { data: rows } = await supabase
        .from("meal_plan_entries")
        .select("id, slot_label, recipe_title, energy_kcal, scheduled_time, slot")
        .eq("meal_plan_id", planId)
        .eq("plan_date", today)
        .is("deleted_at", null)
        .order("slot");
      const list = (rows ?? []) as TodayMeal[];
      const { data: diary } = list.length
        ? await supabase
            .from("food_diary_entries")
            .select("meal_plan_entry_id")
            .in(
              "meal_plan_entry_id",
              list.map((m) => m.id),
            )
            .is("deleted_at", null)
        : { data: [] };
      if (cancelled) return;
      setMeals({ list, logged: new Set((diary ?? []).map((d) => d.meal_plan_entry_id as string)) });
    })();
    return () => {
      cancelled = true;
    };
  }, [today]);
  if (!meals) return <Skeleton className="h-20 w-full" />;
  return (
    <div data-testid="planned-meals-card">
      {meals.list.length === 0 ? (
        <p className="text-sm text-muted-foreground">No meals planned for today.</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {meals.list.map((m) => (
            <li key={m.id} className="flex justify-between gap-2">
              <span className={meals.logged.has(m.id) ? "text-muted-foreground line-through" : ""}>
                {m.recipe_title}
                {meals.logged.has(m.id) && <span className="sr-only"> (logged)</span>}
              </span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {m.scheduled_time ? `${m.scheduled_time.slice(0, 5)} · ` : ""}
                {m.energy_kcal === null ? "" : formatEnergy(Number(m.energy_kcal), p.energy_unit)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <More href="/meal-planner">{meals.list.length ? "Open the plan" : "Plan your meals"}</More>
    </div>
  );
}
