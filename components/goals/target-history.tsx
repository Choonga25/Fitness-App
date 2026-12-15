"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteFutureTarget } from "@/app/(app)/goals/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePreferences } from "@/components/providers/preferences-provider";
import { formatDate, todayIn } from "@/lib/domain/dates";
import { activeTargetOn, safetyMessages } from "@/lib/domain/energy";
import { kcalToKj, round } from "@/lib/domain/units";
import type { NutritionTargetRow } from "@/lib/nutrition/targets";

const methodLabels: Record<NutritionTargetRow["method"], string> = {
  manual: "Set by hand",
  mifflin_st_jeor: "Mifflin-St Jeor",
  katch_mcardle: "Katch-McArdle",
};
const overrideNames: Record<string, string> = {
  caloriesKcal: "calories",
  proteinG: "protein",
  carbsG: "carbohydrates",
  fatG: "fat",
};

/** Dated history of calorie and macro targets (§8). Newest first. */
export function TargetHistory({ targets, onChanged }: { targets: NutritionTargetRow[]; onChanged: () => void }) {
  const { preferences: p } = usePreferences();
  const today = todayIn(p.timezone);
  const current = activeTargetOn(targets, today);
  const [pending, startTransition] = useTransition();
  const energy = (kcal: number) =>
    p.energy_unit === "kj"
      ? `${(round(kcalToKj(kcal) / 10) * 10).toLocaleString("en-AU")} kJ`
      : `${kcal.toLocaleString("en-AU")} kcal`;

  const remove = (id: string) =>
    startTransition(async () => {
      const res = await deleteFutureTarget(id);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Upcoming targets removed.");
        onChanged();
      }
    });

  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle>Target history</CardTitle>
        <CardDescription>Every change is kept with the date it started.</CardDescription>
      </CardHeader>
      <CardContent>
        {targets.length === 0 ? (
          <p className="text-sm text-muted-foreground">No targets yet. Save some above to start your history.</p>
        ) : (
          <ol className="divide-y" aria-label="Target history">
            {targets.map((t) => {
              const upcoming = t.effective_from > today;
              return (
                <li
                  key={t.id}
                  className="flex flex-wrap items-start justify-between gap-3 py-3"
                  data-testid="target-row"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">From {formatDate(t.effective_from, p.date_format)}</span>
                      {t.id === current?.id && <Badge>Current</Badge>}
                      {upcoming && <Badge variant="secondary">Upcoming</Badge>}
                      <Badge variant="outline">{methodLabels[t.method]}</Badge>
                    </div>
                    <p className="text-sm tabular-nums">
                      {energy(t.calories_kcal)} · Protein {t.protein_g} g · Carbohydrates {t.carbs_g} g · Fat {t.fat_g}{" "}
                      g
                    </p>
                    {t.method !== "manual" && t.manual_overrides.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Set by you: {t.manual_overrides.map((o) => overrideNames[o] ?? o).join(", ")}
                      </p>
                    )}
                    {t.safety_flags.length > 0 && (
                      <ul className="text-xs">
                        {t.safety_flags.map((f) => (
                          <li key={f} className="text-muted-foreground">
                            ⚠ {safetyMessages[f] ?? f}
                          </li>
                        ))}
                      </ul>
                    )}
                    {t.notes && <p className="text-xs text-muted-foreground">“{t.notes}”</p>}
                  </div>
                  {upcoming && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11"
                      disabled={pending}
                      onClick={() => remove(t.id)}
                      aria-label={`Remove targets starting ${formatDate(t.effective_from, p.date_format)}`}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
