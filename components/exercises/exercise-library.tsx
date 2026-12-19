"use client";

import { useMemo, useState, useTransition } from "react";
import { ChevronRight, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removeExercise } from "@/app/(app)/exercises/actions";
import { NativeSelect } from "@/components/settings/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  equipmentLabels,
  equipmentTypes,
  filterExercises,
  libraryExercises,
  trackingTypeLabels,
  type Equipment,
  type ExerciseRow,
  type MuscleGroup,
} from "@/lib/domain/exercises";
import { ExerciseFormDialog } from "./exercise-form-dialog";
import { MuscleDiagram } from "./muscle-diagram";
import { useExerciseData } from "./use-exercise-data";

/** The searchable exercise library (§13). */
export function ExerciseLibrary() {
  const { data, reload } = useExerciseData();
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const [equipment, setEquipment] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; editing: ExerciseRow | null }>({ open: false, editing: null });

  const library = useMemo(() => (data ? libraryExercises(data.exercises) : []), [data]);
  const results = useMemo(
    () =>
      filterExercises(library, {
        query,
        muscleId: muscle || null,
        equipment: (equipment || null) as Equipment | null,
      }),
    [library, query, muscle, equipment],
  );

  if (!data) return <Skeleton className="h-96 rounded-2xl" aria-label="Loading exercises" />;

  const muscleById = new Map(data.muscles.map((m) => [m.id, m]));
  const open = openId ? (data.exercises.find((e) => e.id === openId) ?? null) : null;

  return (
    <div className="space-y-5">
      <Card className="shadow-soft">
        <CardContent className="space-y-3 pt-6">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="exercise-search" className="sr-only">
              Search exercises
            </label>
            <Input
              id="exercise-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search exercises"
              className="h-11 rounded-xl pl-9 text-base"
              maxLength={80}
            />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label htmlFor="muscle-filter" className="text-xs text-muted-foreground">
                Muscle group
              </label>
              <NativeSelect
                id="muscle-filter"
                value={muscle}
                onChange={setMuscle}
                options={[
                  { value: "", label: "All muscles" },
                  ...data.muscles.map((m) => ({ value: m.id, label: m.name })),
                ]}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="equipment-filter" className="text-xs text-muted-foreground">
                Equipment
              </label>
              <NativeSelect
                id="equipment-filter"
                value={equipment}
                onChange={setEquipment}
                options={[
                  { value: "", label: "All equipment" },
                  ...equipmentTypes.map((e) => ({ value: e, label: equipmentLabels[e] })),
                ]}
              />
            </div>
            <Button
              type="button"
              className="ml-auto h-11 rounded-xl"
              onClick={() => setForm({ open: true, editing: null })}
            >
              <Plus aria-hidden /> Add exercise
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-soft">
        <CardContent className="pt-4">
          <p className="px-3 pb-2 text-sm text-muted-foreground" role="status" data-testid="exercise-count">
            {results.length} {results.length === 1 ? "exercise" : "exercises"}
          </p>
          {results.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">
              Nothing matches. Try another name or filter, or add it as your own exercise.
            </p>
          ) : (
            <ul className="divide-y" aria-label="Exercises">
              {results.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(e.id)}
                    className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                    data-testid="exercise-row"
                  >
                    <span className="min-w-0 flex-1 space-y-0.5">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {e.name}
                        <OwnerBadge exercise={e} />
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {equipmentLabels[e.equipment]} ·{" "}
                        {e.primary
                          .map((id) => muscleById.get(id)?.name)
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ExerciseDetailDialog
        exercise={open}
        muscles={data.muscles}
        onOpenChange={(o) => !o && setOpenId(null)}
        onEdit={(ex) => {
          setOpenId(null);
          setForm({ open: true, editing: ex });
        }}
        onRemoved={() => {
          setOpenId(null);
          reload();
        }}
      />
      <ExerciseFormDialog
        open={form.open}
        editing={form.editing}
        muscles={data.muscles}
        onOpenChange={(o) => setForm((f) => ({ ...f, open: o }))}
        onSaved={(id) => {
          setForm({ open: false, editing: null });
          reload();
          setOpenId(id);
        }}
      />
    </div>
  );
}

function OwnerBadge({ exercise }: { exercise: ExerciseRow }) {
  if (!exercise.user_id) return null;
  return <Badge variant="secondary">{exercise.based_on_id ? "Your version" : "Yours"}</Badge>;
}

function ExerciseDetailDialog({
  exercise,
  muscles,
  onOpenChange,
  onEdit,
  onRemoved,
}: {
  exercise: ExerciseRow | null;
  muscles: MuscleGroup[];
  onOpenChange: (open: boolean) => void;
  onEdit: (exercise: ExerciseRow) => void;
  onRemoved: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const byId = new Map(muscles.map((m) => [m.id, m]));
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((m): m is MuscleGroup => !!m);

  const remove = (ex: ExerciseRow) =>
    startTransition(async () => {
      const res = await removeExercise(ex.id);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(ex.based_on_id ? "Original exercise restored." : `${ex.name} removed.`);
        onRemoved();
      }
    });

  return (
    <Dialog open={!!exercise} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {exercise && (
          <div className="space-y-4">
            <DialogHeader>
              <DialogTitle>{exercise.name}</DialogTitle>
              <DialogDescription>
                {equipmentLabels[exercise.equipment]} · {trackingTypeLabels[exercise.tracking_type].label}
                {exercise.is_unilateral && " · One side at a time"}
              </DialogDescription>
            </DialogHeader>
            <OwnerBadge exercise={exercise} />
            <MuscleDiagram primary={pick(exercise.primary)} secondary={pick(exercise.secondary)} />
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Primary muscles</dt>
                <dd data-testid="primary-muscles">
                  {pick(exercise.primary)
                    .map((m) => m.name)
                    .join(", ")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Secondary muscles</dt>
                <dd>
                  {pick(exercise.secondary)
                    .map((m) => m.name)
                    .join(", ") || "None"}
                </dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">{trackingTypeLabels[exercise.tracking_type].help}</p>
            {exercise.instructions && <p className="text-sm whitespace-pre-line">{exercise.instructions}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => onEdit(exercise)}>
                <Pencil aria-hidden /> Edit
              </Button>
              {exercise.user_id && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-xl"
                  disabled={pending}
                  onClick={() => remove(exercise)}
                >
                  {exercise.based_on_id ? (
                    <>
                      <RotateCcw aria-hidden /> Restore original
                    </>
                  ) : (
                    <>
                      <Trash2 aria-hidden /> Remove
                    </>
                  )}
                </Button>
              )}
            </div>
            {!exercise.user_id && (
              <p className="text-xs text-muted-foreground">
                Editing a built-in exercise saves your own version. You can restore the original at any time.
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
