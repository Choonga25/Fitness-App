"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Clock, Heart, Plus, Search, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  defaultRecipeFilters,
  filterRecipes,
  recipeCategories,
  recipeCategoryLabels,
  type RecipeCategory,
  type RecipeFilters,
} from "@/lib/domain/recipes";
import { allergenLabels, allergens } from "@/lib/starter/ingredients";
import { RecipeDetail } from "./recipe-detail";
import { RecipeForm } from "./recipe-form";
import { useRecipeList } from "./use-recipes";

export const selectClass =
  "h-11 w-full rounded-xl border bg-card px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** The recipe library: list, detail and editor share one page so the back button works (§10). */
export function RecipesView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { data, reload } = useRecipeList();
  const recipeId = params.get("recipe");
  const editId = params.get("edit");

  const go = (next: Record<string, string | null>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    const s = q.toString();
    router.push(s ? `${pathname}?${s}` : pathname, { scroll: true });
  };

  if (editId)
    return (
      <RecipeForm
        recipeId={editId === "new" ? null : editId}
        onCancel={() => (editId === "new" ? go({}) : go({ recipe: editId }))}
        onSaved={(id) => {
          reload();
          go({ recipe: id });
        }}
      />
    );
  if (recipeId)
    return (
      <RecipeDetail
        recipeId={recipeId}
        userId={data?.userId ?? null}
        favourite={data?.recipes.find((r) => r.id === recipeId)?.favourite ?? false}
        onBack={() => go({})}
        onEdit={(id) => go({ edit: id })}
        onOpen={(id) => go({ recipe: id })}
        onChanged={reload}
      />
    );
  if (!data) return <Skeleton className="h-96 w-full rounded-2xl" />;
  return <RecipeList data={data} onOpen={(id) => go({ recipe: id })} onNew={() => go({ edit: "new" })} />;
}

function RecipeList({
  data,
  onOpen,
  onNew,
}: {
  data: NonNullable<ReturnType<typeof useRecipeList>["data"]>;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [f, setF] = useState<RecipeFilters>(defaultRecipeFilters);
  const [showFilters, setShowFilters] = useState(false);
  const set = <K extends keyof RecipeFilters>(k: K, v: RecipeFilters[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const shown = useMemo(() => {
    const byId = new Map(data.recipes.map((r) => [r.id, r]));
    return filterRecipes(data.recipes, f).map((s) => byId.get(s.id)!);
  }, [data.recipes, f]);
  const active =
    (f.maxMinutes !== null ? 1 : 0) +
    (f.minProtein !== null ? 1 : 0) +
    (f.maxKcal !== null ? 1 : 0) +
    f.excludeAllergens.length +
    (f.vegetarian ? 1 : 0) +
    (f.mealPrepOnly ? 1 : 0);
  const numberOrNull = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? null : Number(s));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            className="h-11 pl-9"
            placeholder="Search recipes or ingredients"
            aria-label="Search recipes"
            value={f.search}
            onChange={(e) => set("search", e.target.value)}
          />
        </div>
        <Button className="h-11" onClick={onNew}>
          <Plus aria-hidden /> New recipe
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <Label htmlFor="recipe-category" className="sr-only">
            Category
          </Label>
          <select
            id="recipe-category"
            className={selectClass}
            value={f.category}
            onChange={(e) => set("category", e.target.value as RecipeCategory | "all")}
          >
            <option value="all">All categories</option>
            {recipeCategories.map((c) => (
              <option key={c} value={c}>
                {recipeCategoryLabels[c]}
              </option>
            ))}
          </select>
        </div>
        <Button
          variant={f.favouritesOnly ? "default" : "outline"}
          className="h-11"
          aria-pressed={f.favouritesOnly}
          onClick={() => set("favouritesOnly", !f.favouritesOnly)}
        >
          <Heart aria-hidden className={f.favouritesOnly ? "fill-current" : ""} /> Favourites
        </Button>
        <Button
          variant="outline"
          className="h-11"
          aria-expanded={showFilters}
          aria-controls="recipe-filters"
          onClick={() => setShowFilters((s) => !s)}
        >
          <SlidersHorizontal aria-hidden /> Filters{active ? ` (${active})` : ""}
        </Button>
      </div>

      {showFilters && (
        <Card id="recipe-filters">
          <CardContent className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="filter-time">Max total time (min)</Label>
              <Input
                id="filter-time"
                type="number"
                inputMode="numeric"
                min="0"
                className="h-11"
                value={f.maxMinutes ?? ""}
                onChange={(e) => set("maxMinutes", numberOrNull(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-protein">Min protein per serving (g)</Label>
              <Input
                id="filter-protein"
                type="number"
                inputMode="numeric"
                min="0"
                className="h-11"
                value={f.minProtein ?? ""}
                onChange={(e) => set("minProtein", numberOrNull(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-kcal">Max kcal per serving</Label>
              <Input
                id="filter-kcal"
                type="number"
                inputMode="numeric"
                min="0"
                className="h-11"
                value={f.maxKcal ?? ""}
                onChange={(e) => set("maxKcal", numberOrNull(e.target.value))}
              />
            </div>
            <fieldset className="col-span-2 sm:col-span-3">
              <legend className="mb-1.5 text-sm font-medium">Leave out recipes containing</legend>
              <div className="flex flex-wrap gap-2">
                {allergens.map((a) => {
                  const on = f.excludeAllergens.includes(a);
                  return (
                    <Button
                      key={a}
                      type="button"
                      size="sm"
                      variant={on ? "default" : "outline"}
                      className="h-11"
                      aria-pressed={on}
                      onClick={() =>
                        set(
                          "excludeAllergens",
                          on ? f.excludeAllergens.filter((x) => x !== a) : [...f.excludeAllergens, a],
                        )
                      }
                    >
                      {allergenLabels[a]}
                    </Button>
                  );
                })}
              </div>
            </fieldset>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5"
                checked={f.vegetarian}
                onChange={(e) => set("vegetarian", e.target.checked)}
              />
              Vegetarian only
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5"
                checked={f.mealPrepOnly}
                onChange={(e) => set("mealPrepOnly", e.target.checked)}
              />
              Good for meal prep
            </label>
            <Button
              variant="ghost"
              className="h-11"
              onClick={() => setF({ ...defaultRecipeFilters, search: f.search })}
            >
              Clear filters
            </Button>
          </CardContent>
        </Card>
      )}

      <p className="text-sm text-muted-foreground" aria-live="polite" data-testid="recipe-count">
        {shown.length === 1 ? "1 recipe" : `${shown.length} recipes`}
      </p>

      {shown.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No recipes match. Try fewer filters or a different search.
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((r) => {
            const minutes = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0);
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  className="flex h-full w-full flex-col gap-2 rounded-2xl border bg-card p-4 text-left shadow-xs outline-none hover:border-[var(--nutrition)] focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  data-testid="recipe-card"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-medium">{r.title}</span>
                    {r.favourite && (
                      <Heart className="size-4 shrink-0 fill-current text-[var(--nutrition)]" aria-label="Favourite" />
                    )}
                  </span>
                  {r.description && <span className="line-clamp-2 text-sm text-muted-foreground">{r.description}</span>}
                  <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="font-medium">{Math.round(r.protein_g_per_serving ?? 0)} g protein</span>
                    <span>{Math.round(r.energy_kcal_per_serving ?? 0)} kcal</span>
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Clock className="size-3.5" aria-hidden /> {minutes} min
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {r.mine && <Badge variant="secondary">Yours</Badge>}
                    {r.vegetarian && <Badge variant="outline">Vegetarian</Badge>}
                    {r.meal_prep_friendly && <Badge variant="outline">Meal prep</Badge>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <DataCredit />
    </div>
  );
}

/** Credit and limitation statement the AFCD licence asks for. */
export function DataCredit() {
  return (
    <p className="text-xs text-muted-foreground" data-testid="afcd-credit">
      Ingredient nutrition comes from the{" "}
      <a
        className="underline underline-offset-2"
        href="https://www.foodstandards.gov.au/science-data/food-nutrient-databases/afcd"
        target="_blank"
        rel="noreferrer"
      >
        Australian Food Composition Database, Release 3
      </a>{" "}
      by Food Standards Australia New Zealand, used under{" "}
      <a
        className="underline underline-offset-2"
        href="https://creativecommons.org/licenses/by-sa/3.0/au/"
        target="_blank"
        rel="noreferrer"
      >
        CC BY-SA 3.0 AU
      </a>
      . GetJacked selected and combined these values into recipes; FSANZ doesn&apos;t endorse this app. The data is
      Australian and may not suit other countries. Values are averages for generic foods, so brands and cooking will
      differ.
    </p>
  );
}
