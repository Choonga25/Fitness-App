"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { startGoal } from "@/app/(app)/goals/actions";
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
import { usePreferences } from "@/components/providers/preferences-provider";
import { NativeSelect } from "@/components/settings/field";
import { todayIn } from "@/lib/domain/dates";
import { fitnessGoalLabels, goalInputSchema, goalTypeInfo, goalTypes, type GoalType } from "@/lib/domain/goals";
import { kgToLb, lbToKg, round } from "@/lib/domain/units";
import { NumberField } from "./number-field";
import type { GoalRow } from "./use-goals-data";

/**
 * Adds a goal, or changes one. A change starts a new goal and keeps the old
 * one in the history (§25).
 */
export function GoalDialog({
  open,
  onOpenChange,
  changing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The goal being changed, if any. */
  changing: GoalRow | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {open && (
          <GoalForm
            key={changing?.id ?? "new"}
            changing={changing}
            onDone={() => {
              onOpenChange(false);
              onSaved();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function GoalForm({ changing, onDone }: { changing: GoalRow | null; onDone: () => void }) {
  const { preferences: p } = usePreferences();
  const today = todayIn(p.timezone);
  const lb = p.weight_unit === "lb";
  const toDisplay = (type: GoalType, v: number | null) =>
    v == null ? "" : String(type === "body_weight" && lb ? round(kgToLb(v), 1) : v);

  const [goalType, setGoalType] = useState<GoalType>(changing?.goal_type ?? "body_weight");
  const [fitnessGoal, setFitnessGoal] = useState(changing?.fitness_goal ?? "fat_loss");
  const [title, setTitle] = useState(changing?.goal_type === "milestone" ? changing.title : "");
  const [target, setTarget] = useState(changing ? toDisplay(changing.goal_type, changing.target_value) : "");
  const [milestoneUnit, setMilestoneUnit] = useState(changing?.goal_type === "milestone" ? (changing.unit ?? "") : "");
  const [startDate, setStartDate] = useState(today);
  const [targetDate, setTargetDate] = useState(changing?.target_date ?? "");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const info = goalTypeInfo[goalType];
  const unitLabel = goalType === "body_weight" ? p.weight_unit : info.unit;
  const showsTarget = info.progress !== "none" || goalType === "milestone";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = target.trim() === "" ? null : Number(target);
    const targetValue = raw !== null && goalType === "body_weight" && lb ? round(lbToKg(raw), 2) : raw;
    const input = {
      goalType,
      fitnessGoal: goalType === "fitness_goal" ? fitnessGoal : null,
      title: goalType === "milestone" ? title : "",
      targetValue: showsTarget ? targetValue : null,
      targetUnit: goalType === "milestone" ? milestoneUnit || null : null,
      startDate,
      targetDate: targetDate || null,
      notes: notes.trim() || null,
    };
    const parsed = goalInputSchema.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the values entered.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await startGoal(parsed.data);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(changing ? "Goal changed. The old one is kept in your history." : "Goal added.");
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{changing ? "Change goal" : "Add a goal"}</DialogTitle>
        <DialogDescription>
          {changing
            ? "This starts a new goal. The current one is kept in your history."
            : "Goals of the same type replace each other, keeping the old one as history. You can have any number of milestones."}
        </DialogDescription>
      </DialogHeader>

      {!changing && (
        <div className="space-y-1.5">
          <label htmlFor="goal-type" className="text-sm font-medium">
            Type of goal
          </label>
          <div className="[&_select]:h-11 [&_select]:w-full [&_select]:text-base">
            <NativeSelect
              id="goal-type"
              value={goalType}
              onChange={(v) => {
                setGoalType(v as GoalType);
                setTarget("");
                setError(null);
              }}
              options={goalTypes.map((t) => ({ value: t, label: goalTypeInfo[t].label }))}
            />
          </div>
        </div>
      )}

      {goalType === "fitness_goal" && (
        <div className="space-y-1.5">
          <label htmlFor="goal-fitness" className="text-sm font-medium">
            Fitness goal
          </label>
          <div className="[&_select]:h-11 [&_select]:w-full [&_select]:text-base">
            <NativeSelect
              id="goal-fitness"
              value={fitnessGoal}
              onChange={(v) => setFitnessGoal(v as typeof fitnessGoal)}
              options={Object.entries(fitnessGoalLabels).map(([value, label]) => ({ value, label }))}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Your calorie targets don&apos;t change by themselves. Use the calculator to update them.
          </p>
        </div>
      )}

      {goalType === "milestone" && (
        <div className="space-y-1.5">
          <label htmlFor="goal-title" className="text-sm font-medium">
            Milestone
          </label>
          <Input
            id="goal-title"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="For example: first unassisted chin-up"
            className="h-11 rounded-xl text-base"
          />
        </div>
      )}

      {showsTarget && (
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField
            id="goal-target"
            label={goalType === "milestone" ? "Target number (optional)" : "Target"}
            value={target}
            onChange={setTarget}
            unit={goalType === "milestone" ? undefined : (unitLabel ?? undefined)}
          />
          {goalType === "milestone" && (
            <div className="space-y-1.5">
              <label htmlFor="goal-unit" className="text-sm font-medium">
                Unit (optional)
              </label>
              <Input
                id="goal-unit"
                value={milestoneUnit}
                maxLength={20}
                onChange={(e) => setMilestoneUnit(e.target.value)}
                placeholder="kg, reps, km…"
                className="h-11 rounded-xl text-base"
              />
            </div>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="goal-start" className="text-sm font-medium">
            Start date
          </label>
          <Input
            id="goal-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-11 rounded-xl text-base"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="goal-target-date" className="text-sm font-medium">
            Target date (optional)
          </label>
          <Input
            id="goal-target-date"
            type="date"
            value={targetDate}
            min={startDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="h-11 rounded-xl text-base"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="goal-notes" className="text-sm font-medium">
          Note (optional)
        </label>
        <Input
          id="goal-notes"
          value={notes}
          maxLength={500}
          onChange={(e) => setNotes(e.target.value)}
          className="h-11 rounded-xl text-base"
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button type="submit" className="h-11 w-full rounded-xl sm:w-auto" disabled={pending}>
          {pending ? "Saving…" : changing ? "Save change" : "Add goal"}
        </Button>
      </DialogFooter>
    </form>
  );
}
