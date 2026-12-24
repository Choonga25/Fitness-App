"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { changeGoalStatus } from "@/app/(app)/goals/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { usePreferences } from "@/components/providers/preferences-provider";
import { formatDate, todayIn } from "@/lib/domain/dates";
import { activeTargetOn } from "@/lib/domain/energy";
import {
  allowedStatusChanges,
  daysRemaining,
  fitnessGoalLabels,
  goalProgress,
  goalTypeInfo,
  goalTypes,
  startingValue,
  statusLabels,
  type GoalStatus,
} from "@/lib/domain/goals";
import { formatWeight, kcalToKj, round } from "@/lib/domain/units";
import { GoalDialog } from "./goal-dialog";
import type { GoalRow, GoalsData } from "./use-goals-data";

const statusActionLabels: Partial<Record<GoalStatus, string>> = {
  active: "Resume",
  paused: "Pause",
  completed: "Mark as completed",
  cancelled: "Cancel goal",
};

/** Editable goals with progress and history (§25). */
export function GoalsSection({
  data,
  onChanged,
  onOpenCalculator,
}: {
  data: GoalsData;
  onChanged: () => void;
  onOpenCalculator: () => void;
}) {
  const { preferences: p } = usePreferences();
  const today = todayIn(p.timezone);
  const [dialog, setDialog] = useState<{ open: boolean; changing: GoalRow | null }>({ open: false, changing: null });
  const [pending, startTransition] = useTransition();

  const open = data.goals
    .filter((g) => g.status === "active" || g.status === "paused")
    .sort((a, b) => goalTypes.indexOf(a.goal_type) - goalTypes.indexOf(b.goal_type));
  const history = data.goals.filter((g) => !(g.status === "active" || g.status === "paused"));
  const target = activeTargetOn(data.targets, today);
  const energy = (kcal: number) =>
    p.energy_unit === "kj"
      ? `${(round(kcalToKj(kcal) / 10) * 10).toLocaleString("en-AU")} kJ`
      : `${kcal.toLocaleString("en-AU")} kcal`;

  const setStatus = (goal: GoalRow, to: GoalStatus) =>
    startTransition(async () => {
      const res = await changeGoalStatus(goal.id, to);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${goal.title}: ${statusLabels[to].toLowerCase()}.`);
        onChanged();
      }
    });

  const valueText = (goal: GoalRow, v: number) =>
    goal.goal_type === "body_weight"
      ? formatWeight(v, p.weight_unit)
      : goal.goal_type === "body_fat"
        ? `${round(v, 1)}%`
        : `${v.toLocaleString("en-AU")}${goal.unit ? ` ${goal.unit}` : ""}`;

  return (
    <div className="space-y-5">
      <Card className="shadow-soft">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Your goals</CardTitle>
            <CardDescription>Changing a goal keeps the old one in your history.</CardDescription>
          </div>
          <Button type="button" className="h-11 rounded-xl" onClick={() => setDialog({ open: true, changing: null })}>
            <Plus aria-hidden /> Add goal
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-xl border p-4" data-testid="nutrition-targets-summary">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">Daily calorie and macro targets</p>
                {target ? (
                  <p className="text-sm tabular-nums text-muted-foreground">
                    {energy(target.calories_kcal)} · Protein {target.protein_g} g · Carbohydrates {target.carbs_g} g ·
                    Fat {target.fat_g} g
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">Not set yet.</p>
                )}
              </div>
              <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={onOpenCalculator}>
                {target ? "Change targets" : "Set targets"}
              </Button>
            </div>
          </div>

          {open.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">
              No goals yet. Add your current fitness goal, a target weight, or a step, cardio or workout target.
            </p>
          ) : (
            <ul className="space-y-3" aria-label="Current goals">
              {open.map((goal) => {
                const info = goalTypeInfo[goal.goal_type];
                const progress = progressFor(goal, data, valueText);
                const left = daysRemaining(today, goal.target_date);
                return (
                  <li key={goal.id} className="rounded-xl border p-4" data-testid="goal-card">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                          {info.label}
                        </p>
                        <p className="font-semibold">
                          {goal.goal_type === "fitness_goal" && goal.fitness_goal
                            ? fitnessGoalLabels[goal.fitness_goal]
                            : goal.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {goal.status === "paused" && <Badge variant="secondary">Paused</Badge>}
                          <span>Since {formatDate(goal.start_date, p.date_format)}</span>
                          {goal.target_date && (
                            <span>
                              Target {formatDate(goal.target_date, p.date_format)}
                              {left !== null &&
                                (left > 0 ? ` (${left} days left)` : left === 0 ? " (today)" : " (passed)")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11 rounded-xl"
                          disabled={pending}
                          onClick={() => setDialog({ open: true, changing: goal })}
                          aria-label={`Change ${goal.title}`}
                        >
                          Change
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-11"
                              disabled={pending}
                              aria-label={`More actions for ${goal.title}`}
                            >
                              <MoreHorizontal aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {allowedStatusChanges[goal.status].map((to) => (
                              <DropdownMenuItem key={to} onSelect={() => setStatus(goal, to)}>
                                {statusActionLabels[to]}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                    {progress && (
                      <div className="mt-3 space-y-1.5">
                        {progress.fraction !== null && (
                          <Progress
                            value={Math.round(progress.fraction * 100)}
                            aria-label={`${goal.title} progress`}
                            aria-valuetext={`${Math.round(progress.fraction * 100)}%`}
                          />
                        )}
                        <p className="text-sm text-muted-foreground">{progress.text}</p>
                      </div>
                    )}
                    {goal.notes && <p className="mt-2 text-xs text-muted-foreground">“{goal.notes}”</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {history.length > 0 && (
        <Card className="shadow-soft">
          <CardHeader>
            <CardTitle>Goal history</CardTitle>
            <CardDescription>Earlier, completed and cancelled goals.</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="divide-y" aria-label="Goal history">
              {history.map((goal) => (
                <li
                  key={goal.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                  data-testid="goal-history-row"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{goal.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {goalTypeInfo[goal.goal_type].label} · From {formatDate(goal.start_date, p.date_format)}
                      {goal.completed_at && ` · Completed ${formatDate(goal.completed_at.slice(0, 10), p.date_format)}`}
                    </p>
                  </div>
                  <Badge variant={goal.status === "completed" ? "default" : "outline"}>
                    {statusLabels[goal.status]}
                  </Badge>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      <GoalDialog
        open={dialog.open}
        changing={dialog.changing}
        onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
        onSaved={onChanged}
      />
    </div>
  );
}

function progressFor(
  goal: GoalRow,
  data: GoalsData,
  valueText: (goal: GoalRow, v: number) => string,
): { fraction: number | null; text: string } | null {
  const info = goalTypeInfo[goal.goal_type];
  const target = goal.target_value;
  if (info.progress === "none" || target == null) return null;

  if (info.progress === "towards") {
    const series = goal.goal_type === "body_weight" ? data.progress.weights : data.progress.bodyFats;
    const current = series.at(-1)?.value ?? null;
    const start = startingValue(series, goal.start_date);
    if (current === null) {
      return {
        fraction: null,
        text: `Target ${valueText(goal, target)}. Log a ${goal.goal_type === "body_weight" ? "weigh-in" : "body fat estimate"} on Body Progress to track this.`,
      };
    }
    const fraction = goalProgress("towards", { start, current, target });
    return {
      fraction,
      text: `Now ${valueText(goal, current)}${start !== null ? `, started at ${valueText(goal, start)}` : ""}. Target ${valueText(goal, target)}.`,
    };
  }

  const current =
    goal.goal_type === "daily_steps"
      ? data.progress.stepsToday
      : goal.goal_type === "daily_cardio_minutes"
        ? data.progress.cardioMinutesToday
        : goal.goal_type === "weekly_cardio_minutes"
          ? data.progress.cardioMinutesThisWeek
          : data.progress.workoutsThisWeek;
  if (current === null) {
    return { fraction: null, text: `Target ${valueText(goal, target)}. Nothing logged ${info.period} yet.` };
  }
  return {
    fraction: goalProgress("at_least", { current, target }),
    text: `${current.toLocaleString("en-AU")} of ${valueText(goal, target)} ${info.period}.`,
  };
}
