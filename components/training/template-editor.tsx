"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Plus, Repeat, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { duplicateTemplate, removeTemplate, saveTemplate } from "@/app/(app)/training/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { NativeSelect } from "@/components/settings/field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { equipmentLabels, filterExercises, libraryExercises, type ExerciseRow } from "@/lib/domain/exercises";
import { defaultSets, swapCandidates, type SetType, type TemplateSet } from "@/lib/domain/programmes";
import { kgToLb, lbToKg, round } from "@/lib/domain/units";
import type { Programme, Template } from "./use-training-data";

interface Item {
  key: string;
  exercise_id: string;
  superset_group: number | null;
  rest_seconds: number | null;
  notes: string | null;
  sets: TemplateSet[];
}

const setTypeOptions: { value: SetType; label: string }[] = [
  { value: "warmup", label: "Warm-up" },
  { value: "working", label: "Working" },
  { value: "drop", label: "Drop" },
];

const isTimed = (e: ExerciseRow | undefined) =>
  e?.tracking_type === "duration" || e?.tracking_type === "distance_duration";

const setGrid =
  "grid grid-cols-[1rem_minmax(0,5.25rem)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-center gap-1";

const toInt = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v)))) as number | null;

let keySeed = 0;
const newKey = () => `item-${++keySeed}`;

/**
 * Edits one workout of a programme (§12): exercises in order, sets and
 * targets, rest per exercise, supersets, and whether the rest timer runs.
 * "Swap" offers alternatives that train the same main muscle.
 */
export function TemplateEditor({
  programme,
  template,
  exercises,
  open,
  onOpenChange,
  onSaved,
}: {
  programme: Programme;
  /** null when adding a new workout. */
  template: Template | null;
  exercises: ExerciseRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {open && (
          <EditorBody
            key={template?.id ?? "new"}
            programme={programme}
            template={template}
            exercises={exercises}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditorBody({
  programme,
  template,
  exercises,
  onSaved,
}: {
  programme: Programme;
  template: Template | null;
  exercises: ExerciseRow[];
  onSaved: () => void;
}) {
  const { preferences } = usePreferences();
  const unit = preferences.weight_unit;
  const [name, setName] = useState(template?.name ?? `Workout ${String.fromCharCode(65 + programme.templates.length)}`);
  const [notes, setNotes] = useState(template?.notes ?? "");
  const [timer, setTimer] = useState(
    template?.rest_timer_enabled === null || !template ? "follow" : template.rest_timer_enabled ? "on" : "off",
  );
  const [items, setItems] = useState<Item[]>(
    () => template?.exercises.map((e) => ({ ...e, key: newKey(), sets: e.sets.map((s) => ({ ...s })) })) ?? [],
  );
  const [picker, setPicker] = useState<{ mode: "add" } | { mode: "swap"; key: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const library = useMemo(() => libraryExercises(exercises), [exercises]);

  const update = (key: string, change: (item: Item) => Item) =>
    setItems((list) => list.map((i) => (i.key === key ? change(i) : i)));
  const move = (index: number, by: number) =>
    setItems((list) => {
      const next = [...list];
      const [it] = next.splice(index, 1);
      next.splice(index + by, 0, it);
      return next;
    });

  const pick = (e: ExerciseRow) => {
    if (picker?.mode === "swap") {
      update(picker.key, (i) => {
        const old = byId.get(i.exercise_id);
        const sameKind = isTimed(old) === isTimed(e);
        return { ...i, exercise_id: e.id, sets: sameKind ? i.sets : defaultSets(e) };
      });
      toast.success(`Swapped in ${e.name}.`);
    } else {
      setItems((list) => [
        ...list,
        {
          key: newKey(),
          exercise_id: e.id,
          superset_group: null,
          rest_seconds: null,
          notes: null,
          sets: defaultSets(e),
        },
      ]);
    }
    setPicker(null);
  };

  const save = () =>
    startTransition(async () => {
      const res = await saveTemplate(
        programme.id,
        {
          name,
          notes: notes.trim() || null,
          rest_timer_enabled: timer === "follow" ? null : timer === "on",
          exercises: items.map((i) => ({
            exercise_id: i.exercise_id,
            superset_group: i.superset_group,
            rest_seconds: i.rest_seconds,
            notes: i.notes,
            sets: i.sets,
          })),
        },
        template?.id ?? null,
      );
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${name.trim()} saved.`);
        onSaved();
      }
    });

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Something went wrong. Try again.");
      else {
        toast.success(done);
        onSaved();
      }
    });

  if (picker) {
    const current = picker.mode === "swap" ? byId.get(items.find((i) => i.key === picker.key)!.exercise_id) : undefined;
    return (
      <ExercisePicker
        title={current ? `Swap ${current.name}` : "Add an exercise"}
        suggestions={current ? swapCandidates(current, library) : []}
        library={library}
        onPick={pick}
        onBack={() => setPicker(null)}
      />
    );
  }

  const programmeTimer = programme.rest_timer_enabled
    ? `on, ${programme.default_rest_seconds} s between sets`
    : "N/A, no rest timer";

  return (
    <div className="space-y-5">
      <DialogHeader>
        <DialogTitle>{template ? `Edit ${template.name}` : "New workout"}</DialogTitle>
        <DialogDescription>
          Change exercises by hand, or use Swap for a suggested alternative. Logged workouts aren&apos;t changed.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="template-name">Workout name</Label>
          <Input
            id="template-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            className="h-11 rounded-xl"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="template-timer">Rest timer</Label>
          <NativeSelect
            id="template-timer"
            value={timer}
            onChange={setTimer}
            options={[
              { value: "follow", label: `Programme setting (${programme.rest_timer_enabled ? "on" : "N/A"})` },
              { value: "on", label: "On for this workout" },
              { value: "off", label: "N/A, no rest timer" },
            ]}
          />
          <p className="text-xs text-muted-foreground">Programme: {programmeTimer}.</p>
        </div>
      </div>

      <ol className="space-y-3" aria-label="Exercises in this workout">
        {items.map((item, index) => {
          const ex = byId.get(item.exercise_id);
          const timed = isTimed(ex);
          const label = ex?.name ?? "Removed exercise";
          return (
            <li key={item.key} className="space-y-3 rounded-2xl border p-3" data-testid="template-exercise">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium" data-testid="template-exercise-name">
                    {index + 1}. {label}
                  </p>
                  {ex && <p className="text-xs text-muted-foreground">{equipmentLabels[ex.equipment]}</p>}
                </div>
                <div className="-ml-2 flex gap-1 sm:ml-0">
                  <IconButton label={`Move ${label} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowUp />
                  </IconButton>
                  <IconButton
                    label={`Move ${label} down`}
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </IconButton>
                  <IconButton label={`Swap ${label}`} onClick={() => setPicker({ mode: "swap", key: item.key })}>
                    <Repeat />
                  </IconButton>
                  <IconButton
                    label={`Remove ${label}`}
                    onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}
                  >
                    <Trash2 />
                  </IconButton>
                </div>
              </div>

              <div className="space-y-2">
                <div className={`${setGrid} text-xs text-muted-foreground`} aria-hidden>
                  <span>Set</span>
                  <span>Type</span>
                  <span className={timed ? "col-span-2" : ""}>{timed ? "Seconds" : "Reps"}</span>
                  {!timed && <span>to</span>}
                  <span>{unit}</span>
                  <span />
                </div>
                {item.sets.map((set, si) => (
                  <fieldset key={si} className={setGrid}>
                    <legend className="sr-only">
                      {label} set {si + 1}
                    </legend>
                    <span className="text-sm text-muted-foreground" aria-hidden>
                      {si + 1}
                    </span>
                    <SmallSelect
                      label="Type"
                      compact
                      value={set.set_type}
                      options={setTypeOptions}
                      onChange={(v) =>
                        update(item.key, (i) => ({
                          ...i,
                          sets: i.sets.map((s, k) => (k === si ? { ...s, set_type: v as SetType } : s)),
                        }))
                      }
                    />
                    {timed ? (
                      <SmallNumber
                        label="Seconds"
                        compact
                        wide
                        value={set.target_duration_seconds}
                        onChange={(v) =>
                          update(item.key, (i) => ({
                            ...i,
                            sets: i.sets.map((s, k) => (k === si ? { ...s, target_duration_seconds: v } : s)),
                          }))
                        }
                      />
                    ) : (
                      <>
                        <SmallNumber
                          label="Reps from"
                          compact
                          value={set.target_reps_min}
                          onChange={(v) =>
                            update(item.key, (i) => ({
                              ...i,
                              sets: i.sets.map((s, k) => (k === si ? { ...s, target_reps_min: v } : s)),
                            }))
                          }
                        />
                        <SmallNumber
                          label="Reps to"
                          compact
                          value={set.target_reps_max}
                          onChange={(v) =>
                            update(item.key, (i) => ({
                              ...i,
                              sets: i.sets.map((s, k) => (k === si ? { ...s, target_reps_max: v } : s)),
                            }))
                          }
                        />
                      </>
                    )}
                    <SmallNumber
                      label={`Target ${unit}`}
                      compact
                      step="0.5"
                      value={
                        set.target_weight_kg === null
                          ? null
                          : round(unit === "lb" ? kgToLb(set.target_weight_kg) : set.target_weight_kg, 1)
                      }
                      decimal
                      onChange={(v) =>
                        update(item.key, (i) => ({
                          ...i,
                          sets: i.sets.map((s, k) =>
                            k === si
                              ? { ...s, target_weight_kg: v === null ? null : round(unit === "lb" ? lbToKg(v) : v, 2) }
                              : s,
                          ),
                        }))
                      }
                    />
                    <IconButton
                      label={`Remove set ${si + 1} of ${label}`}
                      disabled={item.sets.length === 1}
                      onClick={() => update(item.key, (i) => ({ ...i, sets: i.sets.filter((_, k) => k !== si) }))}
                    >
                      <X />
                    </IconButton>
                  </fieldset>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 rounded-xl"
                  disabled={item.sets.length >= 20}
                  onClick={() =>
                    update(item.key, (i) => ({ ...i, sets: [...i.sets, { ...i.sets[i.sets.length - 1] }] }))
                  }
                >
                  <Plus aria-hidden /> Add set
                </Button>
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <SmallNumber
                  label="Rest (seconds)"
                  placeholder="Default"
                  value={item.rest_seconds}
                  onChange={(v) =>
                    update(item.key, (i) => ({ ...i, rest_seconds: v === null ? null : Math.min(v, 3600) }))
                  }
                />
                <SmallSelect
                  label="Superset"
                  value={item.superset_group === null ? "" : String(item.superset_group)}
                  options={[
                    { value: "", label: "None" },
                    ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `Superset ${n}` })),
                  ]}
                  onChange={(v) => update(item.key, (i) => ({ ...i, superset_group: v ? Number(v) : null }))}
                />
              </div>
            </li>
          );
        })}
      </ol>
      {items.length === 0 && (
        <p className="text-sm text-muted-foreground">No exercises yet. Add the ones you want for this workout.</p>
      )}

      <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setPicker({ mode: "add" })}>
        <Plus aria-hidden /> Add exercise
      </Button>

      <div className="space-y-1.5">
        <Label htmlFor="template-notes">Notes (optional)</Label>
        <textarea
          id="template-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={1000}
          rows={2}
          className="w-full rounded-xl border bg-card px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 rounded-xl" disabled={pending} onClick={save}>
          Save workout
        </Button>
        {template && (
          <>
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-xl"
              disabled={pending}
              onClick={() => act(() => duplicateTemplate(template.id), `Copied ${template.name}.`)}
            >
              <Copy aria-hidden /> Duplicate
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-xl"
              disabled={pending}
              onClick={() => act(() => removeTemplate(template.id), `${template.name} removed.`)}
            >
              <Trash2 aria-hidden /> Remove workout
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function ExercisePicker({
  title,
  suggestions,
  library,
  onPick,
  onBack,
}: {
  title: string;
  suggestions: ExerciseRow[];
  library: ExerciseRow[];
  onPick: (e: ExerciseRow) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState("");
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.closest('[role="dialog"]')?.scrollTo(0, 0);
  }, []);
  const results = useMemo(() => filterExercises(library, { query }).slice(0, 40), [library, query]);
  const row = (e: ExerciseRow) => (
    <li key={e.id}>
      <button
        type="button"
        onClick={() => onPick(e)}
        className="flex min-h-11 w-full flex-col items-start rounded-xl px-3 py-2 text-left hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="font-medium">{e.name}</span>
        <span className="text-xs text-muted-foreground">{equipmentLabels[e.equipment]}</span>
      </button>
    </li>
  );
  return (
    <div className="space-y-4" ref={top}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>Pick from the exercise library.</DialogDescription>
      </DialogHeader>
      <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={onBack}>
        <ArrowLeft aria-hidden /> Back to workout
      </Button>
      {suggestions.length > 0 && !query && (
        <section aria-labelledby="swap-suggestions">
          <h3 id="swap-suggestions" className="px-3 pb-1 text-sm font-medium">
            Suggested swaps (same main muscle)
          </h3>
          <ul className="divide-y" data-testid="swap-suggestions">
            {suggestions.map(row)}
          </ul>
        </section>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="picker-search">Search exercises</Label>
        <Input
          id="picker-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-11 rounded-xl text-base"
          maxLength={80}
        />
      </div>
      <ul className="max-h-80 divide-y overflow-y-auto" aria-label="Exercise results">
        {results.map(row)}
      </ul>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-11 rounded-xl"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function SmallNumber({
  label,
  value,
  onChange,
  placeholder,
  step = "1",
  decimal = false,
  compact = false,
  wide = false,
}: {
  label: string;
  compact?: boolean;
  wide?: boolean;
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  step?: string;
  decimal?: boolean;
}) {
  const input = (
    <Input
      aria-label={compact ? label : undefined}
      type="number"
      inputMode={decimal ? "decimal" : "numeric"}
      min={0}
      step={step}
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw.trim() === "") return onChange(null);
        const n = Number(raw);
        if (Number.isFinite(n)) onChange(decimal ? Math.max(0, n) : toInt(raw));
      }}
      className={`h-11 rounded-xl text-base text-foreground ${compact ? "w-full px-1 text-center" : "w-24 px-2"}`}
    />
  );
  if (compact) return wide ? <div className="col-span-2">{input}</div> : input;
  return (
    <label className="space-y-1 text-xs text-muted-foreground">
      <span className="block">{label}</span>
      {input}
    </label>
  );
}

function SmallSelect({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
  compact?: boolean;
}) {
  const select = (
    <select
      aria-label={compact ? label : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-11 rounded-xl border bg-card px-2 text-sm text-foreground shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${compact ? "w-full min-w-0 px-1 text-xs" : ""}`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  if (compact) return select;
  return (
    <label className="space-y-1 text-xs text-muted-foreground">
      <span className="block">{label}</span>
      {select}
    </label>
  );
}
