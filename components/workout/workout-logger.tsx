"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, ChevronDown, Cloud, CloudOff, Minus, Plus, Timer, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { useExerciseData } from "@/components/exercises/use-exercise-data";
import { usePreferences } from "@/components/providers/preferences-provider";
import { ExercisePicker } from "@/components/training/template-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { libraryExercises } from "@/lib/domain/exercises";
import type { SetType } from "@/lib/domain/programmes";
import { formatWeight, kgToLb, lbToKg, round, type WeightUnit } from "@/lib/domain/units";
import {
  completeSet,
  defaultRestTimer,
  draftExercise,
  emptySet,
  exerciseIsComplete,
  fillFromPrevious,
  formatDuration,
  matchPrevious,
  setIsFilled,
  stepWeight,
  trackingFields,
  type DraftExercise,
  type DraftSet,
  type PreviousSet,
  type WorkoutDraft,
} from "@/lib/domain/workout";
import { savePersonalRecords } from "@/app/(app)/training/actions";
import { recordLabels, recordsBeatenBySet, workoutRecords, type Bests } from "@/lib/domain/records";
import { weightStepOptions } from "@/lib/preferences/types";
import { useBests, usePreviousSets, useWorkout, type SyncState } from "./use-workout";
import { formatRecord, WorkoutSummaryView, type SummaryRecord } from "./workout-summary";

type Field = (typeof trackingFields)[keyof typeof trackingFields][number];

const newId = () => crypto.randomUUID();

/** Seconds since start, ticking once a second. */
function useElapsed(startedAt: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt ? Math.max(0, (now - new Date(startedAt).getTime()) / 1000) : 0;
}

const fieldLabel = (f: Field, unit: WeightUnit) =>
  ({
    weight_kg: unit,
    added_weight_kg: `+${unit}`,
    assistance_kg: `−${unit}`,
    reps: "Reps",
    duration_seconds: "Secs",
    distance_m: "Metres",
  })[f];

const fieldName = (f: Field, unit: WeightUnit) =>
  ({
    weight_kg: `Weight (${unit})`,
    added_weight_kg: `Added weight (${unit})`,
    assistance_kg: `Assistance (${unit})`,
    reps: "Reps",
    duration_seconds: "Seconds",
    distance_m: "Distance (metres)",
  })[f];

const isWeight = (f: Field) => f === "weight_kg" || f === "added_weight_kg" || f === "assistance_kg";

function describePrevious(p: PreviousSet | null, fields: Field[], unit: WeightUnit, locale: string): string {
  if (!p) return "–";
  const parts = fields.map((f) => {
    const v = p[f];
    if (v === null) return null;
    if (isWeight(f)) return formatWeight(v, unit, locale).replace(` ${unit}`, "");
    return String(v);
  });
  if (parts.every((x) => x === null)) return "–";
  return parts.map((x) => x ?? "–").join(" × ");
}

/** The live workout screen (§14). */
export function WorkoutLogger() {
  const { loading, draft, sync, update, finish, discard } = useWorkout();
  const { data: library } = useExerciseData();
  const [finished, setFinished] = useState<{ draft: WorkoutDraft; end: Date; records: SummaryRecord[] } | null>(null);
  const router = useRouter();

  if (finished)
    return (
      <WorkoutSummaryView
        draft={finished.draft}
        end={finished.end}
        records={finished.records}
        onDone={() => {
          setFinished(null);
          router.push("/training");
        }}
      />
    );
  if (loading) return <Skeleton className="h-96 rounded-2xl" aria-label="Loading your workout" />;
  if (!draft)
    return (
      <Card className="shadow-soft">
        <CardContent className="space-y-3 pt-6">
          <h1 className="text-xl font-semibold">No workout in progress</h1>
          <p className="text-sm text-muted-foreground">
            Start one from this week&apos;s plan, or start an empty workout.
          </p>
          <Button asChild className="h-11 rounded-xl">
            <Link href="/training">Go to training</Link>
          </Button>
        </CardContent>
      </Card>
    );

  return (
    <LoggerBody
      draft={draft}
      sync={sync}
      update={update}
      library={library?.exercises ?? null}
      onFinish={async (bests) => {
        const end = new Date();
        const res = await finish(end);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        const records = res.draft.exercises.flatMap((ex) =>
          workoutRecords(ex.sets, ex.tracking_type, bests.get(ex.exercise_id) ?? {}).map((r) => ({
            ...r,
            exercise: ex,
          })),
        );
        const saved = await savePersonalRecords(
          records.map((r) => ({
            exercise_id: r.exercise.exercise_id,
            workout_set_id: r.set_id,
            record_type: r.type,
            value: r.value,
            reps: r.reps,
            weight_kg: r.weight_kg,
            achieved_at: r.exercise.sets.find((x) => x.id === r.set_id)?.completed_at ?? end.toISOString(),
          })),
        ).catch(() => ({ ok: false as const, error: "" }));
        if (!saved.ok) toast.error("The workout is saved, but its personal records couldn't be saved.");
        setFinished({
          draft: res.draft,
          end,
          records: records
            .filter((r) => r.beatPrevious)
            .map((r) => ({
              exercise: r.exercise.exercise_name,
              type: r.type,
              value: r.value,
              tracking: r.exercise.tracking_type,
            })),
        });
      }}
      onDiscard={async () => {
        await discard();
        toast.success("Workout discarded.");
      }}
    />
  );
}

function LoggerBody({
  draft,
  sync,
  update,
  library,
  onFinish,
  onDiscard,
}: {
  draft: WorkoutDraft;
  sync: SyncState;
  update: (change: (d: WorkoutDraft) => WorkoutDraft) => void;
  library: Parameters<typeof libraryExercises>[0] | null;
  onFinish: (bests: Map<string, Bests>) => Promise<void>;
  onDiscard: () => Promise<void>;
}) {
  const { preferences: p } = usePreferences();
  const unit = p.weight_unit;
  const elapsed = useElapsed(draft.started_at);
  const previous = usePreviousSets(
    draft.exercises.map((e) => e.exercise_id),
    draft.id,
  );
  const bests = useBests(draft.exercises.map((e) => e.exercise_id));
  const [picking, setPicking] = useState(false);
  const [confirm, setConfirm] = useState<"finish" | "discard" | null>(null);
  const [pending, startTransition] = useTransition();
  const lib = useMemo(() => (library ? libraryExercises(library) : []), [library]);

  const doneSets = draft.exercises.reduce((t, e) => t + e.sets.filter((s) => s.is_completed).length, 0);
  const allSets = draft.exercises.reduce((t, e) => t + e.sets.length, 0);

  const editExercise = (id: string, change: (e: DraftExercise) => DraftExercise) =>
    update((d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === id ? change(e) : e)) }));

  return (
    <div className="space-y-4 pb-8">
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 border-b md:top-0 bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold">{draft.name}</h1>
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              <span>
                <span className="sr-only">Duration </span>
                <time data-testid="workout-duration">{formatDuration(elapsed)}</time>
              </span>
              <span data-testid="sets-done">
                {doneSets} of {allSets} sets done
              </span>
              <SyncBadge sync={sync} />
            </p>
          </div>
          <Button type="button" className="h-11 rounded-xl" onClick={() => setConfirm("finish")}>
            Finish
          </Button>
        </div>
        <RestBar draft={draft} update={update} />
      </div>

      {draft.exercises.length === 0 && (
        <p className="text-sm text-muted-foreground">No exercises yet. Add the first one to start logging.</p>
      )}

      {draft.exercises.map((ex) => (
        <ExerciseCard
          key={ex.id}
          exercise={ex}
          previous={previous.get(ex.exercise_id) ?? []}
          unit={unit}
          locale={p.locale}
          onChange={(change) => editExercise(ex.id, change)}
          bests={bests.get(ex.exercise_id) ?? {}}
          step={p.weight_step_kg}
          onComplete={(set) => update((d) => completeSet(d, ex.id, set, new Date()))}
          onRemove={() => update((d) => ({ ...d, exercises: d.exercises.filter((e) => e.id !== ex.id) }))}
        />
      ))}

      <Button
        type="button"
        variant="outline"
        className="h-11 w-full rounded-xl"
        disabled={!library}
        onClick={() => setPicking(true)}
      >
        <Plus aria-hidden /> Add exercise
      </Button>

      <WorkoutSettings draft={draft} update={update} />

      <div className="space-y-1.5">
        <label htmlFor="workout-notes" className="text-sm font-medium">
          Workout notes (optional)
        </label>
        <textarea
          id="workout-notes"
          value={draft.notes ?? ""}
          maxLength={2000}
          rows={2}
          onChange={(e) => update((d) => ({ ...d, notes: e.target.value || null }))}
          className="w-full rounded-xl border bg-card px-3 py-2 text-base shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 rounded-xl" onClick={() => setConfirm("finish")}>
          Finish workout
        </Button>
        <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={() => setConfirm("discard")}>
          <Trash2 aria-hidden /> Discard workout
        </Button>
      </div>

      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          {picking && (
            <ExercisePicker
              title="Add an exercise"
              suggestions={[]}
              library={lib}
              onBack={() => setPicking(false)}
              onPick={(e) => {
                update((d) => ({ ...d, exercises: [...d.exercises, draftExercise(e, newId)] }));
                setPicking(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          {confirm === "finish" ? (
            <>
              <DialogHeader>
                <DialogTitle>Finish workout?</DialogTitle>
                <DialogDescription>
                  {doneSets === 0
                    ? "No sets are ticked yet, so there's nothing to save. Tick the sets you did first."
                    : allSets > doneSets
                      ? `${allSets - doneSets} unticked ${allSets - doneSets === 1 ? "set" : "sets"} will be left out.`
                      : "Every set is ticked."}
                </DialogDescription>
              </DialogHeader>
              <Button
                type="button"
                className="h-11 rounded-xl"
                disabled={pending || doneSets === 0}
                onClick={() => startTransition(() => onFinish(bests))}
              >
                Save and finish
              </Button>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Discard this workout?</DialogTitle>
                <DialogDescription>The sets you&apos;ve logged in this workout won&apos;t be kept.</DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  className="h-11 rounded-xl"
                  disabled={pending}
                  onClick={() => startTransition(onDiscard)}
                >
                  Discard workout
                </Button>
                <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setConfirm(null)}>
                  Keep logging
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The running rest: a countdown with −15 s, +15 s and Skip, that says when rest is over. */
function RestBar({
  draft,
  update,
}: {
  draft: WorkoutDraft;
  update: (change: (d: WorkoutDraft) => WorkoutDraft) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const until = draft.rest_until ? new Date(draft.rest_until).getTime() : null;
  const left = until === null ? null : Math.ceil((until - now) / 1000);
  const announced = useRef<string | null>(null);

  useEffect(() => {
    if (until === null || !draft.rest_until) return;
    const key = draft.rest_until;
    const t = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) clearInterval(t);
      // Only announce a rest that ended just now, not one that ended while the page was closed.
      if (current >= until && current - until < 5000 && announced.current !== key) {
        announced.current = key;
        toast("Rest over. Time for the next set.", { icon: <Timer className="size-4" aria-hidden /> });
        if ("vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
      }
    }, 250);
    return () => clearInterval(t);
  }, [until, draft.rest_until]);

  if (left === null || left <= 0) return null;
  const shift = (seconds: number) =>
    update((d) => {
      if (!d.rest_until) return d;
      const next = new Date(d.rest_until).getTime() + seconds * 1000;
      return next <= Date.now()
        ? { ...d, rest_until: null, rest_total: null }
        : { ...d, rest_until: new Date(next).toISOString(), rest_total: Math.max(0, (d.rest_total ?? 0) + seconds) };
    });
  const total = draft.rest_total ?? left;
  return (
    <div className="mt-3 space-y-2" role="timer" aria-label="Rest countdown" data-testid="rest-timer">
      <div className="flex items-center gap-2">
        <Timer className="size-4 text-training" aria-hidden />
        <span className="text-sm">Rest</span>
        <span className="text-lg font-semibold tabular-nums" data-testid="rest-left">
          {formatDuration(left)}
        </span>
        <div className="ml-auto flex gap-1">
          <Button type="button" variant="outline" className="h-11 rounded-xl px-3" onClick={() => shift(-15)}>
            −15s
          </Button>
          <Button type="button" variant="outline" className="h-11 rounded-xl px-3" onClick={() => shift(15)}>
            +15s
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-11 rounded-xl px-3"
            onClick={() => update((d) => ({ ...d, rest_until: null, rest_total: null }))}
          >
            Skip
          </Button>
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full rounded-full bg-training transition-[width] duration-200"
          style={{ width: `${Math.min(100, Math.max(0, (left / Math.max(1, total)) * 100))}%` }}
        />
      </div>
    </div>
  );
}

const restChoices = [30, 45, 60, 90, 120, 150, 180, 240, 300];

/** Rest timer (on with a time, or N/A) and quick weight step, changeable mid-workout (owner's Phase 3 answer). */
function WorkoutSettings({
  draft,
  update,
}: {
  draft: WorkoutDraft;
  update: (change: (d: WorkoutDraft) => WorkoutDraft) => void;
}) {
  const { preferences: p, update: savePreference } = usePreferences();
  const timer = draft.rest_timer ?? defaultRestTimer;
  const value = timer.enabled ? String(timer.working_seconds) : "off";
  const options = [
    { value: "off", label: "N/A, no rest timer" },
    ...[...new Set([...restChoices, timer.working_seconds])]
      .sort((a, b) => a - b)
      .map((sec) => ({ value: String(sec), label: `${formatDuration(sec)} between sets` })),
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1.5 text-sm font-medium">
        <span className="block">Rest timer</span>
        <select
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            update((d) => ({
              ...d,
              rest_timer:
                v === "off" ? { ...timer, enabled: false } : { ...timer, enabled: true, working_seconds: Number(v) },
              ...(v === "off" ? { rest_until: null, rest_total: null } : {}),
            }));
          }}
          className="h-11 w-full rounded-xl border bg-card px-3 text-base font-normal shadow-xs"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="block text-xs font-normal text-muted-foreground">
          Warm-ups rest {formatDuration(timer.warmup_seconds)}. Exercises with their own rest in the programme keep it.
        </span>
      </label>
      <label className="space-y-1.5 text-sm font-medium">
        <span className="block">Quick weight buttons</span>
        <select
          value={String(p.weight_step_kg)}
          onChange={(e) => void savePreference({ weight_step_kg: Number(e.target.value) })}
          className="h-11 w-full rounded-xl border bg-card px-3 text-base font-normal shadow-xs"
        >
          {weightStepOptions(p.weight_unit, p.weight_step_kg).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function SyncBadge({ sync }: { sync: SyncState }) {
  if (sync === "saved")
    return (
      <span className="inline-flex items-center gap-1" data-testid="sync-state">
        <Cloud className="size-3.5" aria-hidden /> Saved
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1" data-testid="sync-state">
      <CloudOff className="size-3.5" aria-hidden /> {sync === "saving" ? "Saving…" : "Saved on this device"}
    </span>
  );
}

const setLabel = (sets: DraftSet[], i: number) => {
  const s = sets[i];
  if (s.set_type === "warmup") return "W";
  if (s.set_type === "drop") return "D";
  return String(sets.slice(0, i + 1).filter((x) => x.set_type === "working").length);
};

function ExerciseCard({
  exercise,
  previous,
  unit,
  locale,
  onChange,
  onRemove,
  bests,
  step,
  onComplete,
}: {
  exercise: DraftExercise;
  previous: PreviousSet[];
  unit: WeightUnit;
  locale: string;
  onChange: (change: (e: DraftExercise) => DraftExercise) => void;
  onRemove: () => void;
  bests: Bests;
  step: number;
  onComplete: (set: DraftSet) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const fields = trackingFields[exercise.tracking_type];
  const matched = matchPrevious(exercise.sets, previous);
  const complete = exerciseIsComplete(exercise);
  const currentIndex = exercise.sets.findIndex((s) => !s.is_completed);
  const stepText = String(unit === "lb" ? round(kgToLb(step), 1) : step);

  const setSet = (id: string, change: (s: DraftSet) => DraftSet) =>
    onChange((e) => ({ ...e, sets: e.sets.map((s) => (s.id === id ? change(s) : s)) }));

  const toggle = (set: DraftSet, prev: PreviousSet | null) => {
    if (set.is_completed) return setSet(set.id, (s) => ({ ...s, is_completed: false, completed_at: null }));
    const filled = fillFromPrevious(set, prev, exercise.tracking_type);
    if (!setIsFilled(filled, exercise.tracking_type)) {
      toast.error(fields.includes("reps") ? "Enter the reps first." : "Enter the time first.");
      return;
    }
    onComplete(filled);
    for (const r of recordsBeatenBySet({ ...filled, is_completed: true }, exercise.tracking_type, bests, exercise.sets))
      toast.success(
        `New personal record: ${recordLabels[r.type]}, ${formatRecord(r.type, r.value, exercise.tracking_type, unit, locale)}`,
        {
          icon: <Trophy className="size-4" aria-hidden />,
        },
      );
  };

  const display = (f: Field, v: number | null) =>
    v === null ? "" : isWeight(f) && unit === "lb" ? String(round(kgToLb(v), 1)) : String(v);
  const store = (f: Field, raw: string): number | null => {
    if (raw.trim() === "") return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return null;
    if (isWeight(f)) return round(unit === "lb" ? lbToKg(n) : n, 2);
    return Math.round(n);
  };

  const grid =
    fields.length === 2
      ? "grid grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,4.5rem)_minmax(0,4.5rem)_2.75rem] items-center gap-1.5"
      : "grid grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,6rem)_2.75rem] items-center gap-1.5";

  return (
    <Card className="shadow-soft" data-testid="log-exercise">
      <CardContent className="space-y-3 pt-5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="flex flex-wrap items-center gap-2 font-semibold">
              {complete && <CheckCircle2 className="size-5 text-training" aria-label="Exercise complete" />}
              <span data-testid="log-exercise-name">{exercise.exercise_name}</span>
              {exercise.superset_group && <Badge variant="secondary">Superset {exercise.superset_group}</Badge>}
            </h2>
            <p className="text-xs text-muted-foreground" data-testid="previous-summary">
              {previous.length
                ? `Last time: ${previous
                    .filter((x) => x.set_type !== "warmup")
                    .map((x) => describePrevious(x, fields, unit, locale))
                    .join(", ")}`
                : "No previous session with this exercise."}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 rounded-xl"
            aria-label={`Remove ${exercise.exercise_name}`}
            onClick={onRemove}
          >
            <Trash2 />
          </Button>
        </div>

        <div className={`${grid} text-xs text-muted-foreground`} aria-hidden>
          <span>Set</span>
          <span>Previous</span>
          {fields.map((f) => (
            <span key={f}>{fieldLabel(f, unit)}</span>
          ))}
          <span className="text-center">Done</span>
        </div>

        <ol className="space-y-1.5" aria-label={`${exercise.exercise_name} sets`}>
          {exercise.sets.map((set, i) => {
            const prev = matched[i];
            const label = setLabel(exercise.sets, i);
            const name = `${exercise.exercise_name} set ${i + 1}`;
            const showSteps = i === currentIndex || open === set.id;
            return (
              <li
                key={set.id}
                className={`space-y-1.5 rounded-xl p-1 ${set.is_completed ? "bg-training/10" : ""}`}
                data-testid="log-set"
                data-done={set.is_completed}
              >
                <div className={grid}>
                  <button
                    type="button"
                    className="flex h-11 items-center justify-center gap-0.5 rounded-lg text-sm font-medium hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                    aria-label={`${name} options`}
                    aria-expanded={open === set.id}
                    onClick={() => setOpen((o) => (o === set.id ? null : set.id))}
                  >
                    {label}
                    <ChevronDown className="size-3" aria-hidden />
                  </button>
                  <span className="truncate text-sm text-muted-foreground" data-testid="previous-set">
                    {describePrevious(prev, fields, unit, locale)}
                  </span>
                  {fields.map((f) => (
                    <Input
                      key={f}
                      type="number"
                      inputMode={isWeight(f) || f === "distance_m" ? "decimal" : "numeric"}
                      min={0}
                      step={isWeight(f) ? "any" : "1"}
                      aria-label={`${name} ${fieldName(f, unit)}`}
                      placeholder={
                        prev?.[f] !== null && prev?.[f] !== undefined
                          ? display(f, prev[f])
                          : f === "reps" && set.target_reps_max
                            ? set.target_reps_min === set.target_reps_max
                              ? String(set.target_reps_max)
                              : `${set.target_reps_min ?? ""}-${set.target_reps_max}`
                            : f === "duration_seconds" && set.target_duration_seconds
                              ? String(set.target_duration_seconds)
                              : ""
                      }
                      value={display(f, set[f])}
                      onChange={(e) => setSet(set.id, (s) => ({ ...s, [f]: store(f, e.target.value) }))}
                      className="h-11 rounded-xl px-1 text-center text-base"
                    />
                  ))}
                  <Button
                    type="button"
                    variant={set.is_completed ? "default" : "outline"}
                    size="icon"
                    className="size-11 rounded-xl"
                    aria-label={set.is_completed ? `Undo ${name}` : `Complete ${name}`}
                    aria-pressed={set.is_completed}
                    onClick={() => toggle(set, prev)}
                  >
                    <Check />
                  </Button>
                </div>

                {showSteps && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-10">
                    {fields
                      .filter((f) => isWeight(f))
                      .map((f) => (
                        <StepButtons
                          key={f}
                          label={`${fieldName(f, unit)} for ${name}`}
                          stepText={stepText}
                          onStep={(dir) =>
                            setSet(set.id, (s) => ({ ...s, [f]: stepWeight(s[f] ?? prev?.[f] ?? null, dir * step) }))
                          }
                        />
                      ))}
                    {fields.includes("reps") && (
                      <StepButtons
                        label={`Reps for ${name}`}
                        stepText="1"
                        onStep={(dir) =>
                          setSet(set.id, (s) => ({ ...s, reps: Math.max(0, (s.reps ?? prev?.reps ?? 0) + dir) }))
                        }
                      />
                    )}
                  </div>
                )}

                {open === set.id && (
                  <SetDetails
                    set={set}
                    name={name}
                    canRemove={exercise.sets.length > 1}
                    onChange={(change) => setSet(set.id, change)}
                    onRemove={() => {
                      setOpen(null);
                      onChange((e) => ({ ...e, sets: e.sets.filter((s) => s.id !== set.id) }));
                    }}
                  />
                )}
              </li>
            );
          })}
        </ol>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            className="h-11 rounded-xl"
            onClick={() =>
              onChange((e) => {
                const last = e.sets[e.sets.length - 1];
                const next = emptySet(newId(), last?.set_type === "warmup" ? "working" : (last?.set_type ?? "working"));
                return {
                  ...e,
                  sets: [
                    ...e.sets,
                    {
                      ...next,
                      target_reps_min: last?.target_reps_min ?? null,
                      target_reps_max: last?.target_reps_max ?? null,
                      target_duration_seconds: last?.target_duration_seconds ?? null,
                    },
                  ],
                };
              })
            }
          >
            <Plus aria-hidden /> Add set
          </Button>
        </div>
        <Input
          aria-label={`Notes for ${exercise.exercise_name}`}
          placeholder="Notes (optional)"
          value={exercise.notes ?? ""}
          maxLength={500}
          onChange={(e) => onChange((x) => ({ ...x, notes: e.target.value || null }))}
          className="h-11 rounded-xl text-base"
        />
      </CardContent>
    </Card>
  );
}

function StepButtons({ label, stepText, onStep }: { label: string; stepText: string; onStep: (dir: 1 | -1) => void }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        className="h-11 min-w-11 rounded-xl px-2"
        aria-label={`Decrease ${label} by ${stepText}`}
        onClick={() => onStep(-1)}
      >
        <Minus aria-hidden />
        {stepText}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-11 min-w-11 rounded-xl px-2"
        aria-label={`Increase ${label} by ${stepText}`}
        onClick={() => onStep(1)}
      >
        <Plus aria-hidden />
        {stepText}
      </Button>
    </span>
  );
}

function SetDetails({
  set,
  name,
  canRemove,
  onChange,
  onRemove,
}: {
  set: DraftSet;
  name: string;
  canRemove: boolean;
  onChange: (change: (s: DraftSet) => DraftSet) => void;
  onRemove: () => void;
}) {
  const num = (raw: string, min: number, max: number) => {
    if (raw.trim() === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 2) / 2)) : null;
  };
  return (
    <div className="grid grid-cols-2 gap-2 rounded-xl border p-3 sm:grid-cols-4" data-testid="set-details">
      <label className="space-y-1 text-xs text-muted-foreground">
        <span className="block">Set type</span>
        <select
          value={set.set_type}
          aria-label={`${name} type`}
          onChange={(e) => onChange((s) => ({ ...s, set_type: e.target.value as SetType }))}
          className="h-11 w-full rounded-xl border bg-card px-2 text-sm text-foreground"
        >
          <option value="warmup">Warm-up</option>
          <option value="working">Working</option>
          <option value="drop">Drop set</option>
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        <span className="block">Reps in reserve</span>
        <Input
          type="number"
          inputMode="decimal"
          min={0}
          max={10}
          step="0.5"
          aria-label={`${name} reps in reserve`}
          value={set.rir ?? ""}
          onChange={(e) => onChange((s) => ({ ...s, rir: num(e.target.value, 0, 10) }))}
          className="h-11 rounded-xl text-base text-foreground"
        />
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        <span className="block">RPE (optional)</span>
        <Input
          type="number"
          inputMode="decimal"
          min={1}
          max={10}
          step="0.5"
          aria-label={`${name} RPE`}
          value={set.rpe ?? ""}
          onChange={(e) => onChange((s) => ({ ...s, rpe: num(e.target.value, 1, 10) }))}
          className="h-11 rounded-xl text-base text-foreground"
        />
      </label>
      <label className="col-span-2 space-y-1 text-xs text-muted-foreground sm:col-span-1">
        <span className="block">Set notes</span>
        <Input
          aria-label={`${name} notes`}
          value={set.notes ?? ""}
          maxLength={500}
          onChange={(e) => onChange((s) => ({ ...s, notes: e.target.value || null }))}
          className="h-11 rounded-xl text-base text-foreground"
        />
      </label>
      {canRemove && (
        <Button
          type="button"
          variant="ghost"
          className="col-span-2 h-11 justify-start rounded-xl sm:col-span-4"
          onClick={onRemove}
        >
          <Trash2 aria-hidden /> Remove set
        </Button>
      )}
    </div>
  );
}
