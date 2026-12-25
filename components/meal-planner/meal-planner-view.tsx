"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Ban, Check, Lock, LockOpen, Minus, Plus, RefreshCw, Shuffle, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { saveDayPlan, setRecipeExcluded } from "@/app/(app)/meal-planner/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatAud } from "@/lib/domain/costs";
import { formatDate } from "@/lib/domain/dates";
import {
  nutrientLabels,
  slotTypeLabels,
  slotTypes,
  summarise,
  type DayRequest,
  type NutrientCheck,
  type PlannedMeal,
  type PlannerRecipe,
  type Targets,
} from "@/lib/domain/planner";
import { formatEnergy } from "@/lib/domain/units";
import { runPlanner } from "@/lib/planner/run";
import { PlannerSettingsForm } from "./planner-settings-form";
import { usePlannerData, type SavedEntry } from "./use-planner-data";

/** Meal planner: settings and single-day plans built to your targets (§9). */
export function MealPlannerView() {
  const { preferences: p } = usePreferences();
  const [date, setDate] = useState<string | null>(null);
  const { data, saved, reload } = usePlannerData(date, p.timezone);

  return (
    <Tabs defaultValue="plan" className="space-y-4">
      <TabsList className="h-11 w-full sm:w-auto">
        <TabsTrigger value="plan" className="px-4">
          Day plan
        </TabsTrigger>
        <TabsTrigger value="settings" className="px-4">
          Settings
        </TabsTrigger>
      </TabsList>
      <TabsContent value="plan">
        {data ? (
          <DayPlanPanel
            key={data.date}
            date={data.date}
            onDate={setDate}
            targets={data.targets}
            recipes={data.recipes}
            settings={data.preferences}
            saved={saved}
            onChanged={reload}
          />
        ) : (
          <Skeleton className="h-96 w-full rounded-2xl" />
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

type Plan = ReturnType<typeof summarise> & { filteredOut: number };

function fromSaved(entries: SavedEntry[], recipes: PlannerRecipe[], mealsPerDay: number): PlannedMeal[] {
  const types = slotTypes(Math.max(mealsPerDay, entries.length));
  return entries.map((e) => ({
    slot: e.slot,
    slotType: types[e.slot - 1] ?? "main",
    recipeId: e.recipe_id ?? "",
    title: e.recipe_title,
    servings: e.servings,
    kcal: e.energy_kcal ?? 0,
    protein: e.protein_g ?? 0,
    carbs: e.carbs_g ?? 0,
    fat: e.fat_g ?? 0,
    fibre: e.fibre_g,
    costAud: e.estimated_cost_aud ?? recipes.find((r) => r.id === e.recipe_id)?.costPerServing ?? null,
    locked: e.is_locked,
  }));
}

function DayPlanPanel({
  date,
  onDate,
  targets,
  recipes,
  settings,
  saved,
  onChanged,
}: {
  date: string;
  onDate: (d: string) => void;
  targets: Targets | null;
  recipes: PlannerRecipe[];
  settings: DayRequest["settings"];
  saved: SavedEntry[] | null;
  onChanged: () => void;
}) {
  const { preferences: p } = usePreferences();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seed, setSeed] = useState(1);
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();

  const savedPlan: Plan | null =
    !plan && saved?.length && targets
      ? { ...summarise(fromSaved(saved, recipes, settings.mealsPerDay), targets, settings.tolerances), filteredOut: 0 }
      : null;
  const shown = plan ?? savedPlan;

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

  /** Plans the day; only the slots in lockedSlots stay marked as locked by you. */
  const run = async (req: Partial<DayRequest>, nextSeed: number, lockedSlots: Set<number>) => {
    setBusy(true);
    setError(null);
    const [result] = await runPlanner([{ targets, settings, recipes, seed: nextSeed, ...req }]);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setSeed(nextSeed);
    setPlan({ ...result, meals: result.meals.map((m) => ({ ...m, locked: lockedSlots.has(m.slot) })) });
    setDirty(true);
  };

  const lockedOf = (meals: PlannedMeal[]) =>
    meals.filter((m) => m.locked).map((m) => ({ slot: m.slot, recipeId: m.recipeId, servings: m.servings }));

  const lockedSlots = () => new Set((shown?.meals ?? []).filter((m) => m.locked).map((m) => m.slot));
  const generate = () => run({ locked: shown ? lockedOf(shown.meals) : [] }, shown ? seed + 1 : seed, lockedSlots());

  const swap = (meal: PlannedMeal) => {
    if (!shown) return;
    const others = shown.meals
      .filter((m) => m.slot !== meal.slot)
      .map((m) => ({ slot: m.slot, recipeId: m.recipeId, servings: m.servings }));
    return run({ locked: others, avoid: [{ slot: meal.slot, recipeId: meal.recipeId }] }, seed + 1, lockedSlots());
  };

  const update = (meals: PlannedMeal[]) => {
    setPlan({ ...summarise(meals, targets, settings.tolerances), filteredOut: shown?.filteredOut ?? 0 });
    setDirty(true);
  };

  const setServings = (meal: PlannedMeal, servings: number) => {
    if (!shown) return;
    const r = recipes.find((x) => x.id === meal.recipeId);
    const ratio = servings / meal.servings;
    const scale = (v: number) => Math.round(v * ratio * 10) / 10;
    update(
      shown.meals.map((m) =>
        m.slot !== meal.slot
          ? m
          : {
              ...m,
              servings,
              kcal: r ? Math.round(r.kcal * servings * 10) / 10 : scale(m.kcal),
              protein: r ? Math.round(r.protein * servings * 10) / 10 : scale(m.protein),
              carbs: r ? Math.round(r.carbs * servings * 10) / 10 : scale(m.carbs),
              fat: r ? Math.round(r.fat * servings * 10) / 10 : scale(m.fat),
              fibre: m.fibre === null ? null : scale(m.fibre),
              costAud: m.costAud === null ? null : Math.round(m.costAud * ratio * 100) / 100,
            },
      ),
    );
  };

  const toggleLock = (meal: PlannedMeal) =>
    shown && update(shown.meals.map((m) => (m.slot === meal.slot ? { ...m, locked: !m.locked } : m)));

  const exclude = (meal: PlannedMeal) =>
    start(async () => {
      const result = await setRecipeExcluded(meal.recipeId, true);
      if (!result.ok) return void toast.error(result.error);
      toast.success(`${meal.title} won't be suggested again. You can undo this in Settings.`);
      await swap(meal);
      onChanged();
    });

  const save = () =>
    shown &&
    start(async () => {
      const result = await saveDayPlan({
        date,
        meals: shown.meals.map((m) => ({
          slot: m.slot,
          slotLabel: slotTypeLabels[m.slotType],
          recipeId: m.recipeId,
          title: m.title,
          servings: m.servings,
          locked: m.locked,
          kcal: m.kcal,
          protein: m.protein,
          carbs: m.carbs,
          fat: m.fat,
          fibre: m.fibre,
          costAud: m.costAud,
        })),
        settings: { targets, tolerances: settings.tolerances, priority: settings.priority, seed },
        summary: { checks: shown.checks, allWithin: shown.allWithin, explanations: shown.explanations },
      });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Plan saved.");
      setDirty(false);
      onChanged();
    });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Plan a day
          </CardTitle>
          <CardDescription>
            Targets from your Goals: {formatEnergy(targets.kcal, p.energy_unit)}, {Math.round(targets.protein)} g
            protein, {Math.round(targets.carbs)} g carbs, {Math.round(targets.fat)} g fat.{" "}
            <Link href="/goals" className="underline underline-offset-2">
              Change targets
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="plan-date">Date</Label>
            <Input
              id="plan-date"
              type="date"
              className="h-11"
              value={date}
              onChange={(e) => e.target.value && onDate(e.target.value)}
            />
          </div>
          <Button className="h-11" onClick={generate} disabled={busy || pending} data-testid="generate">
            {shown ? <RefreshCw aria-hidden /> : <Shuffle aria-hidden />}
            {busy ? "Planning…" : shown ? "Regenerate" : "Generate plan"}
          </Button>
          {shown && (
            <Button
              variant="outline"
              className="h-11"
              onClick={save}
              disabled={busy || pending || (!dirty && !!savedPlan)}
            >
              {!dirty && savedPlan ? "Saved" : "Save plan"}
            </Button>
          )}
        </CardContent>
      </Card>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/40 p-3 text-sm">
          {error}
        </p>
      )}

      {shown && (
        <>
          {savedPlan && !plan && (
            <p className="text-sm text-muted-foreground">Your saved plan for {formatDate(date, p.date_format)}.</p>
          )}
          <TotalsCard plan={shown} />
          <ol className="space-y-3" aria-label="Planned meals">
            {shown.meals.map((m) => (
              <li key={m.slot}>
                <MealCard
                  meal={m}
                  disabled={busy || pending}
                  onServings={(s) => setServings(m, s)}
                  onLock={() => toggleLock(m)}
                  onSwap={() => swap(m)}
                  onExclude={() => exclude(m)}
                />
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            Planned meals aren&apos;t in your food diary until you log them. Totals are calculated from each
            recipe&apos;s ingredients; costs are estimates from your grocery prices.
          </p>
        </>
      )}
    </div>
  );
}

function statusText(c: NutrientCheck) {
  const unit = c.nutrient === "kcal" ? " kcal" : " g";
  if (c.within) return "In range";
  return `${Math.abs(Math.round(c.diff))}${unit} ${c.diff < 0 ? "under" : "over"}`;
}

function TotalsCard({ plan }: { plan: Plan }) {
  const { preferences: p } = usePreferences();
  const fmt = (c: NutrientCheck, v: number) =>
    c.nutrient === "kcal" ? formatEnergy(v, p.energy_unit) : `${Math.round(v)} g`;
  return (
    <Card data-testid="plan-totals">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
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
  disabled,
  onServings,
  onLock,
  onSwap,
  onExclude,
}: {
  meal: PlannedMeal;
  disabled: boolean;
  onServings: (s: number) => void;
  onLock: () => void;
  onSwap: () => void;
  onExclude: () => void;
}) {
  const { preferences: p } = usePreferences();
  return (
    <Card data-testid="planned-meal" className="gap-3 py-4">
      <CardHeader className="px-4">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {slotTypeLabels[m.slotType]} {m.locked && "· Locked"}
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
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2 px-4">
        <div className="flex items-center gap-1" role="group" aria-label={`Servings of ${m.title}`}>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            aria-label="Fewer servings"
            disabled={disabled || m.servings <= 0.25}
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
            disabled={disabled || m.servings >= 4}
            onClick={() => onServings(Math.min(4, m.servings + 0.25))}
          >
            <Plus aria-hidden />
          </Button>
        </div>
        <Button variant="outline" className="h-11" aria-pressed={m.locked} onClick={onLock} disabled={disabled}>
          {m.locked ? <Lock aria-hidden /> : <LockOpen aria-hidden />}
          {m.locked ? "Locked" : "Lock"}
        </Button>
        <Button variant="outline" className="h-11" onClick={onSwap} disabled={disabled || m.locked}>
          <RefreshCw aria-hidden /> Swap
        </Button>
        <Button
          variant="ghost"
          className="h-11"
          onClick={onExclude}
          disabled={disabled || m.locked}
          aria-label={`Never suggest ${m.title}`}
        >
          <Ban aria-hidden /> Never suggest
        </Button>
      </CardContent>
    </Card>
  );
}
