"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { FileText, Plus, ScanBarcode, Search } from "lucide-react";
import { toast } from "sonner";
import { searchFoodDatabase } from "@/app/(app)/nutrition/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FOOD_COLUMNS, toFoodRow, type FoodRow } from "@/lib/food/types";
import { DiaryView } from "@/components/diary/diary-view";
import { NutritionHistory } from "@/components/nutrition-history/history-view";
import { BarcodeScanner } from "./barcode-scanner";
import { CustomFoodDialog, type CustomFoodMode } from "./custom-food-dialog";
import { FoodDetailDialog } from "./food-detail-dialog";
import { FoodResultRow } from "./food-result-row";

interface SearchState {
  query: string;
  yours: FoodRow[];
  database: FoodRow[];
  notices: string[];
}

/** The nutrition page: the daily diary, history, and the food database with your own foods (§7). */
export function NutritionView() {
  return (
    <Tabs defaultValue="diary" className="gap-5">
      <TabsList className="h-11 w-full sm:w-auto">
        <TabsTrigger value="diary" className="px-6">
          Diary
        </TabsTrigger>
        <TabsTrigger value="history" className="px-6">
          History
        </TabsTrigger>
        <TabsTrigger value="foods" className="px-6">
          Foods
        </TabsTrigger>
      </TabsList>
      <TabsContent value="diary">
        <DiaryView />
      </TabsContent>
      <TabsContent value="history">
        <NutritionHistory />
      </TabsContent>
      <TabsContent value="foods">
        <FoodLibrary />
      </TabsContent>
    </Tabs>
  );
}

/** Food database: search, your own foods and favourites (§7). */
function FoodLibrary() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchState | null>(null);
  const [searching, startSearch] = useTransition();
  const [ownFoods, setOwnFoods] = useState<FoodRow[] | null>(null);
  const [favourites, setFavourites] = useState<FoodRow[] | null>(null);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState<FoodRow | null>(null);
  const [form, setForm] = useState<{
    open: boolean;
    mode: CustomFoodMode;
    editing: FoodRow | null;
    barcode?: string;
  }>({
    open: false,
    mode: "custom",
    editing: null,
  });
  const [scanning, setScanning] = useState(false);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from("foods")
        .select(FOOD_COLUMNS)
        .not("user_id", "is", null)
        .is("deleted_at", null)
        .eq("is_archived", false)
        .order("name"),
      supabase
        .from("food_favourites")
        .select(`created_at, foods(${FOOD_COLUMNS})`)
        .order("created_at", { ascending: false }),
    ]).then(([own, favs]) => {
      if (cancelled) return;
      if (own.error || favs.error) toast.error("Couldn't load your foods. Check your connection and refresh.");
      setOwnFoods((own.data ?? []).map((r) => toFoodRow(r as Record<string, unknown>)));
      setFavourites(
        (favs.data ?? [])
          .map((r) => (r as unknown as { foods: Record<string, unknown> | null }).foods)
          .filter((f): f is Record<string, unknown> => !!f)
          .map(toFoodRow),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    startSearch(async () => {
      const res = await searchFoodDatabase(q);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setResults({ query: q, yours: res.yours, database: res.database, notices: res.notices });
    });
  };

  const favouriteIds = new Set((favourites ?? []).map((f) => f.id));

  return (
    <div className="space-y-5">
      <Tabs defaultValue="search" className="gap-5">
        <TabsList className="h-11 w-full sm:w-auto">
          <TabsTrigger value="search" className="px-4">
            Search
          </TabsTrigger>
          <TabsTrigger value="yours" className="px-4">
            Your foods
          </TabsTrigger>
          <TabsTrigger value="favourites" className="px-4">
            Favourites
          </TabsTrigger>
        </TabsList>

        <TabsContent value="search" className="space-y-5">
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle>Search foods</CardTitle>
              <CardDescription>
                Searches your foods, Open Food Facts (Australian products first) and USDA FoodData Central for generic
                foods. Search by product name or brand.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={search} role="search" className="flex gap-2">
                <label htmlFor="food-search" className="sr-only">
                  Food name or brand
                </label>
                <Input
                  id="food-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="For example: greek yoghurt, Weet-Bix, chicken breast"
                  className="h-11 rounded-xl text-base"
                  maxLength={80}
                  enterKeyHint="search"
                />
                <Button type="submit" className="h-11 rounded-xl" disabled={searching || query.trim().length < 2}>
                  <Search aria-hidden /> {searching ? "Searching…" : "Search"}
                </Button>
              </form>
              <AddFoodButtons
                onAdd={(mode) => setForm({ open: true, mode, editing: null })}
                onScan={() => setScanning(true)}
              />
            </CardContent>
          </Card>

          {results && (
            <div className="space-y-5" aria-live="polite" data-testid="search-results">
              {results.notices.map((n) => (
                <p key={n} role="status" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
                  {n}
                </p>
              ))}
              {results.yours.length > 0 && <ResultCard title="Your foods" foods={results.yours} onOpen={setOpen} />}
              <ResultCard
                title="Food databases"
                foods={results.database}
                onOpen={setOpen}
                empty={`Nothing found for “${results.query}”. Try another name, or create the food yourself.`}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="yours" className="space-y-5">
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle>Your foods</CardTitle>
              <CardDescription>Foods you created or entered from a nutrition label.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <AddFoodButtons onAdd={(mode) => setForm({ open: true, mode, editing: null })} />
              <FoodList foods={ownFoods} onOpen={setOpen} empty="You haven't added any foods yet." />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="favourites">
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle>Favourites</CardTitle>
              <CardDescription>Open any food and tap “Add to favourites”.</CardDescription>
            </CardHeader>
            <CardContent>
              <FoodList foods={favourites} onOpen={setOpen} empty="No favourites yet." />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <FoodDetailDialog
        food={open}
        isFavourite={!!open && favouriteIds.has(open.id)}
        onClose={() => setOpen(null)}
        onChanged={reload}
        onEdit={(food) => {
          setOpen(null);
          setForm({ open: true, mode: "custom", editing: food });
        }}
      />
      <BarcodeScanner
        open={scanning}
        onOpenChange={setScanning}
        onFound={(food) => {
          setScanning(false);
          setOpen(food);
        }}
        onEnterLabel={(barcode) => {
          setScanning(false);
          setForm({ open: true, mode: "nutrition_label", editing: null, barcode });
        }}
      />
      <CustomFoodDialog
        open={form.open}
        mode={form.mode}
        editing={form.editing}
        initialBarcode={form.barcode}
        onOpenChange={(o) => setForm((f) => ({ ...f, open: o }))}
        onSaved={() => {
          reload();
          setResults(null);
        }}
      />
    </div>
  );
}

function AddFoodButtons({ onAdd, onScan }: { onAdd: (mode: CustomFoodMode) => void; onScan?: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {onScan && (
        <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={onScan}>
          <ScanBarcode aria-hidden /> Scan a barcode
        </Button>
      )}
      <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => onAdd("custom")}>
        <Plus aria-hidden /> Create a food
      </Button>
      <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => onAdd("nutrition_label")}>
        <FileText aria-hidden /> Enter a nutrition label
      </Button>
    </div>
  );
}

function ResultCard({
  title,
  foods,
  onOpen,
  empty,
}: {
  title: string;
  foods: FoodRow[];
  onOpen: (f: FoodRow) => void;
  empty?: string;
}) {
  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <FoodList foods={foods} onOpen={onOpen} empty={empty ?? "No results."} label={title} />
      </CardContent>
    </Card>
  );
}

function FoodList({
  foods,
  onOpen,
  empty,
  label,
}: {
  foods: FoodRow[] | null;
  onOpen: (f: FoodRow) => void;
  empty: string;
  label?: string;
}) {
  if (foods === null) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (foods.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="-mx-3 divide-y" aria-label={label}>
      {foods.map((f) => (
        <FoodResultRow key={f.id} food={f} onOpen={onOpen} />
      ))}
    </ul>
  );
}
