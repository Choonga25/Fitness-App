"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useState, useTransition } from "react";
import {
  ArrowLeft,
  Check,
  ClipboardCopy,
  Download,
  ExternalLink,
  PackageCheck,
  Plus,
  Printer,
  RotateCcw,
  ShoppingCart,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import {
  addShoppingItem,
  createShoppingList,
  deleteShoppingItem,
  deleteShoppingList,
  updateShoppingItem,
  updateShoppingList,
} from "@/app/(app)/shopping-list/list-actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { selectClass } from "@/components/recipes/recipes-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAud, packLabel, type PackUnit, type PriceOption } from "@/lib/domain/costs";
import { formatDate } from "@/lib/domain/dates";
import {
  formatQuantity,
  groupByCategory,
  listTotals,
  priceAmount,
  shoppingCategories,
  shoppingCategoryLabels,
  shoppingCsv,
  shoppingText,
  type ShoppingCategory,
} from "@/lib/domain/shopping";
import { searchUrl, type Supermarket } from "@/lib/prices/data";
import { cn } from "@/lib/utils";
import { itemsFromPlan, useShoppingData, type ListItem, type ShoppingList } from "./use-shopping";

type Data = NonNullable<ReturnType<typeof useShoppingData>["data"]>;
type PriceForStore = ReturnType<typeof useShoppingData>["priceForStore"];

const isPackUnit = (u: string | null): u is PackUnit => u === "g" || u === "ml" || u === "each";

/** An item's packs and costs from today's prices at the list's supermarket. */
function liveCost(item: ListItem, priceFor: (foodId: string) => PriceOption | null) {
  if (!item.food || !item.foodId || item.quantity === null || !isPackUnit(item.unit))
    return { price: null, packs: null, consumedAud: null, purchaseAud: null };
  return priceAmount(item.food, item.quantity, item.unit, priceFor(item.foodId));
}

const costFields = (c: ReturnType<typeof liveCost>) => ({
  groceryProductId: c.price?.productId ?? null,
  packsNeeded: c.packs,
  consumedCostAud: c.consumedAud,
  purchaseCostAud: c.purchaseAud,
});

/** Shopping lists made from meal plans (§11). */
export function ShoppingListsView() {
  const { preferences: p } = usePreferences();
  const { data, reload, priceForStore } = useShoppingData(p.timezone);
  const [openId, setOpenId] = useState<string | null>(null);

  if (!data) return <Skeleton className="h-96 w-full rounded-2xl" />;
  const open = data.lists.find((l) => l.id === openId);
  if (open)
    return (
      <ListDetail
        key={open.id}
        list={open}
        data={data}
        priceForStore={priceForStore}
        onBack={() => {
          setOpenId(null);
          reload();
        }}
        onDeleted={() => {
          setOpenId(null);
          reload();
        }}
      />
    );
  return (
    <div className="space-y-4">
      <NewList
        data={data}
        priceForStore={priceForStore}
        onCreated={(id) => {
          setOpenId(id);
          reload();
        }}
      />
      <SavedLists data={data} onOpen={setOpenId} onChanged={reload} />
    </div>
  );
}

function NewList({
  data,
  priceForStore,
  onCreated,
}: {
  data: Data;
  priceForStore: PriceForStore;
  onCreated: (id: string) => void;
}) {
  const { preferences: p } = usePreferences();
  const params = useSearchParams();
  const fromUrl = data.plans.find((x) => x.id === params.get("plan"));
  const current = data.plans.find((x) => x.start_date <= data.today && x.end_date >= data.today);
  const initial = fromUrl ?? current ?? data.plans[0] ?? null;
  const [planId, setPlanId] = useState(initial?.id ?? "");
  const [from, setFrom] = useState(initial?.start_date ?? "");
  const [to, setTo] = useState(initial?.end_date ?? "");
  const firstStore = data.prices.preferred.find((id) => data.prices.stores.some((s) => s.id === id)) ?? "";
  const [store, setStore] = useState(firstStore);
  const [pending, start] = useTransition();
  const plan = data.plans.find((x) => x.id === planId);

  const make = () =>
    plan &&
    start(async () => {
      let built;
      try {
        built = await itemsFromPlan(plan.id, from, to, priceForStore(store || null), data.onHand);
      } catch {
        return void toast.error("Couldn't read the plan. Check your connection and try again.");
      }
      if (!built.meals) return void toast.error("That plan has no meals between those dates.");
      const result = await createShoppingList({
        name: `Shopping for ${plan.name}`.slice(0, 120),
        mealPlanId: plan.id,
        supermarketId: store || null,
        dateFrom: from,
        dateTo: to,
        items: built.items.map((i) => ({
          foodId: i.foodId,
          name: i.name,
          category: i.category,
          quantity: i.quantity,
          unit: i.unit,
          alreadyOwned: i.alreadyOwned,
          groceryProductId: i.price?.productId ?? null,
          packsNeeded: i.packs,
          consumedCostAud: i.consumedAud,
          purchaseCostAud: i.purchaseAud,
        })),
      });
      if (!result.ok || !result.id) return void toast.error(result.ok ? "Couldn't save the list." : result.error);
      toast.success(`List made with ${built.items.length} items from ${built.meals} planned meals.`);
      onCreated(result.id);
    });

  const empty = () =>
    start(async () => {
      const result = await createShoppingList({
        name: `Shopping list ${formatDate(data.today, p.date_format)}`,
        mealPlanId: null,
        supermarketId: store || null,
        dateFrom: null,
        dateTo: null,
        items: [],
      });
      if (!result.ok || !result.id) return void toast.error(result.ok ? "Couldn't save the list." : result.error);
      onCreated(result.id);
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          New shopping list
        </CardTitle>
        <CardDescription>
          Made from a saved meal plan. The same ingredient across meals is added up into one item.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {data.plans.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You have no saved meal plans yet.{" "}
            <Link href="/meal-planner" className="underline underline-offset-2">
              Make one in the Meal Planner
            </Link>
            , or start an empty list.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="list-plan">Meal plan</Label>
              <select
                id="list-plan"
                className={selectClass}
                value={planId}
                onChange={(e) => {
                  const next = data.plans.find((x) => x.id === e.target.value);
                  setPlanId(e.target.value);
                  if (next) {
                    setFrom(next.start_date);
                    setTo(next.end_date);
                  }
                }}
              >
                {data.plans.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="list-from">From</Label>
              <Input
                id="list-from"
                type="date"
                className="h-11"
                min={plan?.start_date}
                max={plan?.end_date}
                value={from}
                onChange={(e) => e.target.value && setFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="list-to">To</Label>
              <Input
                id="list-to"
                type="date"
                className="h-11"
                min={from}
                max={plan?.end_date}
                value={to}
                onChange={(e) => e.target.value && setTo(e.target.value)}
              />
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="list-store">Supermarket</Label>
          <StoreSelect id="list-store" stores={data.prices.stores} value={store} onChange={setStore} />
        </div>
        <div className="flex flex-wrap gap-2">
          {data.plans.length > 0 && (
            <Button className="h-11" onClick={make} disabled={pending || !plan || !from || !to || to < from}>
              <ShoppingCart aria-hidden /> {pending ? "Making list…" : "Make list"}
            </Button>
          )}
          <Button variant="outline" className="h-11" onClick={empty} disabled={pending}>
            <Plus aria-hidden /> Start an empty list
          </Button>
        </div>
        {data.onHand.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Ingredients you have on hand (from Meal Planner settings) start as &ldquo;Already have&rdquo;.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function StoreSelect({
  id,
  stores,
  value,
  onChange,
  disabled,
}: {
  id: string;
  stores: Supermarket[];
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <select
      id={id}
      className={selectClass}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">No preference</option>
      {stores.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

function SavedLists({ data, onOpen, onChanged }: { data: Data; onOpen: (id: string) => void; onChanged: () => void }) {
  const { preferences: p } = usePreferences();
  const [pending, start] = useTransition();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const remove = (list: ShoppingList) =>
    start(async () => {
      if (confirmId !== list.id) return setConfirmId(list.id);
      const result = await deleteShoppingList(list.id);
      if (!result.ok) return void toast.error(result.error);
      toast.success("List deleted.");
      onChanged();
    });
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Saved lists
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.lists.length === 0 ? (
          <p className="text-sm text-muted-foreground">No shopping lists yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border" data-testid="saved-lists">
            {data.lists.map((list) => {
              const needed = list.items.filter((i) => !i.alreadyOwned);
              const bought = needed.filter((i) => i.purchased).length;
              return (
                <li key={list.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <button type="button" className="min-h-11 min-w-0 flex-1 text-left" onClick={() => onOpen(list.id)}>
                    <span className="block text-sm font-medium">{list.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {list.dateFrom && list.dateTo
                        ? `${formatDate(list.dateFrom, p.date_format)} to ${formatDate(list.dateTo, p.date_format)} · `
                        : ""}
                      {list.status === "completed" ? "Done" : `${bought} of ${needed.length} bought`}
                    </span>
                  </button>
                  <Button
                    variant={confirmId === list.id ? "destructive" : "ghost"}
                    className="h-11 min-w-11 px-2"
                    disabled={pending}
                    onClick={() => remove(list)}
                    onBlur={() => setConfirmId(null)}
                    aria-label={confirmId === list.id ? `Tap again to delete ${list.name}` : `Delete ${list.name}`}
                  >
                    <Trash2 aria-hidden />
                    {confirmId === list.id && "Delete?"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ListDetail({
  list,
  data,
  priceForStore,
  onBack,
  onDeleted,
}: {
  list: ShoppingList;
  data: Data;
  priceForStore: PriceForStore;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const { preferences: p } = usePreferences();
  const [items, setItems] = useState(list.items);
  const [store, setStore] = useState(list.supermarketId ?? "");
  const [status, setStatus] = useState(list.status);
  const [pending, start] = useTransition();
  const priceFor = priceForStore(store || null);
  const storeRow = data.prices.stores.find((s) => s.id === store);

  const live = items.map((i) => ({ ...i, ...liveCost(i, priceFor) }));
  const totals = listTotals(live);
  const starter = live.filter((i) => !i.alreadyOwned && i.price && !i.price.mine).length;
  const groups = groupByCategory(live.filter((i) => !i.alreadyOwned));
  const owned = live.filter((i) => i.alreadyOwned);

  const patch = (id: string, change: Partial<ListItem>) =>
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...change } : x)));

  const changeItem = (item: ListItem, change: Parameters<typeof updateShoppingItem>[1], local: Partial<ListItem>) =>
    start(async () => {
      patch(item.id, local);
      const result = await updateShoppingItem(item.id, change);
      if (!result.ok) {
        patch(item.id, item);
        toast.error(result.error);
      }
    });

  const setQuantity = (item: ListItem, quantity: number | null) => {
    const next = { ...item, quantity };
    const cost = liveCost(next, priceFor);
    changeItem(
      item,
      { quantity, ...costFields(cost) },
      { quantity, packs: cost.packs, consumedAud: cost.consumedAud, purchaseAud: cost.purchaseAud },
    );
  };

  const changeStore = (next: string) =>
    start(async () => {
      setStore(next);
      const nextPrice = priceForStore(next || null);
      const costs = items.filter((i) => i.food).map((i) => ({ id: i.id, ...costFields(liveCost(i, nextPrice)) }));
      const result = await updateShoppingList(list.id, { supermarketId: next || null, costs });
      if (!result.ok) {
        setStore(store);
        toast.error(result.error);
      }
    });

  const toggleDone = () =>
    start(async () => {
      const next = status === "completed" ? "active" : "completed";
      const result = await updateShoppingList(list.id, { status: next });
      if (!result.ok) return void toast.error(result.error);
      setStatus(next);
      toast.success(next === "completed" ? "List marked as done." : "List reopened.");
    });

  const remove = (item: ListItem) =>
    start(async () => {
      const result = await deleteShoppingItem(item.id);
      if (!result.ok) return void toast.error(result.error);
      setItems((xs) => xs.filter((x) => x.id !== item.id));
      toast.success(`Removed ${item.name}.`);
    });

  const [confirmDelete, setConfirmDelete] = useState(false);
  const removeList = () =>
    start(async () => {
      if (!confirmDelete) return setConfirmDelete(true);
      const result = await deleteShoppingList(list.id);
      if (!result.ok) return void toast.error(result.error);
      toast.success("List deleted.");
      onDeleted();
    });

  const exportRows = live.map((i) => ({ ...i, packs: i.packs, purchaseAud: i.purchaseAud }));
  const download = () => {
    const blob = new Blob([shoppingCsv(exportRows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${list.name.replace(/[^\w\- ]+/g, "").trim() || "shopping-list"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shoppingText(list.name, live));
      toast.success("List copied. Paste it into a note or message.");
    } catch {
      toast.error("Couldn't copy. Try Download instead.");
    }
  };

  return (
    <div className="space-y-4" data-testid="shopping-list">
      <Button variant="ghost" className="h-11" onClick={onBack} data-print-hide>
        <ArrowLeft aria-hidden /> All lists
      </Button>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            {list.name}
          </CardTitle>
          <CardDescription>
            {list.dateFrom && list.dateTo
              ? `Meals from ${formatDate(list.dateFrom, p.date_format)} to ${formatDate(list.dateTo, p.date_format)}. `
              : ""}
            {status === "completed" ? "Done." : `${totals.bought} of ${totals.bought + totals.toBuy} bought.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="space-y-1.5" data-print-hide>
            <Label htmlFor="detail-store">Supermarket</Label>
            <StoreSelect
              id="detail-store"
              stores={data.prices.stores}
              value={store}
              onChange={changeStore}
              disabled={pending}
            />
          </div>
          <div data-testid="list-totals" className="space-y-1">
            <p>
              Estimated cost: <span className="font-semibold tabular-nums">{formatAud(totals.purchaseAud)}</span> for
              whole packs, of which about {formatAud(totals.consumedAud)} is used by your meals.
            </p>
            <p className="text-xs text-muted-foreground">
              Estimates from your grocery prices
              {storeRow ? `, ${storeRow.name} first` : ""}, not live supermarket prices.
              {starter > 0 &&
                ` ${starter} ${starter === 1 ? "item uses a starter estimate" : "items use starter estimates"}.`}
              {totals.unpriced > 0 &&
                ` ${totals.unpriced} ${totals.unpriced === 1 ? "item has" : "items have"} no price and ${totals.unpriced === 1 ? "isn't" : "aren't"} counted.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2" data-print-hide>
            <Button variant="outline" className="h-11" onClick={() => window.print()}>
              <Printer aria-hidden /> Print
            </Button>
            <Button variant="outline" className="h-11" onClick={download}>
              <Download aria-hidden /> Download CSV
            </Button>
            <Button variant="outline" className="h-11" onClick={copy}>
              <ClipboardCopy aria-hidden /> Copy as text
            </Button>
            <Button variant="outline" className="h-11" onClick={toggleDone} disabled={pending}>
              {status === "completed" ? <RotateCcw aria-hidden /> : <PackageCheck aria-hidden />}
              {status === "completed" ? "Reopen" : "Mark as done"}
            </Button>
            <Button
              variant={confirmDelete ? "destructive" : "ghost"}
              className="h-11"
              onClick={removeList}
              onBlur={() => setConfirmDelete(false)}
              disabled={pending}
            >
              <Trash2 aria-hidden /> {confirmDelete ? "Tap again to delete" : "Delete list"}
            </Button>
          </div>
          {!storeRow && (
            <p className="text-xs text-muted-foreground" data-print-hide>
              Choose a supermarket to get a search link for each item.
            </p>
          )}
        </CardContent>
      </Card>

      {groups.length === 0 && owned.length === 0 && (
        <p className="text-sm text-muted-foreground">This list is empty. Add an item below.</p>
      )}
      {groups.map((g) => (
        <section key={g.category} aria-labelledby={`cat-${g.category}`} data-testid="list-category">
          <h3 id={`cat-${g.category}`} className="mb-2 text-sm font-semibold text-muted-foreground">
            {g.label}
          </h3>
          <ul className="divide-y rounded-xl border bg-card">
            {g.items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                store={storeRow}
                disabled={pending}
                onToggle={() => changeItem(item, { purchased: !item.purchased }, { purchased: !item.purchased })}
                onOwned={() => changeItem(item, { alreadyOwned: true }, { alreadyOwned: true })}
                onQuantity={(q) => setQuantity(item, q)}
                onRemove={() => remove(item)}
              />
            ))}
          </ul>
        </section>
      ))}
      <AddItem listId={list.id} onAdded={(item) => setItems((xs) => [...xs, item])} />
      {owned.length > 0 && (
        <section aria-labelledby="owned-heading" data-testid="owned-items" data-print-hide>
          <h3 id="owned-heading" className="mb-2 text-sm font-semibold text-muted-foreground">
            Already have
          </h3>
          <ul className="divide-y rounded-xl border bg-card">
            {owned.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                <span className="text-muted-foreground">
                  {item.name}
                  {item.quantity !== null && ` · ${formatQuantity(item.quantity, item.unit, item.food?.each_label)}`}
                </span>
                <Button
                  variant="ghost"
                  className="h-11"
                  disabled={pending}
                  onClick={() => changeItem(item, { alreadyOwned: false }, { alreadyOwned: false })}
                  aria-label={`Need ${item.name}`}
                >
                  <Undo2 aria-hidden /> Need it
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ItemRow({
  item,
  store,
  disabled,
  onToggle,
  onOwned,
  onQuantity,
  onRemove,
}: {
  item: ListItem & ReturnType<typeof liveCost>;
  store: Supermarket | undefined;
  disabled: boolean;
  onToggle: () => void;
  onOwned: () => void;
  onQuantity: (q: number | null) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState(item.quantity === null ? "" : String(item.quantity));
  const link = searchUrl(store, item.name.split(",")[0].trim());
  const commit = () => {
    const q = draft.trim() === "" ? null : Number(draft);
    if (q !== null && (!Number.isFinite(q) || q < 0))
      return setDraft(item.quantity === null ? "" : String(item.quantity));
    if (q !== item.quantity) onQuantity(q);
  };
  const unitWord = item.unit === "each" ? (item.food?.each_label ?? "items") : (item.unit ?? "");
  return (
    <li className="space-y-1 px-2 py-2" data-testid="list-item">
      <div className="flex items-start gap-2">
        <button
          type="button"
          role="checkbox"
          aria-checked={item.purchased}
          aria-label={`Bought ${item.name}`}
          disabled={disabled}
          onClick={onToggle}
          className="flex size-11 shrink-0 items-center justify-center rounded-lg"
        >
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-md border-2",
              item.purchased ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50",
            )}
          >
            {item.purchased && <Check className="size-4" aria-hidden />}
          </span>
        </button>
        <div className="min-w-0 flex-1 py-1.5">
          <p className={cn("text-sm font-medium", item.purchased && "text-muted-foreground line-through")}>
            {item.name}
            {item.quantity !== null && (
              <span className="font-normal text-muted-foreground">
                {" "}
                · {formatQuantity(item.quantity, item.unit, item.food?.each_label)}
              </span>
            )}
          </p>
          {item.price && item.packs !== null ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              {item.packs} × {packLabel(item.price.packSize, item.price.packUnit)} · {item.price.supermarketName}
              {!item.price.mine && " (starter estimate)"} · {formatAud(item.purchaseAud ?? 0)}
            </p>
          ) : (
            item.food && <p className="text-xs text-muted-foreground">No price yet</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-0.5 pl-12" data-print-hide>
        <Input
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          className="h-11 w-20"
          aria-label={`Quantity of ${item.name}`}
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        />
        {unitWord && <span className="pr-1 text-xs text-muted-foreground">{unitWord}</span>}
        <Button
          variant="ghost"
          className="h-11 px-2"
          disabled={disabled}
          onClick={onOwned}
          aria-label={`Already have ${item.name}`}
        >
          <PackageCheck aria-hidden /> Have it
        </Button>
        {link && (
          <Button variant="ghost" size="icon" className="size-11" asChild>
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Search ${store!.name} for ${item.name}`}
              title={`Search ${store!.name}`}
            >
              <ExternalLink aria-hidden />
            </a>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          disabled={disabled}
          onClick={onRemove}
          aria-label={`Remove ${item.name}`}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
    </li>
  );
}

function AddItem({ listId, onAdded }: { listId: string; onAdded: (item: ListItem) => void }) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ShoppingCategory>("other");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [pending, start] = useTransition();
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    start(async () => {
      const q = quantity.trim() === "" ? null : Number(quantity);
      const input = {
        foodId: null,
        name: name.trim(),
        category,
        quantity: q !== null && Number.isFinite(q) && q >= 0 ? q : null,
        unit: unit.trim() || null,
        alreadyOwned: false,
        groceryProductId: null,
        packsNeeded: null,
        consumedCostAud: null,
        purchaseCostAud: null,
      };
      const result = await addShoppingItem(listId, input);
      if (!result.ok || !result.id) return void toast.error(result.ok ? "Couldn't add the item." : result.error);
      onAdded({
        id: result.id,
        foodId: null,
        food: null,
        groceryProductId: null,
        name: input.name,
        category,
        quantity: input.quantity,
        unit: input.unit,
        packs: null,
        consumedAud: null,
        purchaseAud: null,
        purchased: false,
        alreadyOwned: false,
        custom: true,
        sortOrder: 999,
      });
      setName("");
      setQuantity("");
      setUnit("");
      toast.success(`Added ${input.name}.`);
    });
  };
  return (
    <Card data-print-hide>
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="text-base">
          Add an item
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-[2fr_1.5fr_1fr_1fr_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="add-name">Item</Label>
            <Input
              id="add-name"
              className="h-11"
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="For example, paper towel"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="add-category">Aisle</Label>
            <select
              id="add-category"
              className={selectClass}
              value={category}
              onChange={(e) => setCategory(e.target.value as ShoppingCategory)}
            >
              {shoppingCategories.map((c) => (
                <option key={c} value={c}>
                  {shoppingCategoryLabels[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:contents">
            <div className="space-y-1.5">
              <Label htmlFor="add-quantity">Quantity</Label>
              <Input
                id="add-quantity"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                className="h-11"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-unit">Unit</Label>
              <Input
                id="add-unit"
                className="h-11"
                maxLength={20}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="g, pack…"
              />
            </div>
          </div>
          <Button type="submit" className="h-11" disabled={pending || !name.trim()}>
            <Plus aria-hidden /> Add
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
