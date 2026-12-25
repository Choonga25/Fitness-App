"use client";

import { useMemo, useState, useTransition } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Save,
  Settings2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { deleteEntry, duplicateEntry } from "@/app/(app)/nutrition/diary-actions";
import { ProgressRing } from "@/components/common/progress-ring";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { usePreferences } from "@/components/providers/preferences-provider";
import { addDays, formatLongDate, todayIn } from "@/lib/domain/dates";
import { targetWithExercise } from "@/lib/domain/cardio";
import { remaining, sumEntries, type Nutrient, type Totals } from "@/lib/domain/nutrition";
import { formatEnergy, round } from "@/lib/domain/units";
import type { DiaryEntry, MealCategory } from "@/lib/nutrition/diary";
import { AddFoodDialog } from "./add-food-dialog";
import { CategoriesDialog, CopyMealDialog, EditEntryDialog, SaveMealDialog } from "./diary-dialogs";
import { useDiaryData, type DiaryData, type ExerciseCalories } from "./use-diary-data";

/** The daily food diary (§7): meals, totals and what's left of the day's targets. */
export function DiaryView() {
  const { preferences: p, loaded } = usePreferences();
  const today = useMemo(() => (loaded ? todayIn(p.timezone) : null), [loaded, p.timezone]);
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const { data, reload } = useDiaryData(date);

  if (!date || !data) return <Skeleton className="h-[30rem] rounded-2xl" aria-label="Loading diary" />;
  return <Diary date={date} today={today!} setDate={setPicked} data={data} reload={reload} />;
}

function Diary({
  date,
  today,
  setDate,
  data,
  reload,
}: {
  date: string;
  today: string;
  setDate: (d: string) => void;
  data: DiaryData;
  reload: () => void;
}) {
  const [adding, setAdding] = useState<MealCategory | null>(null);
  const [editing, setEditing] = useState<DiaryEntry | null>(null);
  const [copying, setCopying] = useState<MealCategory | null>(null);
  const [saving, setSaving] = useState<{ category: MealCategory; entries: DiaryEntry[] } | null>(null);
  const [managing, setManaging] = useState(false);
  const [pending, startTransition] = useTransition();
  const totals = sumEntries(data.entries);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, success: string) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(success);
        reload();
      }
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={() => setDate(addDays(date, -1))}
            aria-label="Previous day"
          >
            <ChevronLeft aria-hidden />
          </Button>
          <h2 className="min-w-0 text-lg font-semibold" aria-live="polite" data-testid="diary-date">
            {date === today ? "Today" : formatLongDate(date)}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={() => setDate(addDays(date, 1))}
            aria-label="Next day"
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <div className="flex items-center gap-2">
          {date !== today && (
            <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setDate(today)}>
              Today
            </Button>
          )}
          <label htmlFor="diary-date-picker" className="sr-only">
            Go to date
          </label>
          <Input
            id="diary-date-picker"
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="h-11 w-auto rounded-xl text-base"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={() => setManaging(true)}
            aria-label="Edit meals"
          >
            <Settings2 aria-hidden />
          </Button>
        </div>
      </div>

      <DaySummary totals={totals} target={data.target} exercise={data.exercise} />

      {data.categories.map((category) => {
        const entries = data.entries.filter((e) => e.meal_category_id === category.id);
        const mealTotals = sumEntries(entries);
        return (
          <Card key={category.id} className="shadow-soft" data-testid="meal-section">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <div>
                <CardTitle>
                  <h3>{category.name}</h3>
                </CardTitle>
                <p className="text-sm text-muted-foreground tabular-nums">
                  <EnergyText totals={mealTotals} />
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-xl"
                  onClick={() => setAdding(category)}
                  aria-label={`Add food to ${category.name}`}
                >
                  <Plus aria-hidden /> Add
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11"
                      aria-label={`More options for ${category.name}`}
                    >
                      <MoreHorizontal aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setCopying(category)}>
                      <Copy aria-hidden /> Copy from another day
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={entries.length === 0} onSelect={() => setSaving({ category, entries })}>
                      <Save aria-hidden /> Save as a meal
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </CardHeader>
            {entries.length > 0 && (
              <CardContent>
                <ul className="divide-y" aria-label={`${category.name} foods`}>
                  {entries.map((entry) => (
                    <EntryRow
                      key={entry.id}
                      entry={entry}
                      disabled={pending}
                      onEdit={() => setEditing(entry)}
                      onDuplicate={() => act(() => duplicateEntry(entry.id), `${entry.food_name} duplicated.`)}
                      onDelete={() => act(() => deleteEntry(entry.id), `${entry.food_name} removed.`)}
                    />
                  ))}
                </ul>
              </CardContent>
            )}
          </Card>
        );
      })}

      <AddFoodDialog
        open={!!adding}
        onOpenChange={(o) => !o && setAdding(null)}
        category={adding}
        date={date}
        data={data}
        onLogged={reload}
      />
      <EditEntryDialog entry={editing} categories={data.categories} onClose={() => setEditing(null)} onSaved={reload} />
      <CopyMealDialog
        target={copying}
        date={date}
        categories={data.categories}
        onClose={() => setCopying(null)}
        onCopied={reload}
      />
      <SaveMealDialog meal={saving} onClose={() => setSaving(null)} onSaved={reload} />
      <CategoriesDialog open={managing} categories={data.categories} onOpenChange={setManaging} onChanged={reload} />
    </div>
  );
}

function EnergyText({ totals }: { totals: Totals }) {
  const { preferences: p } = usePreferences();
  if (totals.count === 0) return <>Nothing logged</>;
  return (
    <>
      {formatEnergy(totals.values.energy_kcal, p.energy_unit)}
      {totals.incomplete.has("energy_kcal") && " + some not listed"} · P {round(totals.values.protein_g, 1)} g · C{" "}
      {round(totals.values.carbs_g, 1)} g · F {round(totals.values.fat_g, 1)} g
    </>
  );
}

function EntryRow({
  entry,
  disabled,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  entry: DiaryEntry;
  disabled: boolean;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { preferences: p } = usePreferences();
  const base = entry.unit === "ml" ? "ml" : "g";
  const amount =
    entry.unit === "serving"
      ? `${round(entry.quantity, 2)} ${entry.quantity === 1 ? "serving" : "servings"}${entry.amount_g ? ` (${round(entry.amount_g, 1)} ${base})` : ""}`
      : `${round(entry.quantity, 1)} ${entry.unit}`;
  return (
    <li className="flex items-center gap-2 py-2" data-testid="diary-entry">
      <button
        type="button"
        onClick={onEdit}
        className="min-h-11 min-w-0 flex-1 rounded-lg text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="block font-medium">{entry.food_name}</span>
        <span className="block text-xs text-muted-foreground">
          {[
            entry.brand,
            amount,
            entry.raw_or_cooked === "raw" ? "raw weight" : entry.raw_or_cooked === "cooked" ? "cooked weight" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </button>
      <span className="shrink-0 text-right text-sm tabular-nums">
        {entry.energy_kcal === null ? "–" : formatEnergy(entry.energy_kcal, p.energy_unit)}
        <span className="block text-xs text-muted-foreground">
          P {entry.protein_g === null ? "–" : round(entry.protein_g, 1)} · C{" "}
          {entry.carbs_g === null ? "–" : round(entry.carbs_g, 1)} · F{" "}
          {entry.fat_g === null ? "–" : round(entry.fat_g, 1)}
        </span>
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            disabled={disabled}
            aria-label={`Options for ${entry.food_name}`}
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil aria-hidden /> Edit amount, meal or day
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onDuplicate}>
            <CopyPlus aria-hidden /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            <Trash2 aria-hidden /> Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

const macroRows: { key: Exclude<Nutrient, "energy_kcal">; label: string; target: "protein_g" | "carbs_g" | "fat_g" }[] =
  [
    { key: "protein_g", label: "Protein", target: "protein_g" },
    { key: "carbs_g", label: "Carbohydrates", target: "carbs_g" },
    { key: "fat_g", label: "Fat", target: "fat_g" },
  ];

function DaySummary({
  totals,
  target,
  exercise,
}: {
  totals: Totals;
  target: DiaryData["target"];
  exercise: ExerciseCalories;
}) {
  return (
    <Card className="shadow-soft" data-testid="day-summary">
      <CardContent className="pt-6">
        <DayTotals totals={totals} target={target} exercise={exercise} />
      </CardContent>
    </Card>
  );
}

/** Calories ring and macro bars for a day, against the day's targets. Also used on the dashboard (§6). */
export function DayTotals({
  totals,
  target: baseTarget,
  exercise,
}: {
  totals: Totals;
  target: DiaryData["target"];
  /** Cardio calories for the day, added to the target only when the setting is on (§16). */
  exercise?: ExerciseCalories;
}) {
  const { preferences: p } = usePreferences();
  const target = targetWithExercise(baseTarget, exercise?.kcal ?? 0, p.deduct_exercise_calories);
  const left = target ? remaining(target, totals) : null;
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <ProgressRing
        value={totals.values.energy_kcal}
        max={target?.calories_kcal ?? 0}
        label="Calories eaten against target"
        size={132}
        colorClassName="text-nutrition"
      >
        <span className="text-center">
          <span className="block text-xl font-semibold tabular-nums">
            {formatEnergy(totals.values.energy_kcal, p.energy_unit).replace(/ (kcal|kJ)$/, "")}
          </span>
          <span className="block text-xs text-muted-foreground">{p.energy_unit === "kj" ? "kJ" : "kcal"} eaten</span>
        </span>
      </ProgressRing>
      <div className="min-w-0 flex-1 space-y-3">
        {target && left ? (
          <p className="text-sm" data-testid="remaining">
            <span className="font-semibold tabular-nums">
              {formatEnergy(Math.abs(left.energy_kcal), p.energy_unit)} {left.energy_kcal >= 0 ? "left" : "over"}
            </span>{" "}
            <span className="text-muted-foreground">of {formatEnergy(target.calories_kcal, p.energy_unit)}</span>
            {target.exercise_kcal > 0 && (
              <span className="block text-xs text-muted-foreground" data-testid="exercise-calories">
                Includes {formatEnergy(target.exercise_kcal, p.energy_unit)} from cardio
                {exercise?.estimated ? (exercise.measured ? " (some estimated)" : " (estimated)") : " (measured)"}.
              </span>
            )}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Set daily targets on Goals &amp; Calculators to see what&apos;s left.
          </p>
        )}
        {(["energy_kcal", "protein_g", "carbs_g", "fat_g"] as const).some((k) => totals.incomplete.has(k)) && (
          <p className="text-xs text-muted-foreground">
            Some foods don&apos;t list calories or every macro, so these totals may be low.
          </p>
        )}
        {macroRows.map((m) => {
          const eaten = totals.values[m.key];
          const goal = target?.[m.target] ?? null;
          const diff = goal !== null ? round(goal - eaten, 1) : null;
          return (
            <div key={m.key} className="space-y-1">
              <div className="flex justify-between text-sm">
                <span>{m.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {round(eaten, 1)}
                  {goal !== null && ` / ${round(goal, 0)}`} g
                  {diff !== null && ` · ${Math.abs(diff)} g ${diff >= 0 ? "left" : "over"}`}
                </span>
              </div>
              {goal !== null && goal > 0 && (
                <Progress value={Math.min(100, (eaten / goal) * 100)} aria-label={`${m.label} eaten against target`} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
