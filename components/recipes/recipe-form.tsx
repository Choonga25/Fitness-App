"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveRecipe } from "@/app/(app)/recipes/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  difficulties,
  recipeCategories,
  recipeCategoryLabels,
  recipeNutrition,
  type Difficulty,
  type IngredientUnit,
  type RecipeCategory,
} from "@/lib/domain/recipes";
import { formatEnergy } from "@/lib/domain/units";
import { INGREDIENT_FOOD_COLUMNS, toLineFood, type LineFood } from "@/lib/recipes/data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { selectClass } from "./recipes-view";
import { useRecipe } from "./use-recipes";

interface DraftLine {
  key: string;
  food: LineFood;
  quantity: string;
  unit: IngredientUnit;
  note: string;
  optional: boolean;
}

interface Draft {
  id: string;
  title: string;
  description: string;
  categories: RecipeCategory[];
  tags: string;
  servings: string;
  prep: string;
  cook: string;
  difficulty: Difficulty;
  steps: string;
  equipment: string;
  storage: string;
  reheating: string;
  substitutions: string;
  mealPrep: boolean;
  lines: DraftLine[];
}

const textareaClass =
  "w-full rounded-xl border bg-card px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

const emptyDraft = (): Draft => ({
  id: crypto.randomUUID(),
  title: "",
  description: "",
  categories: [],
  tags: "",
  servings: "2",
  prep: "",
  cook: "",
  difficulty: "easy",
  steps: "",
  equipment: "",
  storage: "",
  reheating: "",
  substitutions: "",
  mealPrep: false,
  lines: [],
});

/** Create or edit one of your own recipes. Nutrition updates as you change quantities (§10). */
export function RecipeForm({
  recipeId,
  onCancel,
  onSaved,
}: {
  recipeId: string | null;
  onCancel: () => void;
  onSaved: (id: string) => void;
}) {
  const { data } = useRecipe(recipeId);
  const [blank] = useState(emptyDraft);
  if (recipeId && !data) return <Skeleton className="h-96 w-full rounded-2xl" />;
  if (recipeId && data && !data.recipe)
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm">That recipe is no longer available.</CardContent>
      </Card>
    );
  const initial: Draft =
    recipeId && data?.recipe
      ? {
          id: data.recipe.id,
          title: data.recipe.title,
          description: data.recipe.description ?? "",
          categories: data.recipe.categories,
          tags: data.recipe.tags.join(", "),
          servings: String(data.recipe.servings),
          prep: data.recipe.prep_minutes === null ? "" : String(data.recipe.prep_minutes),
          cook: data.recipe.cook_minutes === null ? "" : String(data.recipe.cook_minutes),
          difficulty: data.recipe.difficulty,
          steps: data.recipe.instructions.join("\n"),
          equipment: data.recipe.equipment.join(", "),
          storage: data.recipe.storage_instructions ?? "",
          reheating: data.recipe.reheating_instructions ?? "",
          substitutions: data.recipe.substitutions.map((s) => `${s.ingredient}: ${s.swap}`).join("\n"),
          mealPrep: data.recipe.meal_prep_friendly,
          lines: data.lines.map((l) => ({
            key: l.id,
            food: l.food,
            quantity: String(l.quantity),
            unit: l.unit,
            note: l.preparation_note ?? "",
            optional: l.is_optional,
          })),
        }
      : blank;
  return <FormBody key={initial.id} initial={initial} editing={!!recipeId} onCancel={onCancel} onSaved={onSaved} />;
}

function FormBody({
  initial,
  editing,
  onCancel,
  onSaved,
}: {
  initial: Draft;
  editing: boolean;
  onCancel: () => void;
  onSaved: (id: string) => void;
}) {
  const { preferences: p } = usePreferences();
  const [f, setF] = useState<Draft>(initial);
  const [pending, start] = useTransition();
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const setLine = (key: string, patch: Partial<DraftLine>) =>
    setF((cur) => ({ ...cur, lines: cur.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));
  const moveLine = (i: number, d: -1 | 1) =>
    setF((cur) => {
      const lines = [...cur.lines];
      const j = i + d;
      if (j < 0 || j >= lines.length) return cur;
      [lines[i], lines[j]] = [lines[j], lines[i]];
      return { ...cur, lines };
    });

  const servings = Number(f.servings);
  const nut = useMemo(
    () =>
      recipeNutrition(
        f.lines
          .filter((l) => Number(l.quantity) > 0)
          .map((l) => ({ food: l.food, quantity: Number(l.quantity), unit: l.unit, optional: l.optional })),
        servings > 0 ? servings : 1,
      ),
    [f.lines, servings],
  );

  const save = () =>
    start(async () => {
      const int = (s: string) => (s.trim() === "" ? null : Math.round(Number(s)));
      const result = await saveRecipe({
        id: f.id,
        title: f.title,
        description: f.description.trim() || null,
        categories: f.categories,
        tags: f.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        servings,
        prep_minutes: int(f.prep),
        cook_minutes: int(f.cook),
        difficulty: f.difficulty,
        instructions: f.steps
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        equipment: f.equipment
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        storage_instructions: f.storage.trim() || null,
        reheating_instructions: f.reheating.trim() || null,
        substitutions: f.substitutions
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => {
            const [ingredient, ...rest] = s.split(":");
            return rest.length
              ? { ingredient: ingredient.trim(), swap: rest.join(":").trim() }
              : { ingredient: "Swap", swap: s };
          }),
        meal_prep_friendly: f.mealPrep,
        ingredients: f.lines.map((l) => ({
          food_id: l.food.id,
          quantity: Number(l.quantity),
          unit: l.unit,
          preparation_note: l.note.trim() || null,
          is_optional: l.optional,
        })),
      });
      if (!result.ok) return void toast.error(result.error);
      toast.success(editing ? "Recipe saved." : "Recipe created.");
      onSaved(f.id);
    });

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <h2 className="text-2xl font-semibold tracking-tight">{editing ? "Edit recipe" : "New recipe"}</h2>

      <Card>
        <CardContent className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-4">
          <div className="col-span-2 space-y-1.5 sm:col-span-4">
            <Label htmlFor="recipe-title">Name</Label>
            <Input
              id="recipe-title"
              className="h-11"
              maxLength={160}
              value={f.title}
              onChange={(e) => set("title", e.target.value)}
              required
            />
          </div>
          <div className="col-span-2 space-y-1.5 sm:col-span-4">
            <Label htmlFor="recipe-description">Description (optional)</Label>
            <Input
              id="recipe-description"
              className="h-11"
              maxLength={1000}
              value={f.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="recipe-servings">Servings</Label>
            <Input
              id="recipe-servings"
              type="number"
              inputMode="decimal"
              min="0.5"
              step="0.5"
              className="h-11"
              value={f.servings}
              onChange={(e) => set("servings", e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="recipe-difficulty">Difficulty</Label>
            <select
              id="recipe-difficulty"
              className={selectClass}
              value={f.difficulty}
              onChange={(e) => set("difficulty", e.target.value as Difficulty)}
            >
              {difficulties.map((d) => (
                <option key={d} value={d}>
                  {d[0].toUpperCase() + d.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="recipe-prep">Prep (min)</Label>
            <Input
              id="recipe-prep"
              type="number"
              inputMode="numeric"
              min="0"
              className="h-11"
              value={f.prep}
              onChange={(e) => set("prep", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="recipe-cook">Cook (min)</Label>
            <Input
              id="recipe-cook"
              type="number"
              inputMode="numeric"
              min="0"
              className="h-11"
              value={f.cook}
              onChange={(e) => set("cook", e.target.value)}
            />
          </div>
          <fieldset className="col-span-2 sm:col-span-4">
            <legend className="mb-1.5 text-sm font-medium">Categories</legend>
            <div className="flex flex-wrap gap-2">
              {recipeCategories.map((c) => {
                const on = f.categories.includes(c);
                return (
                  <Button
                    key={c}
                    type="button"
                    size="sm"
                    variant={on ? "default" : "outline"}
                    className="h-11"
                    aria-pressed={on}
                    onClick={() => set("categories", on ? f.categories.filter((x) => x !== c) : [...f.categories, c])}
                  >
                    {recipeCategoryLabels[c]}
                  </Button>
                );
              })}
            </div>
          </fieldset>
          <div className="col-span-2 space-y-1.5 sm:col-span-3">
            <Label htmlFor="recipe-tags">Tags, separated by commas (optional)</Label>
            <Input id="recipe-tags" className="h-11" value={f.tags} onChange={(e) => set("tags", e.target.value)} />
          </div>
          <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm sm:col-span-1">
            <input
              type="checkbox"
              className="size-5"
              checked={f.mealPrep}
              onChange={(e) => set("mealPrep", e.target.checked)}
            />
            Good for meal prep
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Ingredients
          </CardTitle>
          <CardDescription>Enter raw weights unless the food is listed as cooked.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {f.lines.length > 0 && (
            <ul className="space-y-3">
              {f.lines.map((l, i) => (
                <li key={l.key} className="space-y-2 rounded-xl border p-3" data-testid="ingredient-line">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium">{l.food.name}</span>
                    <span className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11"
                        aria-label={`Move ${l.food.name} up`}
                        disabled={i === 0}
                        onClick={() => moveLine(i, -1)}
                      >
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11"
                        aria-label={`Move ${l.food.name} down`}
                        disabled={i === f.lines.length - 1}
                        onClick={() => moveLine(i, 1)}
                      >
                        <ArrowDown aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11 text-destructive"
                        aria-label={`Remove ${l.food.name}`}
                        onClick={() =>
                          set(
                            "lines",
                            f.lines.filter((x) => x.key !== l.key),
                          )
                        }
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="space-y-1">
                      <Label htmlFor={`qty-${l.key}`} className="text-xs">
                        Amount
                      </Label>
                      <Input
                        id={`qty-${l.key}`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        className="h-11"
                        value={l.quantity}
                        onChange={(e) => setLine(l.key, { quantity: e.target.value })}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`unit-${l.key}`} className="text-xs">
                        Unit
                      </Label>
                      <select
                        id={`unit-${l.key}`}
                        className={selectClass}
                        value={l.unit}
                        onChange={(e) => setLine(l.key, { unit: e.target.value as IngredientUnit })}
                      >
                        <option value="g">g</option>
                        <option value="ml">ml</option>
                        {l.food.each_g && <option value="each">{l.food.each_label ?? "each"}</option>}
                      </select>
                    </div>
                    <div className="col-span-2 space-y-1">
                      <Label htmlFor={`note-${l.key}`} className="text-xs">
                        Note (optional)
                      </Label>
                      <Input
                        id={`note-${l.key}`}
                        className="h-11"
                        maxLength={200}
                        placeholder="diced, to serve…"
                        value={l.note}
                        onChange={(e) => setLine(l.key, { note: e.target.value })}
                      />
                    </div>
                  </div>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={l.optional}
                      onChange={(e) => setLine(l.key, { optional: e.target.checked })}
                    />
                    Optional (not counted in nutrition)
                  </label>
                </li>
              ))}
            </ul>
          )}
          <IngredientSearch
            onPick={(food) =>
              set("lines", [
                ...f.lines,
                {
                  key: crypto.randomUUID(),
                  food,
                  quantity: food.each_g ? "1" : "100",
                  unit: food.each_g ? "each" : "g",
                  note: "",
                  optional: false,
                },
              ])
            }
          />
        </CardContent>
      </Card>

      <Card className="sticky bottom-20 z-10 md:bottom-4">
        <CardContent
          className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm"
          data-testid="form-nutrition"
          aria-live="polite"
        >
          <span className="font-medium">Per serving:</span>
          <span>
            {nut.perServing.energy_kcal === null
              ? "–"
              : formatEnergy(nut.perServing.energy_kcal, p.energy_unit, p.locale)}
          </span>
          <span>{Math.round(nut.perServing.protein_g ?? 0)} g protein</span>
          <span>{Math.round(nut.perServing.carbs_g ?? 0)} g carbs</span>
          <span>{Math.round(nut.perServing.fat_g ?? 0)} g fat</span>
          {nut.incomplete.length > 0 && <span className="text-muted-foreground">Some values missing</span>}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-3 pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="recipe-steps">Method, one step per line</Label>
            <textarea
              id="recipe-steps"
              rows={6}
              className={textareaClass}
              value={f.steps}
              onChange={(e) => set("steps", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="recipe-equipment">Equipment, separated by commas</Label>
            <Input
              id="recipe-equipment"
              className="h-11"
              value={f.equipment}
              onChange={(e) => set("equipment", e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="recipe-storage">Storage</Label>
              <textarea
                id="recipe-storage"
                rows={2}
                className={textareaClass}
                value={f.storage}
                onChange={(e) => set("storage", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="recipe-reheating">Reheating</Label>
              <textarea
                id="recipe-reheating"
                rows={2}
                className={textareaClass}
                value={f.reheating}
                onChange={(e) => set("reheating", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="recipe-subs">Substitutions, one per line as “Ingredient: swap”</Label>
            <textarea
              id="recipe-subs"
              rows={3}
              className={textareaClass}
              value={f.substitutions}
              onChange={(e) => set("substitutions", e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "Saving…" : "Save recipe"}
        </Button>
      </div>
    </form>
  );
}

/** Finds ingredient foods already in the app: built-in ingredients, your foods and foods you've looked up. */
export function IngredientSearch({
  onPick,
  label = "Add an ingredient",
  id = "ingredient-search",
}: {
  onPick: (food: LineFood) => void;
  label?: string;
  id?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LineFood[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const q = query.trim();
    if (q.length < 2) return;
    timer.current = setTimeout(async () => {
      const words = q.split(/\s+/).slice(0, 4);
      let req = getSupabaseBrowserClient()
        .from("foods")
        .select(INGREDIENT_FOOD_COLUMNS)
        .is("deleted_at", null)
        .eq("is_archived", false);
      for (const w of words) req = req.ilike("name", `%${w.replace(/[%_]/g, "")}%`);
      const { data } = await req.order("source").limit(20);
      setResults(((data ?? []) as Record<string, unknown>[]).map(toLineFood));
    }, 250);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [query]);

  const shown = query.trim().length >= 2 ? results : null;

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          id={id}
          type="search"
          className="h-11 pl-9"
          placeholder="Search, for example chicken breast"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {shown && (
        <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border" aria-label="Ingredient results">
          {shown.length === 0 ? (
            <li className="p-3 text-sm text-muted-foreground">
              No match. Add it as a custom food on the Nutrition page first, then search again.
            </li>
          ) : (
            shown.map((food) => (
              <li key={food.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    onPick(food);
                    setQuery("");
                  }}
                >
                  <span>{food.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {food.energy_kcal === null ? "" : `${Math.round(food.energy_kcal)} kcal`} ·{" "}
                    {Math.round(food.protein_g ?? 0)} g protein per 100 g
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
