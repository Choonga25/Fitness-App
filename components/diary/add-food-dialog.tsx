"use client";

import { useState, useTransition } from "react";
import { ArrowLeft, ScanBarcode, Search } from "lucide-react";
import { toast } from "sonner";
import { logFood, logSavedMeal } from "@/app/(app)/nutrition/diary-actions";
import { findByBarcode, searchFoodDatabase } from "@/app/(app)/nutrition/actions";
import { BarcodeScanner } from "@/components/food/barcode-scanner";
import { CustomFoodDialog } from "@/components/food/custom-food-dialog";
import { FoodBadges } from "@/components/food/food-badges";
import { FoodResultRow } from "@/components/food/food-result-row";
import { NumberField } from "@/components/goals/number-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect } from "@/components/settings/field";
import { usePreferences } from "@/components/providers/preferences-provider";
import { amountFor, frequentFoods, nutrientsForAmount, recentFoods, type EntryUnit } from "@/lib/domain/nutrition";
import { formatEnergy, round } from "@/lib/domain/units";
import { basisUnit } from "@/lib/food/display";
import type { FoodRow } from "@/lib/food/types";
import type { MealCategory } from "@/lib/nutrition/diary";
import type { DiaryData } from "./use-diary-data";

/** Find a food and log an amount of it to a meal (§7). */
export function AddFoodDialog({
  open,
  onOpenChange,
  category,
  date,
  data,
  onLogged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: MealCategory | null;
  date: string;
  data: DiaryData;
  onLogged: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {open && category && (
          <AddFood
            category={category}
            date={date}
            data={data}
            onDone={() => {
              onOpenChange(false);
              onLogged();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddFood({
  category,
  date,
  data,
  onDone,
}: {
  category: MealCategory;
  date: string;
  data: DiaryData;
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<FoodRow | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ yours: FoodRow[]; database: FoodRow[]; notices: string[] } | null>(null);
  const [searching, startSearch] = useTransition();
  const [logging, startLogging] = useTransition();
  const [scanning, setScanning] = useState(false);
  const [labelFor, setLabelFor] = useState<string | null>(null);

  if (picked) {
    const last = data.history.find((h) => h.food_id === picked.id);
    return (
      <AmountStep
        food={picked}
        last={last}
        category={category}
        date={date}
        onBack={() => setPicked(null)}
        onDone={onDone}
      />
    );
  }

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    startSearch(async () => {
      const res = await searchFoodDatabase(query);
      if (!res.ok) toast.error(res.error);
      else setResults(res);
    });
  };

  const logMeal = (savedMealId: string, name: string) =>
    startLogging(async () => {
      const res = await logSavedMeal({ savedMealId, entryDate: date, mealCategoryId: category.id });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${name} added to ${category.name}.`);
        onDone();
      }
    });

  const recent = recentFoods(data.history).map((h) => h.food);
  const frequent = frequentFoods(data.history).map((x) => x.entry.food);

  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>Add to {category.name}</DialogTitle>
        <DialogDescription>Search, or pick from foods you&apos;ve used before.</DialogDescription>
      </DialogHeader>
      <form onSubmit={search} role="search" className="flex gap-2">
        <label htmlFor="add-food-search" className="sr-only">
          Search foods
        </label>
        <Input
          id="add-food-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Food name or brand"
          className="h-11 rounded-xl text-base"
          maxLength={80}
          enterKeyHint="search"
        />
        <Button type="submit" className="h-11 rounded-xl" disabled={searching || query.trim().length < 2}>
          <Search aria-hidden /> {searching ? "Searching…" : "Search"}
        </Button>
      </form>
      <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={() => setScanning(true)}>
        <ScanBarcode aria-hidden /> Scan a barcode
      </Button>
      <BarcodeScanner
        open={scanning}
        onOpenChange={setScanning}
        onFound={(food) => {
          setScanning(false);
          setPicked(food);
        }}
        onEnterLabel={(barcode) => {
          setScanning(false);
          setLabelFor(barcode);
        }}
      />
      <CustomFoodDialog
        open={labelFor !== null}
        mode="nutrition_label"
        editing={null}
        initialBarcode={labelFor ?? undefined}
        onOpenChange={(o) => {
          if (!o) setLabelFor(null);
        }}
        onSaved={() => {
          const code = labelFor;
          setLabelFor(null);
          if (!code) return;
          // The new food is yours now, so the lookup finds it first.
          void findByBarcode(code).then((res) => {
            if (res.status === "found") setPicked(res.food);
          });
        }}
      />

      {results ? (
        <div className="space-y-3" aria-live="polite">
          {results.notices.map((n) => (
            <p key={n} role="status" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
              {n}
            </p>
          ))}
          <PickList
            label="Search results"
            foods={[...results.yours, ...results.database]}
            onPick={setPicked}
            empty="Nothing found. Try another name, or create the food on the Foods tab."
          />
          <Button type="button" variant="ghost" className="h-11" onClick={() => setResults(null)}>
            <ArrowLeft aria-hidden /> Back to your lists
          </Button>
        </div>
      ) : (
        <Tabs defaultValue="recent" className="gap-3">
          <TabsList className="h-11 w-full overflow-x-auto">
            <TabsTrigger value="recent">Recent</TabsTrigger>
            <TabsTrigger value="frequent">Frequent</TabsTrigger>
            <TabsTrigger value="favourites">Favourites</TabsTrigger>
            <TabsTrigger value="yours">Yours</TabsTrigger>
            <TabsTrigger value="meals">Meals</TabsTrigger>
          </TabsList>
          <TabsContent value="recent">
            <PickList label="Recent foods" foods={recent} onPick={setPicked} empty="Foods you log will appear here." />
          </TabsContent>
          <TabsContent value="frequent">
            <PickList
              label="Frequent foods"
              foods={frequent}
              onPick={setPicked}
              empty="Foods you log more than once in 90 days appear here."
            />
          </TabsContent>
          <TabsContent value="favourites">
            <PickList label="Favourite foods" foods={data.favourites} onPick={setPicked} empty="No favourites yet." />
          </TabsContent>
          <TabsContent value="yours">
            <PickList
              label="Your foods"
              foods={data.ownFoods}
              onPick={setPicked}
              empty="Create foods or enter labels on the Foods tab."
            />
          </TabsContent>
          <TabsContent value="meals">
            {data.savedMeals.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Save a meal from the diary&apos;s meal menu to reuse it here.
              </p>
            ) : (
              <ul className="divide-y" aria-label="Saved meals">
                {data.savedMeals.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      <span className="block font-medium">{m.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {m.itemCount} {m.itemCount === 1 ? "food" : "foods"}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 rounded-xl"
                      disabled={logging}
                      onClick={() => logMeal(m.id, m.name)}
                    >
                      Add meal
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function PickList({
  label,
  foods,
  onPick,
  empty,
}: {
  label: string;
  foods: FoodRow[];
  onPick: (f: FoodRow) => void;
  empty: string;
}) {
  if (foods.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="-mx-3 divide-y" aria-label={label}>
      {foods.map((f) => (
        <FoodResultRow key={f.id} food={f} onOpen={onPick} />
      ))}
    </ul>
  );
}

function AmountStep({
  food,
  last,
  category,
  date,
  onBack,
  onDone,
}: {
  food: FoodRow;
  last?: { quantity: number; unit: string };
  category: MealCategory;
  date: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const { preferences: p } = usePreferences();
  const base = basisUnit(food);
  const lastUsable = last && (last.unit === base || (last.unit === "serving" && food.serving_size));
  const [unit, setUnit] = useState<EntryUnit>(
    lastUsable ? (last!.unit as EntryUnit) : food.serving_size ? "serving" : base,
  );
  const [quantity, setQuantity] = useState(lastUsable ? String(last!.quantity) : food.serving_size ? "1" : "100");
  const [pending, startTransition] = useTransition();

  const amount = amountFor(Number(quantity), unit, food);
  const preview = amount === null ? null : nutrientsForAmount(food, amount);
  const show = (v: number | null | undefined, u = "g") => (v == null ? "not listed" : `${round(v, 1)} ${u}`);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await logFood({
        entryDate: date,
        mealCategoryId: category.id,
        foodId: food.id,
        quantity: Number(quantity),
        unit,
      });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${food.name} added to ${category.name}.`);
        onDone();
      }
    });
  };

  return (
    <form onSubmit={add} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{food.name}</DialogTitle>
        <DialogDescription>{food.brand ?? `Adding to ${category.name}`}</DialogDescription>
      </DialogHeader>
      <FoodBadges food={food} />
      {food.raw_or_cooked === "raw" && (
        <p className="text-sm text-muted-foreground">These values are for the raw weight. Weigh it before cooking.</p>
      )}
      {food.raw_or_cooked === "cooked" && (
        <p className="text-sm text-muted-foreground">These values are for the cooked weight. Weigh it after cooking.</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <NumberField id="log-quantity" label="Amount" value={quantity} onChange={setQuantity} step="any" />
        <div className="space-y-1.5">
          <label htmlFor="log-unit" className="text-sm font-medium">
            Unit
          </label>
          <div className="[&_select]:h-11 [&_select]:w-full [&_select]:min-w-0 [&_select]:text-base">
            <NativeSelect
              id="log-unit"
              value={unit}
              onChange={(v) => setUnit(v as EntryUnit)}
              options={[
                { value: base, label: base === "g" ? "grams (g)" : "millilitres (ml)" },
                ...(food.serving_size
                  ? [
                      {
                        value: "serving",
                        label: `servings (${food.serving_label ?? `${round(food.serving_size, 1)} ${base}`})`,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
      </div>
      <div className="rounded-xl bg-muted/50 p-3 text-sm" aria-live="polite" data-testid="log-preview">
        {preview ? (
          <>
            <p className="font-semibold">
              {preview.energy_kcal === null ? "Energy not listed" : formatEnergy(preview.energy_kcal, p.energy_unit)}
              <span className="font-normal text-muted-foreground">
                {" "}
                for {round(amount!, 1)} {base}
              </span>
            </p>
            <p className="text-muted-foreground tabular-nums">
              Protein {show(preview.protein_g)} · Carbohydrates {show(preview.carbs_g)} · Fat {show(preview.fat_g)}
            </p>
          </>
        ) : (
          <p className="text-muted-foreground">Enter an amount.</p>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={onBack}>
          <ArrowLeft aria-hidden /> Back
        </Button>
        <Button type="submit" className="h-11 flex-1 rounded-xl" disabled={pending || !preview}>
          {pending ? "Adding…" : `Add to ${category.name}`}
        </Button>
      </div>
    </form>
  );
}
