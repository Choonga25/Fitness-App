"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveExercise } from "@/app/(app)/exercises/actions";
import { NativeSelect } from "@/components/settings/field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  equipmentLabels,
  equipmentTypes,
  trackingTypeLabels,
  trackingTypes,
  type Equipment,
  type ExerciseRow,
  type MuscleGroup,
  type TrackingType,
} from "@/lib/domain/exercises";
import { cn } from "@/lib/utils";
import { MuscleDiagram } from "./muscle-diagram";

/** Add an exercise, edit your own, or save your version of a built-in one (§13). */
export function ExerciseFormDialog({
  open,
  editing,
  muscles,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  editing: ExerciseRow | null;
  muscles: MuscleGroup[];
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {open && <ExerciseForm key={editing?.id ?? "new"} editing={editing} muscles={muscles} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function ExerciseForm({
  editing,
  muscles,
  onSaved,
}: {
  editing: ExerciseRow | null;
  muscles: MuscleGroup[];
  onSaved: (id: string) => void;
}) {
  const builtIn = editing && !editing.user_id;
  const [name, setName] = useState(editing?.name ?? "");
  const [equipment, setEquipment] = useState<Equipment>(editing?.equipment ?? "barbell");
  const [tracking, setTracking] = useState<TrackingType>(editing?.tracking_type ?? "weight_reps");
  const [unilateral, setUnilateral] = useState(editing?.is_unilateral ?? false);
  const [primary, setPrimary] = useState<string[]>(editing?.primary ?? []);
  const [secondary, setSecondary] = useState<string[]>(editing?.secondary ?? []);
  const [instructions, setInstructions] = useState(editing?.instructions ?? "");
  const [pending, startTransition] = useTransition();

  const toggle = (role: "primary" | "secondary", id: string) => {
    const [list, set, other, setOther] =
      role === "primary"
        ? [primary, setPrimary, secondary, setSecondary]
        : [secondary, setSecondary, primary, setPrimary];
    if (list.includes(id)) set(list.filter((x) => x !== id));
    else {
      set([...list, id]);
      // A muscle is primary or secondary, not both.
      if (other.includes(id)) setOther(other.filter((x) => x !== id));
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveExercise(
        {
          name,
          equipment,
          tracking_type: tracking,
          is_unilateral: unilateral,
          primary,
          secondary,
          instructions,
        },
        builtIn ? { basedOnId: editing!.id } : { id: editing?.id ?? null },
      );
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(
          builtIn ? "Saved your version of this exercise." : editing ? "Exercise updated." : "Exercise added.",
        );
        onSaved(res.id);
      }
    });
  };

  const byId = new Map(muscles.map((m) => [m.id, m]));
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((m): m is MuscleGroup => !!m);

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{builtIn ? "Edit exercise" : editing ? "Edit your exercise" : "Add an exercise"}</DialogTitle>
        <DialogDescription>
          {builtIn
            ? "Your changes are saved as your own version. The original stays available."
            : "Your exercises are only visible to you."}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-1.5">
        <label htmlFor="exercise-name" className="text-sm font-medium">
          Name
        </label>
        <Input
          id="exercise-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          required
          className="h-11 rounded-xl text-base"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="exercise-equipment" className="text-sm font-medium">
            Equipment
          </label>
          <NativeSelect
            id="exercise-equipment"
            value={equipment}
            onChange={(v) => setEquipment(v as Equipment)}
            options={equipmentTypes.map((e) => ({ value: e, label: equipmentLabels[e] }))}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="exercise-tracking" className="text-sm font-medium">
            How it&apos;s tracked
          </label>
          <NativeSelect
            id="exercise-tracking"
            value={tracking}
            onChange={(v) => setTracking(v as TrackingType)}
            options={trackingTypes.map((t) => ({ value: t, label: trackingTypeLabels[t].label }))}
          />
          <p className="text-xs text-muted-foreground">{trackingTypeLabels[tracking].help}</p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
        <label htmlFor="exercise-unilateral" className="text-sm">
          One side at a time
        </label>
        <Switch id="exercise-unilateral" checked={unilateral} onCheckedChange={setUnilateral} />
      </div>

      <MusclePicker
        legend="Primary muscles"
        muscles={muscles}
        selected={primary}
        onToggle={(id) => toggle("primary", id)}
        strong
      />
      <MusclePicker
        legend="Secondary muscles (optional)"
        muscles={muscles}
        selected={secondary}
        onToggle={(id) => toggle("secondary", id)}
      />
      <MuscleDiagram primary={pick(primary)} secondary={pick(secondary)} />

      <div className="space-y-1.5">
        <label htmlFor="exercise-notes" className="text-sm font-medium">
          Notes (optional)
        </label>
        <textarea
          id="exercise-notes"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          maxLength={2000}
          rows={3}
          className="w-full rounded-xl border bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>

      <Button type="submit" className="h-11 w-full rounded-xl" disabled={pending}>
        {pending ? "Saving…" : "Save exercise"}
      </Button>
    </form>
  );
}

function MusclePicker({
  legend,
  muscles,
  selected,
  onToggle,
  strong,
}: {
  legend: string;
  muscles: MuscleGroup[];
  selected: string[];
  onToggle: (id: string) => void;
  strong?: boolean;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {muscles.map((m) => {
          const on = selected.includes(m.id);
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(m.id)}
              className={cn(
                "min-h-9 rounded-full border px-3 text-sm transition-colors",
                on
                  ? strong
                    ? "border-training bg-training text-white"
                    : "border-training bg-training/15"
                  : "hover:bg-muted",
              )}
            >
              {m.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
