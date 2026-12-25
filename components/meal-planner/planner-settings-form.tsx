"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { savePlannerSettings, setRecipeExcluded } from "@/app/(app)/meal-planner/actions";
import { selectClass } from "@/components/recipes/recipes-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { difficulties, recipeCategoryLabels, type Difficulty, type RecipeCategory } from "@/lib/domain/recipes";
import type { Priority } from "@/lib/domain/planner";
import { splitList, type PlannerPreferences } from "@/lib/planner/data";
import { allergenLabels, allergens, type Allergen } from "@/lib/starter/ingredients";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const proteinChoices: RecipeCategory[] = ["chicken", "beef", "turkey", "seafood", "vegetarian"];
const difficultyLabels: Record<Difficulty, string> = { easy: "Easy only", medium: "Up to medium", hard: "Any" };
const priorityLabels: Record<Priority, string> = {
  balanced: "Balanced",
  protein: "Protein first",
  calories: "Calories first",
};

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant={on ? "default" : "outline"} className="h-11" aria-pressed={on} onClick={onClick}>
      {children}
    </Button>
  );
}

/** The 16 meal planning preferences from §9 (calorie and macro targets live on the Goals page). */
export function PlannerSettingsForm({
  preferences: initial,
  onSaved,
}: {
  preferences: PlannerPreferences;
  onSaved: () => void;
}) {
  const [v, setV] = useState(initial);
  const [disliked, setDisliked] = useState(initial.disliked.join(", "));
  const [preferred, setPreferred] = useState(initial.preferred.join(", "));
  const [available, setAvailable] = useState(initial.available.join(", "));
  const [maxMinutes, setMaxMinutes] = useState(initial.maxMinutes === null ? "" : String(initial.maxMinutes));
  const [budget, setBudget] = useState(initial.weeklyBudgetAud === null ? "" : String(initial.weeklyBudgetAud));
  const [pending, start] = useTransition();
  const set = <K extends keyof PlannerPreferences>(k: K, value: PlannerPreferences[K]) =>
    setV((x) => ({ ...x, [k]: value }));
  const flip = <T extends string>(list: T[], item: T) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  const save = () =>
    start(async () => {
      const result = await savePlannerSettings({
        mealsPerDay: v.mealsPerDay,
        allergens: v.allergens as Allergen[],
        disliked: splitList(disliked),
        preferred: splitList(preferred),
        preferredProteins: v.preferredProteins as RecipeCategory[],
        available: splitList(available),
        maxDifficulty: v.maxDifficulty,
        maxMinutes: maxMinutes ? Math.round(Number(maxMinutes)) : null,
        priority: v.priority,
        tolerances: v.tolerances,
        budgetMode: v.budgetMode,
        weeklyBudgetAud: budget ? Number(budget) : null,
        servings: v.servings,
      });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Planner settings saved.");
      onSaved();
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Meals and targets
          </CardTitle>
          <CardDescription>
            Daily calorie, protein, carb and fat targets come from your{" "}
            <Link href="/goals" className="underline underline-offset-2">
              Goals
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="meals-per-day">Meals per day</Label>
            <select
              id="meals-per-day"
              className={selectClass}
              value={v.mealsPerDay}
              onChange={(e) => set("mealsPerDay", Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="servings">Servings to cook (people)</Label>
            <Input
              id="servings"
              type="number"
              min={1}
              max={20}
              className="h-11"
              value={v.servings}
              onChange={(e) => set("servings", Math.max(1, Math.min(20, Math.round(Number(e.target.value) || 1))))}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <span className="text-sm font-medium" id="priority-label">
              Priority
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="priority-label">
              {(Object.keys(priorityLabels) as Priority[]).map((k) => (
                <Toggle key={k} on={v.priority === k} onClick={() => set("priority", k)}>
                  {priorityLabels[k]}
                </Toggle>
              ))}
            </div>
          </div>
          <fieldset className="grid grid-cols-3 gap-3 sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Close enough (tolerance)</legend>
            <div className="space-y-1.5">
              <Label htmlFor="tol-kcal">Calories ±%</Label>
              <Input
                id="tol-kcal"
                type="number"
                min={1}
                max={25}
                step={0.5}
                className="h-11"
                value={v.tolerances.kcalPct}
                onChange={(e) => set("tolerances", { ...v.tolerances, kcalPct: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tol-protein">Protein over %</Label>
              <Input
                id="tol-protein"
                type="number"
                min={1}
                max={50}
                step={0.5}
                className="h-11"
                value={v.tolerances.proteinOverPct}
                onChange={(e) => set("tolerances", { ...v.tolerances, proteinOverPct: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tol-macro">Carbs, fat ±%</Label>
              <Input
                id="tol-macro"
                type="number"
                min={1}
                max={50}
                step={0.5}
                className="h-11"
                value={v.tolerances.macroPct}
                onChange={(e) => set("tolerances", { ...v.tolerances, macroPct: Number(e.target.value) })}
              />
            </div>
            <p className="col-span-3 text-xs text-muted-foreground">
              Protein never counts as in range below your target.
            </p>
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Food preferences
          </CardTitle>
          <CardDescription>Allergies, dislikes and excluded recipes are never broken.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-sm font-medium" id="allergy-label">
              Allergies and intolerances
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="allergy-label">
              {allergens.map((a) => (
                <Toggle key={a} on={v.allergens.includes(a)} onClick={() => set("allergens", flip(v.allergens, a))}>
                  {allergenLabels[a]}
                </Toggle>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Allergens come from each recipe&apos;s ingredients. Always check product labels, as brands differ.
            </p>
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium" id="protein-label">
              Preferred protein sources
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="protein-label">
              {proteinChoices.map((c) => (
                <Toggle
                  key={c}
                  on={v.preferredProteins.includes(c)}
                  onClick={() => set("preferredProteins", flip(v.preferredProteins, c))}
                >
                  {recipeCategoryLabels[c]}
                </Toggle>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="preferred">Preferred ingredients, separated by commas</Label>
            <Input
              id="preferred"
              className="h-11"
              value={preferred}
              onChange={(e) => setPreferred(e.target.value)}
              placeholder="For example sweet potato, salmon"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="disliked">Disliked ingredients, separated by commas</Label>
            <Input
              id="disliked"
              className="h-11"
              value={disliked}
              onChange={(e) => setDisliked(e.target.value)}
              placeholder="For example mushrooms, tuna"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="available">Ingredients you already have, separated by commas</Label>
            <Input
              id="available"
              className="h-11"
              value={available}
              onChange={(e) => setAvailable(e.target.value)}
              placeholder="For example rice, eggs"
            />
          </div>
          <ExcludedRecipes ids={v.excludedRecipeIds} onChange={(ids) => set("excludedRecipeIds", ids)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Cooking and budget
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="difficulty">Cooking difficulty</Label>
            <select
              id="difficulty"
              className={selectClass}
              value={v.maxDifficulty}
              onChange={(e) => set("maxDifficulty", e.target.value as Difficulty)}
            >
              {difficulties.map((d) => (
                <option key={d} value={d}>
                  {difficultyLabels[d]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="max-minutes">Maximum cooking time (minutes)</Label>
            <Input
              id="max-minutes"
              type="number"
              min={5}
              max={1440}
              className="h-11"
              value={maxMinutes}
              placeholder="No limit"
              onChange={(e) => setMaxMinutes(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="budget">Maximum grocery budget per week ($)</Label>
            <Input
              id="budget"
              type="number"
              min={0}
              step={1}
              className="h-11"
              value={budget}
              placeholder="No limit"
              onChange={(e) => setBudget(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="budget-mode">Budget-friendly mode</Label>
              <p className="text-xs text-muted-foreground">Favour cheaper recipes while keeping your targets.</p>
            </div>
            <Switch id="budget-mode" checked={v.budgetMode} onCheckedChange={(c) => set("budgetMode", c)} />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Preferred supermarkets are set on the{" "}
            <Link href="/shopping-list?tab=prices" className="underline underline-offset-2">
              Shopping List
            </Link>{" "}
            page. Meal repetition (meal prep and mixed modes) comes with week plans.
          </p>
        </CardContent>
      </Card>

      <Button type="submit" className="h-11 w-full sm:w-auto" disabled={pending}>
        Save settings
      </Button>
    </form>
  );
}

function ExcludedRecipes({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const [titles, setTitles] = useState<Map<string, string>>(new Map());
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!ids.length) return;
    getSupabaseBrowserClient()
      .from("recipes")
      .select("id, title")
      .in("id", ids)
      .then(({ data }) =>
        setTitles(new Map(((data ?? []) as { id: string; title: string }[]).map((r) => [r.id, r.title]))),
      );
  }, [ids]);
  if (!ids.length) return null;
  const restore = (id: string) =>
    start(async () => {
      const result = await setRecipeExcluded(id, false);
      if (!result.ok) return void toast.error(result.error);
      onChange(ids.filter((x) => x !== id));
    });
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">Recipes you never want suggested</span>
      <ul className="divide-y rounded-xl border text-sm" data-testid="excluded-recipes">
        {ids.map((id) => (
          <li key={id} className="flex items-center justify-between gap-2 py-1 pr-1 pl-3">
            <span>{titles.get(id) ?? "Recipe"}</span>
            <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={() => restore(id)}>
              Allow again
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
