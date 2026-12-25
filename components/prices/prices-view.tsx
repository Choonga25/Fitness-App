"use client";

import { useMemo, useState, useTransition } from "react";
import { ExternalLink, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deletePrice, savePreferredSupermarkets, savePrice } from "@/app/(app)/shopping-list/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { IngredientSearch } from "@/components/recipes/recipe-form";
import { selectClass } from "@/components/recipes/recipes-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  choosePrice,
  compareSupermarkets,
  formatAud,
  packLabel,
  priceSources,
  unitPrice,
  unitPriceLabel,
  type PackUnit,
  type PriceOption,
  type PriceSource,
} from "@/lib/domain/costs";
import { formatDate, todayIn } from "@/lib/domain/dates";
import { searchUrl, type Supermarket } from "@/lib/prices/data";
import { shoppingCategories, shoppingCategoryLabels } from "@/lib/starter/ingredients";
import { usePrices, type PriceData } from "./use-prices";

interface FoodRow {
  foodId: string;
  name: string;
  category: string;
}

/** Grocery price table: what each ingredient costs, where the price came from, and your supermarkets (§11). */
export function PricesView() {
  const { data, reload } = usePrices();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState<FoodRow | null>(null);

  const foods = useMemo(() => {
    const map = new Map<string, FoodRow>();
    for (const p of data?.products ?? [])
      if (p.food_id && p.food && !map.has(p.food_id))
        map.set(p.food_id, { foodId: p.food_id, name: p.food.name, category: p.shopping_category });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  if (!data) return <Skeleton className="h-96 w-full rounded-2xl" />;

  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = foods.filter(
    (f) => (!category || f.category === category) && words.every((w) => f.name.toLowerCase().includes(w)),
  );

  return (
    <div className="space-y-4">
      <EstimateNote />
      <PreferredStores data={data} onSaved={reload} />

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Ingredient prices
          </CardTitle>
          <CardDescription>Tap an ingredient to record the price you paid or saw.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Search prices"
              placeholder="Search ingredients"
              className="h-11 pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Aisle"
            className={selectClass}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All aisles</option>
            {shoppingCategories.map((c) => (
              <option key={c} value={c}>
                {shoppingCategoryLabels[c]}
              </option>
            ))}
          </select>
          <p className="text-sm text-muted-foreground" data-testid="price-count">
            {shown.length} {shown.length === 1 ? "ingredient" : "ingredients"}
          </p>
          <ul className="divide-y rounded-xl border">
            {shown.map((f) => (
              <PriceRow key={f.foodId} food={f} data={data} onOpen={() => setEditing(f)} />
            ))}
          </ul>
          <IngredientSearch
            id="price-food-search"
            label="Add a price for another food"
            onPick={(food) =>
              setEditing({ foodId: food.id, name: food.name, category: food.shopping_category ?? "other" })
            }
          />
        </CardContent>
      </Card>

      {editing && (
        <PriceDialog
          key={editing.foodId}
          food={editing}
          data={data}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}
    </div>
  );
}

export function EstimateNote() {
  return (
    <p className="rounded-xl border bg-muted/40 p-3 text-sm text-muted-foreground" data-testid="estimate-note">
      All prices are estimates. Coles, Woolworths and Aldi don&apos;t offer a free, authorised price feed, so GetJacked
      never shows live prices. Starter prices are rough typical prices that haven&apos;t been checked. Replace them with
      prices from your receipts, shelf labels or the supermarket website.
    </p>
  );
}

/** "Starter estimate, not checked · 25/12/2026" or "Coles · Receipt · 20/12/2026". */
export function PriceSourceText({ option }: { option: PriceOption }) {
  const { preferences: p } = usePreferences();
  const date = formatDate(option.recordedOn, p.date_format);
  return (
    <span>
      {option.mine ? `${option.supermarketName} · ${option.source}` : option.source} · {date}
    </span>
  );
}

function PriceRow({ food, data, onOpen }: { food: FoodRow; data: PriceData; onOpen: () => void }) {
  const options = data.options.get(food.foodId) ?? [];
  const chosen = choosePrice(options, data.preferred);
  const compare = compareSupermarkets(options);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-11 w-full items-start justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted"
        data-testid="price-row"
      >
        <span className="min-w-0">
          <span className="block text-sm font-medium">{food.name}</span>
          {chosen && (
            <span className="block text-xs text-muted-foreground">
              <PriceSourceText option={chosen} />
            </span>
          )}
          {compare.length > 0 && (
            <span className="block text-xs text-muted-foreground">
              Cheapest: {compare[0].supermarketName} ({compare.length} stores)
            </span>
          )}
        </span>
        {chosen ? (
          <span className="shrink-0 text-right">
            <span className="block text-sm font-semibold tabular-nums">{formatAud(chosen.priceAud)}</span>
            <span className="block text-xs text-muted-foreground tabular-nums">
              {packLabel(chosen.packSize, chosen.packUnit)} · {unitText(chosen)}
            </span>
          </span>
        ) : (
          <span className="shrink-0 text-xs text-muted-foreground">Add a price</span>
        )}
      </button>
    </li>
  );
}

function unitText(o: Pick<PriceOption, "priceAud" | "packSize" | "packUnit">) {
  const up = unitPrice(o.priceAud, o.packSize, o.packUnit);
  return `${formatAud(up.aud)} ${unitPriceLabel[up.basis]}`;
}

function PreferredStores({ data, onSaved }: { data: PriceData; onSaved: () => void }) {
  const [order, setOrder] = useState<string[]>(data.preferred);
  const [pending, start] = useTransition();
  const toggle = (id: string) => {
    const next = order.includes(id) ? order.filter((x) => x !== id) : [...order, id];
    setOrder(next);
    start(async () => {
      const result = await savePreferredSupermarkets(next);
      if (!result.ok) {
        setOrder(order);
        return void toast.error(result.error);
      }
      toast.success("Supermarkets saved.");
      onSaved();
    });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Your supermarkets
        </CardTitle>
        <CardDescription>
          Tap in order of preference. Your prices from your first choice are used first.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {data.stores.map((s) => {
          const i = order.indexOf(s.id);
          return (
            <Button
              key={s.id}
              type="button"
              variant={i >= 0 ? "default" : "outline"}
              className="h-11"
              aria-pressed={i >= 0}
              disabled={pending}
              onClick={() => toggle(s.id)}
            >
              {i >= 0 && <span className="tabular-nums">{i + 1}.</span>}
              {s.name}
            </Button>
          );
        })}
      </CardContent>
    </Card>
  );
}

function PriceDialog({
  food,
  data,
  onClose,
  onSaved,
}: {
  food: FoodRow;
  data: PriceData;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { preferences: p } = usePreferences();
  const options = data.options.get(food.foodId) ?? [];
  const chosen = choosePrice(options, data.preferred);
  const compare = compareSupermarkets(options);
  const mine = data.products.filter((x) => x.food_id === food.foodId && x.user_id === data.userId);
  const stores = data.stores;
  const firstStore = data.preferred.find((id) => stores.some((s) => s.id === id)) ?? stores[0]?.id ?? "";

  const [store, setStore] = useState(firstStore);
  const [product, setProduct] = useState(chosen?.productName ?? food.name);
  const [size, setSize] = useState(chosen ? String(chosen.packSize) : "");
  const [unit, setUnit] = useState<PackUnit>(chosen?.packUnit ?? "g");
  const [price, setPrice] = useState("");
  const [source, setSource] = useState<PriceSource>("Receipt");
  const [date, setDate] = useState(() => todayIn(p.timezone));
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const result = await savePrice({
        foodId: food.foodId,
        supermarketId: store,
        productName: product,
        packSize: Number(size),
        packUnit: unit,
        priceAud: Number(price),
        source,
        recordedOn: date,
      });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Price saved.");
      onSaved();
      onClose();
    });

  const remove = (id: string) =>
    start(async () => {
      const result = await deletePrice(id);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Price removed.");
      onSaved();
    });

  const storeById = new Map<string, Supermarket>(data.supermarkets.map((s) => [s.id, s]));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{food.name}</DialogTitle>
          <DialogDescription>
            {chosen
              ? `Using ${formatAud(chosen.priceAud)} for ${packLabel(chosen.packSize, chosen.packUnit)} (estimate).`
              : "No price yet."}
          </DialogDescription>
        </DialogHeader>

        {chosen && (
          <p className="text-xs text-muted-foreground" data-testid="dialog-source">
            {chosen.productName} · <PriceSourceText option={chosen} />
          </p>
        )}

        {compare.length > 0 && (
          <section aria-label="Supermarket comparison" className="space-y-1">
            <h3 className="text-sm font-medium">Compare supermarkets</h3>
            <ul className="divide-y rounded-xl border text-sm" data-testid="compare">
              {compare.map((c) => (
                <li key={c.supermarketId} className="flex justify-between gap-2 px-3 py-2">
                  <span>{c.supermarketName}</span>
                  <span className="tabular-nums">{unitText(c.option)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-wrap gap-2">
          {stores.map((s) => {
            const url = searchUrl(s, food.name);
            return url ? (
              <a
                key={s.id}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border px-3 text-sm hover:bg-muted"
              >
                Search {s.name} <ExternalLink className="size-3.5" aria-hidden />
              </a>
            ) : null;
          })}
        </div>

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <h3 className="text-sm font-medium">Record a price</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="price-store">Supermarket</Label>
              <select id="price-store" className={selectClass} value={store} onChange={(e) => setStore(e.target.value)}>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="price-product">Product</Label>
              <Input
                id="price-product"
                className="h-11"
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                required
                maxLength={120}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="price-size">Pack size</Label>
              <Input
                id="price-size"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                className="h-11"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="price-unit">Unit</Label>
              <select
                id="price-unit"
                className={selectClass}
                value={unit}
                onChange={(e) => setUnit(e.target.value as PackUnit)}
              >
                <option value="g">grams</option>
                <option value="ml">millilitres</option>
                <option value="each">items</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="price-aud">Price ($)</Label>
              <Input
                id="price-aud"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                className="h-11"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="price-date">Date</Label>
              <Input
                id="price-date"
                type="date"
                className="h-11"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="price-source">Where it came from</Label>
              <select
                id="price-source"
                className={selectClass}
                value={source}
                onChange={(e) => setSource(e.target.value as PriceSource)}
              >
                {priceSources.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {Number(size) > 0 && Number(price) > 0 && (
            <p className="text-sm text-muted-foreground" data-testid="unit-preview">
              {unitText({ priceAud: Number(price), packSize: Number(size), packUnit: unit })}
            </p>
          )}
          <Button type="submit" className="h-11 w-full" disabled={pending || !store}>
            Save price
          </Button>
        </form>

        {mine.some((m) => m.history.length) && (
          <section aria-label="Your prices" className="space-y-1">
            <h3 className="text-sm font-medium">Your prices</h3>
            <ul className="divide-y rounded-xl border text-sm" data-testid="price-history">
              {mine.flatMap((m) =>
                m.history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-2 py-1 pr-1 pl-3">
                    <span className="min-w-0">
                      <span className="block tabular-nums">
                        {formatAud(h.price_aud)} · {packLabel(m.pack_size, m.pack_unit)}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {storeById.get(m.supermarket_id)?.name} · {h.source} ·{" "}
                        {formatDate(h.recorded_on, p.date_format)}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0"
                      aria-label={`Remove ${formatAud(h.price_aud)} from ${formatDate(h.recorded_on, p.date_format)}`}
                      disabled={pending}
                      onClick={() => remove(h.id)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </li>
                )),
              )}
            </ul>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
