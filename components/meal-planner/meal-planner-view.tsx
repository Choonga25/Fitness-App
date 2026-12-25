"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  Ban,
  Check,
  Copy,
  Lock,
  LockOpen,
  Minus,
  NotebookPen,
  Plus,
  RefreshCw,
  Repeat,
  ShoppingCart,
  Shuffle,
  Star,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import {
  deletePlan,
  duplicatePlan,
  logPlannedMeal,
  savePlan,
  setPlanFavourite,
  setRecipeExcluded,
} from "@/app/(app)/meal-planner/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { IngredientSearch } from "@/components/recipes/recipe-form";
import { selectClass } from "@/components/recipes/recipes-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { costPeriods, formatAud, recipeCost } from "@/lib/domain/costs";
import { addDays, daysBetween, formatDate } from "@/lib/domain/dates";
import {
  nutrientLabels,
  planModeLabels,
  repeatedSlots,
  slotTypeLabels,
  slotTypes,
  summarise,
  weekSummary,
  type LockedMeal,
  type NutrientCheck,
  type PlanMode,
  type PlannedMeal,
} from "@/lib/domain/planner";
import { applyOverrides, recipeNutrition, type IngredientOverride } from "@/lib/domain/recipes";
import { formatEnergy } from "@/lib/domain/units";
import { runPlanner } from "@/lib/planner/run";
import { PlannerSettingsForm } from "./planner-settings-form";
import { loadPlanEntries, targetsOn, usePlannerData, type PlanSummary, type PlannerData } from "./use-planner-data";

interface WMeal extends PlannedMeal {
  entryId: string;
  time: string | null;
  overrides: IngredientOverride[];
  logged: boolean;
}
interface WDay {
  date: string;
  meals: WMeal[];
}
interface Working {
  planId: string | null;
  name: string;
  start: string;
  length: number;
  mode: PlanMode;
  repeatSlots: number[];
  favourite: boolean;
  days: WDay[];
}

const LENGTHS = [1, 3, 5, 7];
const MAX_DAYS = 14;
const datesFrom = (start: string, length: number) => Array.from({ length }, (_, i) => addDays(start, i));

/** Meal planner: settings, plans from one day to a custom range, and saved plans (§9). */
export function MealPlannerView() {
  const { preferences: p } = usePreferences();
  const { data, reload } = usePlannerData(p.timezone);
  const [tab, setTab] = useState("plan");
  const [opened, setOpened] = useState<{ id: string; working: Working } | null>(null);

  const open = async (plan: PlanSummary) => {
    if (!data) return;
    setOpened({ id: plan.id, working: await toWorking(plan, data) });
    setTab("plan");
  };

  // Open the saved plan that covers today, once, when the page loads.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!data || autoOpened.current) return;
    autoOpened.current = true;
    const current = data.plans.find((x) => x.start_date <= data.today && x.end_date >= data.today);
    if (current) void toWorking(current, data).then((working) => setOpened({ id: current.id, working }));
  }, [data]);

  return (
    <Tabs value={tab} onValueChange={setTab} className="space-y-4">
      <TabsList className="h-11 w-full sm:w-auto">
        <TabsTrigger value="plan" className="px-3">
          Plan
        </TabsTrigger>
        <TabsTrigger value="saved" className="px-3">
          Saved plans
        </TabsTrigger>
        <TabsTrigger value="settings" className="px-3">
          Settings
        </TabsTrigger>
      </TabsList>
      <TabsContent value="plan">
        {data ? (
          <PlanPanel
            key={opened?.id ?? "new"}
            data={data}
            initial={opened?.working ?? null}
            onSaved={(working) => {
              setOpened({ id: working.planId!, working });
              reload();
            }}
            onNew={() => setOpened(null)}
            onChanged={reload}
          />
        ) : (
          <Skeleton className="h-96 w-full rounded-2xl" />
        )}
      </TabsContent>
      <TabsContent value="saved">
        {data ? (
          <SavedPlans
            data={data}
            onOpen={open}
            onChanged={reload}
            onDeleted={(id) => opened?.id === id && setOpened(null)}
          />
        ) : (
          <Skeleton className="h-40 w-full rounded-2xl" />
        )}
      </TabsContent>
      <TabsContent value="settings">
        {data ? (
          <PlannerSettingsForm preferences={data.preferences} onSaved={reload} />
        ) : (
          <Skeleton className="h-96 w-full rounded-2xl" />
        )}
      </TabsContent>
    </Tabs>
  );
}

async function toWorking(plan: PlanSummary, data: PlannerData): Promise<Working> {
  const { entries, logged } = await loadPlanEntries(plan.id);
  const length = daysBetween(plan.start_date, plan.end_date) + 1;
  const types = slotTypes(Math.max(data.preferences.mealsPerDay, ...entries.map((e) => e.slot)));
  return {
    planId: plan.id,
    name: plan.name,
    start: plan.start_date,
    length,
    mode: plan.mode,
    repeatSlots: plan.settings.repeatSlots ?? [1, 2],
    favourite: plan.is_favourite,
    days: datesFrom(plan.start_date, length).map((date) => ({
      date,
      meals: entries
        .filter((e) => e.plan_date === date)
        .map((e) => ({
          entryId: e.id,
          slot: e.slot,
          slotType: types[e.slot - 1] ?? "main",
          recipeId: e.recipe_id ?? "",
          title: e.recipe_title,
          servings: e.servings,
          kcal: e.energy_kcal,
          protein: e.protein_g,
          carbs: e.carbs_g,
          fat: e.fat_g,
          fibre: e.fibre_g,
          costAud: e.estimated_cost_aud,
          locked: e.is_locked,
          time: e.scheduled_time,
          overrides: e.ingredient_overrides,
          logged: logged.has(e.id),
        })),
    })),
  };
}

/** Nutrition and cost of a planned meal from its recipe, servings and any replaced ingredients. */
function mealValues(data: PlannerData, recipeId: string, servings: number, overrides: IngredientOverride[]) {
  const r = data.recipes.find((x) => x.id === recipeId);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const money = (v: number) => Math.round(v * 100) / 100;
  if (!overrides.length && r)
    return {
      kcal: r1(r.kcal * servings),
      protein: r1(r.protein * servings),
      carbs: r1(r.carbs * servings),
      fat: r1(r.fat * servings),
      fibre: r.fibre === null ? null : r1(r.fibre * servings),
      costAud: r.costPerServing === null ? null : money(r.costPerServing * servings),
    };
  const lines = applyOverrides(data.lines.get(recipeId) ?? [], overrides).map((l) => ({
    food: l.food,
    quantity: l.quantity,
    unit: l.unit,
    optional: l.is_optional,
  }));
  const recipeServings = data.recipeServings.get(recipeId) ?? 1;
  const per = recipeNutrition(lines, recipeServings).perServing;
  const cost = recipeCost(lines, recipeServings, data.priceFor);
  return {
    kcal: r1((per.energy_kcal ?? 0) * servings),
    protein: r1((per.protein_g ?? 0) * servings),
    carbs: r1((per.carbs_g ?? 0) * servings),
    fat: r1((per.fat_g ?? 0) * servings),
    fibre: per.fibre_g === null ? null : r1(per.fibre_g * servings),
    costAud: cost.missing.length ? null : money(cost.perServingAud * servings),
  };
}

const asLock = (m: WMeal): LockedMeal => ({ slot: m.slot, recipeId: m.recipeId, servings: m.servings });

function PlanPanel({
  data,
  initial,
  onSaved,
  onNew,
  onChanged,
}: {
  data: PlannerData;
  initial: Working | null;
  onSaved: (working: Working) => void;
  onNew: () => void;
  onChanged: () => void;
}) {
  const { preferences: p } = usePreferences();
  const settings = data.preferences;
  const [w, setW] = useState<Working>(
    initial ?? {
      planId: null,
      name: "",
      start: data.today,
      length: 7,
      mode: "variety",
      repeatSlots: [1, 2],
      favourite: false,
      days: [],
    },
  );
  const [custom, setCustom] = useState(!LENGTHS.includes(w.length));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seed, setSeed] = useState(1);
  const [busy, setBusy] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [swapping, setSwapping] = useState<{ date: string; meal: WMeal } | null>(null);
  const [logging, setLogging] = useState<{ date: string; meal: WMeal } | null>(null);
  const [pending, start] = useTransition();

  const targets = targetsOn(data, w.start);
  const hasPlan = w.days.some((d) => d.meals.length);
  const types = slotTypes(settings.mealsPerDay);
  const repeat = new Set(repeatedSlots(w.mode, settings.mealsPerDay, w.repeatSlots));

  if (!targets)
    return (
      <Card>
        <CardContent className="space-y-3 py-6 text-sm">
          <p>The planner builds meals to your daily calorie and macro targets. Set them first.</p>
          <Button asChild className="h-11">
            <Link href="/goals">Set targets on the Goals page</Link>
          </Button>
        </CardContent>
      </Card>
    );

  const change = (next: Partial<Working>) => {
    setW((x) => ({ ...x, ...next }));
    setDirty(true);
  };

  const merge = (fresh: { date: string; plan: { meals: PlannedMeal[] } }[], old: WDay[]): WDay[] => {
    const oldBy = new Map(old.map((d) => [d.date, d]));
    const freshBy = new Map(fresh.map((d) => [d.date, d.plan.meals]));
    return datesFrom(w.start, w.length).map((date) => {
      const prevDay = oldBy.get(date);
      const meals = freshBy.get(date);
      if (!meals) return prevDay ?? { date, meals: [] };
      return {
        date,
        meals: meals.map((m) => {
          const prev = prevDay?.meals.find((x) => x.slot === m.slot);
          const same = !!prev && prev.recipeId === m.recipeId && prev.servings === m.servings;
          return {
            ...m,
            ...(same ? mealValues(data, m.recipeId, m.servings, prev.overrides) : {}),
            locked: prev?.locked ?? false,
            entryId: prev?.entryId ?? crypto.randomUUID(),
            time: prev?.time ?? null,
            overrides: same ? prev.overrides : [],
            logged: same ? prev.logged : false,
          };
        }),
      };
    });
  };

  const run = async (
    dates: string[],
    locked: Record<string, LockedMeal[]>,
    avoid: { date: string; slot: number; recipeId: string }[],
    mode: PlanMode,
    nextSeed: number,
    extraExcluded: string[] = [],
  ) => {
    setBusy(true);
    setError(null);
    const result = await runPlanner({
      base: {
        targets,
        settings: { ...settings, excludedRecipeIds: [...settings.excludedRecipeIds, ...excluded, ...extraExcluded] },
        recipes: data.recipes,
      },
      dates,
      mode,
      repeatSlots: w.repeatSlots,
      seed: nextSeed,
      locked,
      avoid,
    });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setSeed(nextSeed);
    setW((x) => ({ ...x, days: merge(result.days, x.days) }));
    setDirty(true);
  };

  const generate = () => {
    const dates = datesFrom(w.start, w.length);
    // Your locks and meals already logged are kept.
    const locked: Record<string, LockedMeal[]> = {};
    for (const d of w.days)
      if (dates.includes(d.date)) locked[d.date] = d.meals.filter((m) => m.locked || m.logged).map(asLock);
    return run(dates, locked, [], w.mode, hasPlan ? seed + 1 : seed);
  };

  const swap = (date: string, meal: WMeal, extraExcluded: string[] = []) => {
    const dates = datesFrom(w.start, w.length);
    if (repeat.has(meal.slot) && dates.length > 1) {
      // A repeated meal changes on every day: keep the other meals and choose a new one for this slot.
      const locked: Record<string, LockedMeal[]> = {};
      for (const d of w.days) locked[d.date] = d.meals.filter((m) => m.slot !== meal.slot).map(asLock);
      return run(
        dates,
        locked,
        [{ date: dates[0], slot: meal.slot, recipeId: meal.recipeId }],
        w.mode,
        seed + 1,
        extraExcluded,
      );
    }
    const day = w.days.find((d) => d.date === date)!;
    return run(
      [date],
      { [date]: day.meals.filter((m) => m.slot !== meal.slot).map(asLock) },
      [{ date, slot: meal.slot, recipeId: meal.recipeId }],
      "variety",
      seed + 1,
      extraExcluded,
    );
  };

  const updateMeal = (date: string, slot: number, f: (m: WMeal) => WMeal) => {
    setW((x) => ({
      ...x,
      days: x.days.map((d) =>
        d.date !== date ? d : { ...d, meals: d.meals.map((m) => (m.slot === slot ? f(m) : m)) },
      ),
    }));
    setDirty(true);
  };

  const setServings = (date: string, meal: WMeal, servings: number) =>
    updateMeal(date, meal.slot, (m) => ({
      ...m,
      servings,
      logged: false,
      ...mealValues(data, m.recipeId, servings, m.overrides),
    }));

  const exclude = (date: string, meal: WMeal) =>
    start(async () => {
      const result = await setRecipeExcluded(meal.recipeId, true);
      if (!result.ok) return void toast.error(result.error);
      toast.success(`${meal.title} won't be suggested again. You can undo this in Settings.`);
      setExcluded((x) => [...x, meal.recipeId]);
      await swap(date, meal, [meal.recipeId]);
      onChanged();
    });

  const save = () =>
    start(async () => {
      const end = addDays(w.start, w.length - 1);
      const name =
        w.name.trim() ||
        (w.length === 1
          ? `Plan for ${formatDate(w.start, p.date_format)}`
          : `${w.length}-day plan from ${formatDate(w.start, p.date_format)}`);
      const days = w.days.filter((d) => d.date >= w.start && d.date <= end && d.meals.length);
      const result = await savePlan({
        planId: w.planId,
        name,
        startDate: w.start,
        endDate: end,
        mode: w.mode,
        settings: {
          targets,
          tolerances: settings.tolerances,
          priority: settings.priority,
          seed,
          repeatSlots: w.repeatSlots,
        },
        summary: weekSummary(days.map((d) => ({ plan: summarise(d.meals, targets, settings.tolerances) }))),
        entries: days.flatMap((d) =>
          d.meals.map((m) => ({
            id: m.entryId,
            date: d.date,
            slot: m.slot,
            slotLabel: slotTypeLabels[m.slotType],
            scheduledTime: m.time,
            recipeId: m.recipeId,
            title: m.title,
            servings: m.servings,
            locked: m.locked,
            overrides: m.overrides,
            kcal: m.kcal,
            protein: m.protein,
            carbs: m.carbs,
            fat: m.fat,
            fibre: m.fibre,
            costAud: m.costAud,
          })),
        ),
      });
      if (!result.ok || !result.id) return void toast.error(result.ok ? "Couldn't save the plan." : result.error);
      toast.success("Plan saved.");
      onSaved({ ...w, planId: result.id, name, days });
    });

  const toggleFavourite = () =>
    w.planId &&
    start(async () => {
      const result = await setPlanFavourite(w.planId!, !w.favourite);
      if (!result.ok) return void toast.error(result.error);
      setW((x) => ({ ...x, favourite: !x.favourite }));
      onChanged();
    });

  const shownDays = w.days.filter((d) => d.meals.length);
  const summaries = shownDays.map((d) => ({ date: d.date, plan: summarise(d.meals, targets, settings.tolerances) }));
  const week = weekSummary(summaries);
  const periods = costPeriods(week.dailyCostAud);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            {w.planId ? w.name : "New plan"}
          </CardTitle>
          <CardDescription>
            Targets from your Goals: {formatEnergy(targets.kcal, p.energy_unit)}, {Math.round(targets.protein)} g
            protein, {Math.round(targets.carbs)} g carbs, {Math.round(targets.fat)} g fat a day.{" "}
            <Link href="/goals" className="underline underline-offset-2">
              Change targets
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="plan-start">Start date</Label>
              <Input
                id="plan-start"
                type="date"
                className="h-11"
                value={w.start}
                onChange={(e) => e.target.value && change({ start: e.target.value, days: [] })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-length">Length</Label>
              <select
                id="plan-length"
                className={selectClass}
                value={custom ? "custom" : String(w.length)}
                onChange={(e) => {
                  const v = e.target.value;
                  setCustom(v === "custom");
                  if (v !== "custom") change({ length: Number(v), days: w.days.slice(0, Number(v)) });
                }}
              >
                {LENGTHS.map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "1 day" : `${n} days`}
                  </option>
                ))}
                <option value="custom">Custom range</option>
              </select>
            </div>
            {custom && (
              <div className="space-y-1.5">
                <Label htmlFor="plan-end">End date</Label>
                <Input
                  id="plan-end"
                  type="date"
                  className="h-11"
                  min={w.start}
                  max={addDays(w.start, MAX_DAYS - 1)}
                  value={addDays(w.start, w.length - 1)}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const len = daysBetween(w.start, e.target.value) + 1;
                    if (len >= 1 && len <= MAX_DAYS) change({ length: len, days: w.days.slice(0, len) });
                  }}
                />
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium" id="mode-label">
              Mode
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="mode-label">
              {(Object.keys(planModeLabels) as PlanMode[]).map((m) => (
                <Button
                  key={m}
                  type="button"
                  variant={w.mode === m ? "default" : "outline"}
                  className="h-11"
                  aria-pressed={w.mode === m}
                  onClick={() => change({ mode: m })}
                >
                  {planModeLabels[m]}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {w.mode === "variety"
                ? "Different meals each day, all built to the same targets."
                : w.mode === "meal_prep"
                  ? "The same meals every day, for batch cooking."
                  : "Repeat the meals you pick below every day and vary the rest."}
            </p>
            {w.mode === "mixed" && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Meals to repeat every day">
                {types.map((t, i) => {
                  const on = w.repeatSlots.includes(i + 1);
                  return (
                    <Button
                      key={i}
                      type="button"
                      variant={on ? "default" : "outline"}
                      className="h-11"
                      aria-pressed={on}
                      onClick={() =>
                        change({
                          repeatSlots: on ? w.repeatSlots.filter((s) => s !== i + 1) : [...w.repeatSlots, i + 1],
                        })
                      }
                    >
                      <Repeat aria-hidden /> Meal {i + 1}: {slotTypeLabels[t]}
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="h-11" onClick={generate} disabled={busy || pending} data-testid="generate">
              {hasPlan ? <RefreshCw aria-hidden /> : <Shuffle aria-hidden />}
              {busy ? "Planning…" : hasPlan ? "Regenerate" : "Generate plan"}
            </Button>
            {hasPlan && (
              <Button
                variant="outline"
                className="h-11"
                onClick={save}
                disabled={busy || pending || (!dirty && !!w.planId)}
              >
                {!dirty && w.planId ? "Saved" : "Save plan"}
              </Button>
            )}
            {w.planId && (
              <Button
                variant="outline"
                className="h-11"
                aria-pressed={w.favourite}
                onClick={toggleFavourite}
                disabled={pending}
              >
                <Star aria-hidden className={w.favourite ? "fill-current" : ""} /> Favourite
              </Button>
            )}
            {w.planId && !dirty && (
              <Button variant="outline" className="h-11" asChild>
                <Link href={`/shopping-list?plan=${w.planId}`}>
                  <ShoppingCart aria-hidden /> Make shopping list
                </Link>
              </Button>
            )}
            {w.planId && (
              <Button variant="ghost" className="h-11" onClick={onNew}>
                <Plus aria-hidden /> New plan
              </Button>
            )}
          </div>
          {hasPlan && (
            <p className="text-xs text-muted-foreground">
              Locked and logged meals are kept when you regenerate.
              {(dirty || !w.planId) && " Save the plan to log its meals to your diary."}
            </p>
          )}
        </CardContent>
      </Card>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/40 p-3 text-sm">
          {error}
        </p>
      )}

      {summaries.length > 1 && (
        <Card data-testid="plan-summary">
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Plan summary
            </CardTitle>
            <CardDescription>
              {week.daysInRange} of {summaries.length} days have every target in range.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="tabular-nums">
              Average a day: {formatEnergy(week.kcal, p.energy_unit)}, {Math.round(week.protein)} g protein,{" "}
              {Math.round(week.carbs)} g carbs, {Math.round(week.fat)} g fat.
            </p>
            <CostLine periods={periods} complete={week.costComplete} budget={settings.weeklyBudgetAud} />
          </CardContent>
        </Card>
      )}

      {shownDays.map((d) => {
        const s = summaries.find((x) => x.date === d.date)!.plan;
        return (
          <section
            key={d.date}
            className="space-y-3"
            aria-label={formatDate(d.date, p.date_format)}
            data-testid="plan-day"
          >
            {shownDays.length > 1 && (
              <h2 className="pt-2 text-lg font-semibold">
                {new Date(`${d.date}T00:00:00`).toLocaleDateString(p.locale, { weekday: "long" })}{" "}
                {formatDate(d.date, p.date_format)}
              </h2>
            )}
            <TotalsCard plan={s} single={shownDays.length === 1} periods={periods} budget={settings.weeklyBudgetAud} />
            <ol className="space-y-3" aria-label="Planned meals">
              {d.meals.map((m) => (
                <li key={m.slot}>
                  <MealCard
                    meal={m}
                    repeated={repeat.has(m.slot) && shownDays.length > 1}
                    disabled={busy || pending}
                    canLog={!!w.planId && !dirty}
                    onServings={(sv) => setServings(d.date, m, sv)}
                    onLock={() => updateMeal(d.date, m.slot, (x) => ({ ...x, locked: !x.locked }))}
                    onSwap={() => swap(d.date, m)}
                    onExclude={() => exclude(d.date, m)}
                    onTime={(t) => updateMeal(d.date, m.slot, (x) => ({ ...x, time: t }))}
                    onSwapIngredient={() => setSwapping({ date: d.date, meal: m })}
                    onLog={() => setLogging({ date: d.date, meal: m })}
                  />
                </li>
              ))}
            </ol>
          </section>
        );
      })}

      {hasPlan && (
        <p className="text-xs text-muted-foreground">
          Planned meals aren&apos;t in your food diary until you log them. Totals are calculated from each recipe&apos;s
          ingredients; costs are estimates from your grocery prices.
        </p>
      )}

      {swapping && (
        <IngredientSwapDialog
          data={data}
          meal={swapping.meal}
          onClose={() => setSwapping(null)}
          onApply={(overrides) => {
            updateMeal(swapping.date, swapping.meal.slot, (m) => ({
              ...m,
              overrides,
              logged: false,
              ...mealValues(data, m.recipeId, m.servings, overrides),
            }));
            setSwapping(null);
          }}
        />
      )}
      {logging && (
        <LogPlannedDialog
          data={data}
          date={logging.date}
          meal={logging.meal}
          onClose={() => setLogging(null)}
          onLogged={() => {
            setW((x) => ({
              ...x,
              days: x.days.map((d) =>
                d.date !== logging.date
                  ? d
                  : { ...d, meals: d.meals.map((m) => (m.slot === logging.meal.slot ? { ...m, logged: true } : m)) },
              ),
            }));
            setLogging(null);
          }}
        />
      )}
    </div>
  );
}

function CostLine({
  periods,
  complete,
  budget,
}: {
  periods: ReturnType<typeof costPeriods>;
  complete: boolean;
  budget: number | null;
}) {
  if (!periods.daily) return null;
  return (
    <p className="text-muted-foreground" data-testid="plan-cost">
      Estimated food cost: {formatAud(periods.daily)} a day, {formatAud(periods.weekly)} a week,{" "}
      {formatAud(periods.monthly)} a month{complete ? "" : " (some prices missing)"}.
      {budget !== null &&
        (periods.weekly <= budget
          ? ` Within your ${formatAud(budget)} weekly budget.`
          : ` About ${formatAud(periods.weekly - budget)} over your ${formatAud(budget)} weekly budget.`)}
    </p>
  );
}

function statusText(c: NutrientCheck) {
  const unit = c.nutrient === "kcal" ? " kcal" : " g";
  if (c.within) return "In range";
  return `${Math.abs(Math.round(c.diff))}${unit} ${c.diff < 0 ? "under" : "over"}`;
}

function TotalsCard({
  plan,
  single,
  periods,
  budget,
}: {
  plan: ReturnType<typeof summarise>;
  single: boolean;
  periods: ReturnType<typeof costPeriods>;
  budget: number | null;
}) {
  const { preferences: p } = usePreferences();
  const fmt = (c: NutrientCheck, v: number) =>
    c.nutrient === "kcal" ? formatEnergy(v, p.energy_unit) : `${Math.round(v)} g`;
  return (
    <Card data-testid="plan-totals">
      <CardHeader>
        <CardTitle role="heading" aria-level={3}>
          Day totals
        </CardTitle>
        <CardDescription>
          {plan.allWithin
            ? "Every target is within your tolerance."
            : "Closest plan found. Some targets are outside your tolerance."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <table className="w-full">
          <caption className="sr-only">Planned totals against your targets</caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-normal">Nutrient</th>
              <th className="py-1 text-right font-normal">Planned</th>
              <th className="py-1 text-right font-normal">Target</th>
              <th className="py-1 text-right font-normal">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {plan.checks.map((c) => (
              <tr key={c.nutrient} data-testid={`total-${c.nutrient}`}>
                <th scope="row" className="py-2 text-left font-medium">
                  {nutrientLabels[c.nutrient]}
                </th>
                <td className="py-2 text-right tabular-nums">{fmt(c, c.actual)}</td>
                <td className="py-2 text-right text-muted-foreground tabular-nums">{fmt(c, c.target)}</td>
                <td className="py-2 text-right">
                  <span className="inline-flex items-center gap-1">
                    {c.within ? (
                      <Check className="size-4 text-[var(--nutrition)]" aria-hidden />
                    ) : (
                      <TriangleAlert className="size-4 text-amber-600" aria-hidden />
                    )}
                    {statusText(c)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-muted-foreground">
          Fibre {Math.round(plan.totals.fibre)} g
          {plan.totals.costAud !== null &&
            ` · Estimated cost ${formatAud(plan.totals.costAud)}${plan.totals.costComplete ? "" : " (some prices missing)"}`}
        </p>
        {single && <CostLine periods={periods} complete={plan.totals.costComplete} budget={budget} />}
        {plan.explanations.length > 0 && (
          <ul className="space-y-1.5 rounded-xl bg-muted/50 p-3" data-testid="plan-explanations">
            {plan.explanations.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function MealCard({
  meal: m,
  repeated,
  disabled,
  canLog,
  onServings,
  onLock,
  onSwap,
  onExclude,
  onTime,
  onSwapIngredient,
  onLog,
}: {
  meal: WMeal;
  repeated: boolean;
  disabled: boolean;
  canLog: boolean;
  onServings: (s: number) => void;
  onLock: () => void;
  onSwap: () => void;
  onExclude: () => void;
  onTime: (t: string | null) => void;
  onSwapIngredient: () => void;
  onLog: () => void;
}) {
  const { preferences: p } = usePreferences();
  const fixed = m.locked || m.logged;
  return (
    <Card data-testid="planned-meal" className="gap-3 py-4">
      <CardHeader className="px-4">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {slotTypeLabels[m.slotType]}
          {repeated && " · Repeats daily"}
          {m.locked && " · Locked"}
          {m.logged && " · Logged"}
        </p>
        <CardTitle role="heading" aria-level={3} className="text-base">
          <Link href={`/recipes?recipe=${m.recipeId}`} className="hover:underline">
            {m.title}
          </Link>
        </CardTitle>
        <CardDescription className="tabular-nums">
          {formatEnergy(m.kcal, p.energy_unit)} · {Math.round(m.protein)} g protein · {Math.round(m.carbs)} g carbs ·{" "}
          {Math.round(m.fat)} g fat{m.costAud !== null && ` · ${formatAud(m.costAud)}`}
        </CardDescription>
        {m.overrides.length > 0 && (
          <p className="text-xs text-muted-foreground" data-testid="meal-overrides">
            Swapped in: {m.overrides.map((o) => o.food.name).join(", ")}
          </p>
        )}
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2 px-4">
        <div className="flex items-center gap-1" role="group" aria-label={`Servings of ${m.title}`}>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            aria-label="Fewer servings"
            disabled={disabled || m.logged || m.servings <= 0.25}
            onClick={() => onServings(Math.max(0.25, m.servings - 0.25))}
          >
            <Minus aria-hidden />
          </Button>
          <span className="w-20 text-center text-sm tabular-nums" data-testid="meal-servings">
            {m.servings} {m.servings === 1 ? "serving" : "servings"}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            aria-label="More servings"
            disabled={disabled || m.logged || m.servings >= 4}
            onClick={() => onServings(Math.min(4, m.servings + 0.25))}
          >
            <Plus aria-hidden />
          </Button>
        </div>
        <Input
          type="time"
          className="h-11 w-32"
          aria-label={`Time for ${m.title}`}
          value={m.time ?? ""}
          onChange={(e) => onTime(e.target.value || null)}
        />
        <Button variant="outline" className="h-11" aria-pressed={m.locked} onClick={onLock} disabled={disabled}>
          {m.locked ? <Lock aria-hidden /> : <LockOpen aria-hidden />}
          {m.locked ? "Locked" : "Lock"}
        </Button>
        <Button variant="outline" className="h-11" onClick={onSwap} disabled={disabled || fixed}>
          <RefreshCw aria-hidden /> Swap
        </Button>
        <Button
          variant="outline"
          className="h-11"
          onClick={onSwapIngredient}
          disabled={disabled || m.logged}
          aria-label={`Replace ingredients in ${m.title}`}
        >
          <Repeat aria-hidden /> Ingredients
        </Button>
        <Button
          variant="outline"
          className="h-11"
          onClick={onLog}
          disabled={disabled || m.logged || !canLog}
          aria-label={m.logged ? `${m.title} is logged` : `Log ${m.title}`}
        >
          <NotebookPen aria-hidden /> {m.logged ? "Logged" : "Log"}
        </Button>
        <Button
          variant="ghost"
          className="h-11"
          onClick={onExclude}
          disabled={disabled || fixed}
          aria-label={`Never suggest ${m.title}`}
        >
          <Ban aria-hidden /> Never suggest
        </Button>
      </CardContent>
    </Card>
  );
}

function IngredientSwapDialog({
  data,
  meal,
  onClose,
  onApply,
}: {
  data: PlannerData;
  meal: WMeal;
  onClose: () => void;
  onApply: (overrides: IngredientOverride[]) => void;
}) {
  const lines = data.lines.get(meal.recipeId) ?? [];
  const [overrides, setOverrides] = useState<IngredientOverride[]>(meal.overrides);
  const [picking, setPicking] = useState<string | null>(null);
  const shown = applyOverrides(lines, overrides);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Replace ingredients</DialogTitle>
          <DialogDescription>
            {meal.title}. Amounts are for the whole recipe. Nutrition and cost update for this planned meal only.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-xl border text-sm" data-testid="swap-lines">
          {shown.map((l) => {
            const o = overrides.find((x) => x.lineId === l.id);
            return (
              <li key={l.id} className="space-y-2 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    {l.food.name}
                    {o && <span className="text-xs text-muted-foreground"> (replaced)</span>}
                  </span>
                  <span className="flex shrink-0 gap-1">
                    {o && (
                      <Button
                        variant="ghost"
                        className="h-11"
                        onClick={() => setOverrides(overrides.filter((x) => x.lineId !== l.id))}
                      >
                        Undo
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className="h-11"
                      aria-label={`Replace ${l.food.name}`}
                      onClick={() => setPicking(picking === l.id ? null : l.id)}
                    >
                      Replace
                    </Button>
                  </span>
                </div>
                {o && (
                  <div className="flex items-center gap-2">
                    <Label htmlFor={`amt-${l.id}`} className="text-xs">
                      Amount ({o.unit})
                    </Label>
                    <Input
                      id={`amt-${l.id}`}
                      type="number"
                      min={1}
                      className="h-11 w-28"
                      value={o.quantity}
                      onChange={(e) =>
                        setOverrides(
                          overrides.map((x) =>
                            x.lineId === l.id ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x,
                          ),
                        )
                      }
                    />
                  </div>
                )}
                {picking === l.id && (
                  <IngredientSearch
                    id={`swap-search-${l.id}`}
                    label="Replace with"
                    onPick={(food) => {
                      const original = lines.find((x) => x.id === l.id)!;
                      const grams = original.amount_g ?? (original.unit === "g" ? original.quantity : null);
                      setOverrides([
                        ...overrides.filter((x) => x.lineId !== l.id),
                        {
                          lineId: l.id,
                          quantity: grams ?? original.quantity,
                          unit: grams !== null ? "g" : original.unit,
                          food: {
                            id: food.id,
                            name: food.name,
                            density_g_per_ml: food.density_g_per_ml,
                            each_g: food.each_g,
                            each_label: food.each_label,
                            allergens: food.allergens,
                            contains_meat: food.contains_meat,
                            energy_kcal: food.energy_kcal,
                            protein_g: food.protein_g,
                            carbs_g: food.carbs_g,
                            fat_g: food.fat_g,
                            fibre_g: food.fibre_g,
                            sugar_g: food.sugar_g,
                            sodium_mg: food.sodium_mg,
                          },
                        },
                      ]);
                      setPicking(null);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">Check allergens yourself when you swap in a new ingredient.</p>
        <Button className="h-11 w-full" onClick={() => onApply(overrides)}>
          Apply
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function LogPlannedDialog({
  data,
  date,
  meal,
  onClose,
  onLogged,
}: {
  data: PlannerData;
  date: string;
  meal: WMeal;
  onClose: () => void;
  onLogged: () => void;
}) {
  const { preferences: p } = usePreferences();
  const guess =
    data.mealCategories.find((c) =>
      meal.slotType === "breakfast"
        ? /breakfast/i.test(c.name)
        : meal.slotType === "snack"
          ? /snack/i.test(c.name)
          : meal.slot <= 2
            ? /lunch/i.test(c.name)
            : /dinner/i.test(c.name),
    ) ?? data.mealCategories[0];
  const [category, setCategory] = useState(guess?.id ?? "");
  const [pending, start] = useTransition();
  const log = () =>
    start(async () => {
      const result = await logPlannedMeal(meal.entryId, category);
      if (!result.ok) return void toast.error(result.error);
      toast.success(`Logged ${meal.title} to your diary.`);
      onLogged();
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log to diary</DialogTitle>
          <DialogDescription>
            {meal.title}, {meal.servings} {meal.servings === 1 ? "serving" : "servings"}, on{" "}
            {formatDate(date, p.date_format)}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="log-planned-meal">Meal</Label>
          <select
            id="log-planned-meal"
            className={selectClass}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {data.mealCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <Button className="h-11 w-full" onClick={log} disabled={pending || !category}>
          Add to diary
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function SavedPlans({
  data,
  onOpen,
  onChanged,
  onDeleted,
}: {
  data: PlannerData;
  onOpen: (p: PlanSummary) => void;
  onChanged: () => void;
  onDeleted: (id: string) => void;
}) {
  const { preferences: p } = usePreferences();
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [pending, start] = useTransition();
  const plans = data.plans.filter((x) => !favouritesOnly || x.is_favourite);

  const duplicate = (plan: PlanSummary) =>
    start(async () => {
      const result = await duplicatePlan(plan.id, data.today);
      if (!result.ok) return void toast.error(result.error);
      toast.success(`Copied to start ${formatDate(data.today, p.date_format)}.`);
      onChanged();
    });
  const remove = (plan: PlanSummary) =>
    start(async () => {
      const result = await deletePlan(plan.id);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Plan deleted. Meals you logged stay in your diary.");
      onDeleted(plan.id);
      onChanged();
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Saved plans
        </CardTitle>
        <CardDescription>Open a plan, copy it to start today, or delete it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button
          variant="outline"
          className="h-11"
          aria-pressed={favouritesOnly}
          onClick={() => setFavouritesOnly(!favouritesOnly)}
        >
          <Star aria-hidden className={favouritesOnly ? "fill-current" : ""} /> Favourites only
        </Button>
        {plans.length === 0 ? (
          <p className="text-sm text-muted-foreground">No saved plans yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border" data-testid="saved-plans">
            {plans.map((plan) => (
              <li key={plan.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <button type="button" className="min-h-11 min-w-0 flex-1 text-left" onClick={() => onOpen(plan)}>
                  <span className="block text-sm font-medium">
                    {plan.is_favourite && <Star className="mr-1 inline size-3.5 fill-current" aria-label="Favourite" />}
                    {plan.name}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDate(plan.start_date, p.date_format)}
                    {plan.end_date !== plan.start_date && ` to ${formatDate(plan.end_date, p.date_format)}`} ·{" "}
                    {planModeLabels[plan.mode]}
                  </span>
                </button>
                <span className="flex gap-1">
                  <Button
                    variant="outline"
                    className="h-11"
                    disabled={pending}
                    onClick={() => duplicate(plan)}
                    aria-label={`Copy ${plan.name}`}
                  >
                    <Copy aria-hidden /> Copy
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    disabled={pending}
                    onClick={() => remove(plan)}
                    aria-label={`Delete ${plan.name}`}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
