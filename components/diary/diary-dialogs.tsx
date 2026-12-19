"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addMealCategory,
  copyMeal,
  deleteMealCategory,
  moveMealCategory,
  renameMealCategory,
  saveMeal,
  updateEntry,
} from "@/app/(app)/nutrition/diary-actions";
import { NumberField } from "@/components/goals/number-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/settings/field";
import { addDays } from "@/lib/domain/dates";
import { round } from "@/lib/domain/units";
import type { DiaryEntry, MealCategory } from "@/lib/nutrition/diary";

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="[&_select]:h-11 [&_select]:w-full [&_select]:min-w-0 [&_select]:text-base">{children}</div>
    </div>
  );
}

/** Change an entry's amount, meal or day. Nutrients scale from what was logged (§7). */
export function EditEntryDialog({
  entry,
  categories,
  onClose,
  onSaved,
}: {
  entry: DiaryEntry | null;
  categories: MealCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={!!entry} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {entry && (
          <EditEntryForm key={entry.id} entry={entry} categories={categories} onDone={() => (onClose(), onSaved())} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditEntryForm({
  entry,
  categories,
  onDone,
}: {
  entry: DiaryEntry;
  categories: MealCategory[];
  onDone: () => void;
}) {
  const base = entry.unit === "ml" ? "ml" : "g";
  const [quantity, setQuantity] = useState(String(entry.quantity));
  const [unit, setUnit] = useState(entry.unit === "portion" ? base : entry.unit);
  const [mealCategoryId, setMeal] = useState(entry.meal_category_id);
  const [entryDate, setDate] = useState(entry.entry_date);
  const [pending, startTransition] = useTransition();
  const servingSize = entry.unit === "serving" && entry.amount_g ? entry.amount_g / entry.quantity : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateEntry({ id: entry.id, quantity: Number(quantity), unit, mealCategoryId, entryDate });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Entry updated.");
        onDone();
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Edit {entry.food_name}</DialogTitle>
        <DialogDescription>
          Values are rescaled from what you logged, so later changes to the food don&apos;t apply.
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <NumberField id="edit-quantity" label="Amount" value={quantity} onChange={setQuantity} />
        <Field id="edit-unit" label="Unit">
          <NativeSelect
            id="edit-unit"
            value={unit}
            onChange={(v) => setUnit(v as typeof unit)}
            options={[
              { value: base, label: base === "g" ? "grams (g)" : "millilitres (ml)" },
              ...(servingSize ? [{ value: "serving", label: `servings (${round(servingSize, 1)} ${base})` }] : []),
            ]}
          />
        </Field>
        <Field id="edit-meal" label="Meal">
          <NativeSelect
            id="edit-meal"
            value={mealCategoryId}
            onChange={setMeal}
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Field>
        <Field id="edit-date" label="Day">
          <Input
            id="edit-date"
            type="date"
            value={entryDate}
            onChange={(e) => setDate(e.target.value)}
            className="h-11 rounded-xl text-base"
          />
        </Field>
      </div>
      <DialogFooter>
        <Button type="submit" className="h-11 w-full rounded-xl sm:w-auto" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Copy a meal from another day into this one (§7). */
export function CopyMealDialog({
  target,
  date,
  categories,
  onClose,
  onCopied,
}: {
  target: MealCategory | null;
  date: string;
  categories: MealCategory[];
  onClose: () => void;
  onCopied: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {target && (
          <CopyMealForm
            key={`${target.id}-${date}`}
            target={target}
            date={date}
            categories={categories}
            onDone={() => (onClose(), onCopied())}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CopyMealForm({
  target,
  date,
  categories,
  onDone,
}: {
  target: MealCategory;
  date: string;
  categories: MealCategory[];
  onDone: () => void;
}) {
  const [fromDate, setFromDate] = useState(addDays(date, -1));
  const [fromCategoryId, setFromCategory] = useState(target.id);
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await copyMeal({ fromDate, toDate: date, fromCategoryId, toCategoryId: target.id });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`Copied ${res.count} ${res.count === 1 ? "food" : "foods"} into ${target.name}.`);
        onDone();
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Copy into {target.name}</DialogTitle>
        <DialogDescription>Copies the foods exactly as they were logged.</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <Field id="copy-date" label="From day">
          <Input
            id="copy-date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-11 rounded-xl text-base"
          />
        </Field>
        <Field id="copy-meal" label="From meal">
          <NativeSelect
            id="copy-meal"
            value={fromCategoryId}
            onChange={setFromCategory}
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Field>
      </div>
      <DialogFooter>
        <Button type="submit" className="h-11 w-full rounded-xl sm:w-auto" disabled={pending}>
          {pending ? "Copying…" : "Copy meal"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Save the foods in a meal for reuse (§7). */
export function SaveMealDialog({
  meal,
  onClose,
  onSaved,
}: {
  meal: { category: MealCategory; entries: DiaryEntry[] } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!meal) return;
    startTransition(async () => {
      const res = await saveMeal({ name, entryIds: meal.entries.map((x) => x.id) });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`Saved “${name.trim()}”. Add it from the Meals tab when adding food.`);
        setName("");
        onClose();
        onSaved();
      }
    });
  };
  return (
    <Dialog open={!!meal} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {meal && (
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Save {meal.category.name} as a meal</DialogTitle>
              <DialogDescription>
                {meal.entries.length} {meal.entries.length === 1 ? "food" : "foods"}:{" "}
                {meal.entries.map((e) => e.food_name).join(", ")}
              </DialogDescription>
            </DialogHeader>
            <Field id="meal-name" label="Meal name">
              <Input
                id="meal-name"
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
                placeholder="For example: usual breakfast"
                className="h-11 rounded-xl text-base"
              />
            </Field>
            <DialogFooter>
              <Button type="submit" className="h-11 w-full rounded-xl sm:w-auto" disabled={pending || !name.trim()}>
                {pending ? "Saving…" : "Save meal"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Add, rename, reorder and remove meal categories (§7 custom meal categories). */
export function CategoriesDialog({
  open,
  categories,
  onOpenChange,
  onChanged,
}: {
  open: boolean;
  categories: MealCategory[];
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [newName, setNewName] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success?: string) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else {
        if (success) toast.success(success);
        onChanged();
      }
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Meals</DialogTitle>
          <DialogDescription>Rename, reorder or add meals such as “Pre-workout”.</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2" aria-label="Meal categories">
          {categories.map((c, i) => {
            const value = names[c.id] ?? c.name;
            return (
              <li key={c.id} className="flex items-center gap-1">
                <label htmlFor={`cat-${c.id}`} className="sr-only">
                  Name for {c.name}
                </label>
                <Input
                  id={`cat-${c.id}`}
                  value={value}
                  maxLength={40}
                  onChange={(e) => setNames((n) => ({ ...n, [c.id]: e.target.value }))}
                  onBlur={() =>
                    value.trim() &&
                    value.trim() !== c.name &&
                    run(() => renameMealCategory(c.id, value), "Meal renamed.")
                  }
                  className="h-11 rounded-xl text-base"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  disabled={pending || i === 0}
                  onClick={() => run(() => moveMealCategory(c.id, "up"))}
                  aria-label={`Move ${c.name} up`}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  disabled={pending || i === categories.length - 1}
                  onClick={() => run(() => moveMealCategory(c.id, "down"))}
                  aria-label={`Move ${c.name} down`}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  disabled={pending || categories.length <= 1}
                  onClick={() => run(() => deleteMealCategory(c.id), "Meal removed.")}
                  aria-label={`Remove ${c.name}`}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addMealCategory(newName), "Meal added.");
            setNewName("");
          }}
        >
          <label htmlFor="new-category" className="sr-only">
            New meal name
          </label>
          <Input
            id="new-category"
            value={newName}
            maxLength={40}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New meal, e.g. Pre-workout"
            className="h-11 rounded-xl text-base"
          />
          <Button type="submit" className="h-11 rounded-xl" disabled={pending || !newName.trim()}>
            Add
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
