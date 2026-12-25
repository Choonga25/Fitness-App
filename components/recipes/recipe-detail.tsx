"use client";

import { useEffect, useState, useTransition } from "react";
import { ArrowLeft, Copy, Heart, Minus, NotebookPen, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { copyRecipe, deleteRecipe, logRecipe, setRecipeFavourite } from "@/app/(app)/recipes/actions";
import { RecipeCostCard } from "@/components/prices/recipe-cost-card";
import { usePrices } from "@/components/prices/use-prices";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { todayIn } from "@/lib/domain/dates";
import { recipeCategoryLabels, recipeNutrition, scaleLines } from "@/lib/domain/recipes";
import { formatEnergy } from "@/lib/domain/units";
import type { RecipeLineRow } from "@/lib/recipes/data";
import { allergenLabels, type Allergen } from "@/lib/starter/ingredients";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { DataCredit, selectClass } from "./recipes-view";
import { useRecipe } from "./use-recipes";

const FRACTIONS: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾" };

function amountText(n: number) {
  const whole = Math.floor(n);
  const frac = Math.round((n - whole) * 100) / 100;
  if (FRACTIONS[String(frac)]) return `${whole ? whole : ""}${FRACTIONS[String(frac)]}`;
  return String(Math.round(n * 10) / 10);
}

/** "200 g", "300 ml", "2 eggs", "½ banana". */
export function quantityText(line: Pick<RecipeLineRow, "quantity" | "unit" | "food">) {
  if (line.unit === "each") {
    const label = line.food.each_label ?? "item";
    return `${amountText(line.quantity)} ${line.quantity > 1 ? `${label}s` : label}`;
  }
  return `${Math.round(line.quantity * 10) / 10} ${line.unit}`;
}

export function RecipeDetail({
  recipeId,
  userId,
  favourite,
  onBack,
  onEdit,
  onOpen,
  onChanged,
}: {
  recipeId: string;
  userId: string | null;
  favourite: boolean;
  onBack: () => void;
  onEdit: (id: string) => void;
  onOpen: (id: string) => void;
  onChanged: () => void;
}) {
  const { data } = useRecipe(recipeId);
  const { preferences: p } = usePreferences();
  const [servings, setServings] = useState<number | null>(null);
  const [fav, setFav] = useState(favourite);
  const [logging, setLogging] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();
  const { data: prices, priceFor } = usePrices();

  if (!data) return <Skeleton className="h-96 w-full rounded-2xl" />;
  const r = data.recipe;
  if (!r)
    return (
      <Card>
        <CardContent className="space-y-3 py-8 text-center text-sm">
          <p>That recipe is no longer available.</p>
          <Button variant="outline" className="h-11" onClick={onBack}>
            Back to recipes
          </Button>
        </CardContent>
      </Card>
    );

  const mine = !!userId && r.user_id === userId;
  const shownServings = servings ?? r.servings;
  const lines = scaleLines(data.lines, r.servings, shownServings);
  const nut = recipeNutrition(
    data.lines.map((l) => ({ food: l.food, quantity: l.quantity, unit: l.unit, optional: l.is_optional })),
    r.servings,
  );
  const per = nut.perServing;
  const minutes = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0);
  const step = r.servings >= 4 ? 1 : 0.5;

  const toggleFavourite = () =>
    start(async () => {
      const result = await setRecipeFavourite(r.id, !fav);
      if (!result.ok) return void toast.error(result.error);
      setFav(!fav);
      onChanged();
    });

  const copy = () =>
    start(async () => {
      const result = await copyRecipe(r.id);
      if (!result.ok || !result.id) return void toast.error(result.ok ? "Couldn't copy the recipe." : result.error);
      toast.success("Copied to your recipes. You can edit your copy.");
      onChanged();
      onEdit(result.id);
    });

  const remove = () =>
    start(async () => {
      const result = await deleteRecipe(r.id);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Recipe deleted.");
      onChanged();
      onBack();
    });

  return (
    <article className="space-y-5" aria-labelledby="recipe-title">
      <Button variant="ghost" className="h-11 -ml-3" onClick={onBack}>
        <ArrowLeft aria-hidden /> All recipes
      </Button>

      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="recipe-title" className="text-2xl font-semibold tracking-tight">
            {r.title}
          </h2>
          <Button variant="outline" className="h-11" aria-pressed={fav} onClick={toggleFavourite} disabled={pending}>
            <Heart aria-hidden className={fav ? "fill-current text-[var(--nutrition)]" : ""} />
            {fav ? "Favourite" : "Add to favourites"}
          </Button>
        </div>
        {r.description && <p className="text-muted-foreground">{r.description}</p>}
        <div className="flex flex-wrap gap-1.5">
          {r.categories.map((c) => (
            <Badge key={c} variant="secondary">
              {recipeCategoryLabels[c] ?? c}
            </Badge>
          ))}
          {r.is_vegetarian && <Badge variant="outline">Vegetarian</Badge>}
          {r.meal_prep_friendly && <Badge variant="outline">Good for meal prep</Badge>}
          {mine && <Badge variant="outline">Your recipe</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          Prep {r.prep_minutes ?? 0} min · Cook {r.cook_minutes ?? 0} min · {minutes} min total ·{" "}
          {r.difficulty === "easy" ? "Easy" : r.difficulty === "medium" ? "Medium" : "Hard"}
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        <Button className="h-11" onClick={() => setLogging(true)}>
          <NotebookPen aria-hidden /> Log to diary
        </Button>
        {mine ? (
          <>
            <Button variant="outline" className="h-11" onClick={() => onEdit(r.id)}>
              <Pencil aria-hidden /> Edit
            </Button>
            <Button variant="outline" className="h-11 text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 aria-hidden /> Delete
            </Button>
          </>
        ) : null}
        <Button variant="outline" className="h-11" onClick={copy} disabled={pending}>
          <Copy aria-hidden /> {mine ? "Duplicate" : "Copy and edit"}
        </Button>
        {r.based_on_id && (
          <Button variant="ghost" className="h-11" onClick={() => onOpen(r.based_on_id!)}>
            See the original
          </Button>
        )}
      </div>

      {confirmDelete && (
        <div className="space-y-3 rounded-xl border border-destructive/40 p-3" role="alert">
          <p className="text-sm">Delete this recipe? Meals you&apos;ve already logged keep their nutrition.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-11" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
            <Button variant="destructive" className="h-11" onClick={remove} disabled={pending}>
              Delete recipe
            </Button>
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Nutrition per serving
          </CardTitle>
          <CardDescription>
            Calculated from the ingredients below. Makes {r.servings} {r.servings === 1 ? "serving" : "servings"}
            {nut.totalGrams ? `, about ${Math.round(nut.totalGrams / r.servings)} g each before cooking` : ""}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-3 gap-3 sm:grid-cols-6" data-testid="recipe-nutrition">
            {[
              ["Energy", per.energy_kcal === null ? "–" : formatEnergy(per.energy_kcal, p.energy_unit, p.locale)],
              ["Protein", `${Math.round(per.protein_g ?? 0)} g`],
              ["Carbs", `${Math.round(per.carbs_g ?? 0)} g`],
              ["Fat", `${Math.round(per.fat_g ?? 0)} g`],
              ["Fibre", `${Math.round(per.fibre_g ?? 0)} g`],
              ["Sodium", `${Math.round(per.sodium_mg ?? 0)} mg`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-muted/50 p-2 text-center">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-semibold tabular-nums" data-testid={`nutrition-${label.toLowerCase()}`}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          {(nut.incomplete.length > 0 || nut.unconverted.length > 0) && (
            <p className="mt-3 text-sm text-muted-foreground">
              Some ingredients are missing values, so these totals may read low.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[2fr_3fr]">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Ingredients
            </CardTitle>
            <CardDescription>Weights are raw unless marked cooked.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium" id="servings-label">
                Servings
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                aria-label="Fewer servings"
                disabled={shownServings <= step}
                onClick={() => setServings(Math.max(step, shownServings - step))}
              >
                <Minus aria-hidden />
              </Button>
              <output
                aria-labelledby="servings-label"
                className="min-w-8 text-center font-semibold tabular-nums"
                data-testid="servings"
              >
                {shownServings}
              </output>
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                aria-label="More servings"
                onClick={() => setServings(shownServings + step)}
              >
                <Plus aria-hidden />
              </Button>
            </div>
            <ul className="divide-y text-sm" data-testid="recipe-ingredients">
              {lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-3 py-2">
                  <span>
                    {l.food.name}
                    {l.preparation_note ? <span className="text-muted-foreground">, {l.preparation_note}</span> : null}
                    {l.food.raw_or_cooked === "cooked" ? (
                      <span className="text-muted-foreground"> (cooked)</span>
                    ) : null}
                    {l.is_optional ? <span className="text-muted-foreground"> (optional)</span> : null}
                  </span>
                  <span className="shrink-0 tabular-nums">{quantityText(l)}</span>
                </li>
              ))}
            </ul>
            {r.allergens.length > 0 && (
              <p className="rounded-xl bg-muted/50 p-3 text-sm" data-testid="recipe-allergens">
                <span className="font-medium">Contains: </span>
                {r.allergens.map((a) => allergenLabels[a as Allergen] ?? a).join(", ")}. Check product labels, as brands
                differ.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Method
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <ol className="list-decimal space-y-2 pl-5">
              {r.instructions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            {r.equipment.length > 0 && (
              <section>
                <h3 className="font-medium">Equipment</h3>
                <p className="text-muted-foreground">{r.equipment.join(", ")}</p>
              </section>
            )}
            {r.storage_instructions && (
              <section>
                <h3 className="font-medium">Storage</h3>
                <p className="text-muted-foreground">{r.storage_instructions}</p>
              </section>
            )}
            {r.reheating_instructions && (
              <section>
                <h3 className="font-medium">Reheating</h3>
                <p className="text-muted-foreground">{r.reheating_instructions}</p>
              </section>
            )}
            {r.substitutions.length > 0 && (
              <section>
                <h3 className="font-medium">Substitutions</h3>
                <ul className="space-y-1 text-muted-foreground">
                  {r.substitutions.map((s, i) => (
                    <li key={i}>
                      <span className="text-foreground">{s.ingredient}:</span> {s.swap}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </CardContent>
        </Card>
      </div>

      <RecipeCostCard
        lines={lines.map((l) => ({ food: l.food, quantity: l.quantity, unit: l.unit, optional: l.is_optional }))}
        servings={shownServings}
        priceFor={priceFor}
        loading={!prices}
      />
      {!mine && <DataCredit />}

      <LogRecipeDialog
        open={logging}
        onOpenChange={setLogging}
        recipeId={r.id}
        title={r.title}
        defaultServings={1}
        kcalPerServing={per.energy_kcal}
        proteinPerServing={per.protein_g}
        timezone={p.timezone}
      />
    </article>
  );
}

function LogRecipeDialog({
  open,
  onOpenChange,
  recipeId,
  title,
  defaultServings,
  kcalPerServing,
  proteinPerServing,
  timezone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  recipeId: string;
  title: string;
  defaultServings: number;
  kcalPerServing: number | null;
  proteinPerServing: number | null;
  timezone: string;
}) {
  const { preferences: p } = usePreferences();
  const [meals, setMeals] = useState<{ id: string; name: string }[] | null>(null);
  const [servings, setServings] = useState(String(defaultServings));
  const [date, setDate] = useState(() => todayIn(timezone));
  const [meal, setMeal] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open || meals) return;
    getSupabaseBrowserClient()
      .from("meal_categories")
      .select("id, name")
      .is("deleted_at", null)
      .order("sort_order")
      .then(({ data }) => {
        const list = (data ?? []) as { id: string; name: string }[];
        setMeals(list);
        setMeal((m) => m || list[0]?.id || "");
      });
  }, [open, meals]);

  const n = Number(servings);
  const save = () =>
    start(async () => {
      const result = await logRecipe({ recipeId, servings: n, entryDate: date, mealCategoryId: meal });
      if (!result.ok) return void toast.error(result.error);
      toast.success(`Added ${title} to your diary.`);
      onOpenChange(false);
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log to diary</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="log-servings">Servings eaten</Label>
              <Input
                id="log-servings"
                type="number"
                inputMode="decimal"
                min="0.25"
                step="0.25"
                className="h-11"
                value={servings}
                onChange={(e) => setServings(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="log-date">Date</Label>
              <Input
                id="log-date"
                type="date"
                className="h-11"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="log-meal">Meal</Label>
              <select
                id="log-meal"
                className={selectClass}
                value={meal}
                onChange={(e) => setMeal(e.target.value)}
                required
              >
                {(meals ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {n > 0 && kcalPerServing !== null && (
            <p className="text-sm text-muted-foreground" data-testid="log-preview">
              {formatEnergy(kcalPerServing * n, p.energy_unit, p.locale)} and {Math.round((proteinPerServing ?? 0) * n)}{" "}
              g protein.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" className="h-11" disabled={pending || !(n > 0) || !meal}>
              Add to diary
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
