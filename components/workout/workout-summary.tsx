"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Trophy } from "lucide-react";
import type { TrackingType } from "@/lib/domain/exercises";
import { recordLabels, type RecordType } from "@/lib/domain/records";
import { formatWeight, type WeightUnit } from "@/lib/domain/units";
import { formatDuration, summarise, type WorkoutDraft } from "@/lib/domain/workout";

export interface SummaryRecord {
  exercise: string;
  type: RecordType;
  value: number;
  tracking: TrackingType;
}

/** A record value in the owner's units: weight, reps, time, or an estimate for the 1-rep max. */
export function formatRecord(
  type: RecordType,
  value: number,
  _tracking: TrackingType,
  unit: WeightUnit,
  locale: string,
): string {
  switch (type) {
    case "max_reps":
      return `${value} reps`;
    case "longest_duration":
      return formatDuration(value);
    case "best_e1rm":
      return `${formatWeight(value, unit, locale)} (estimate)`;
    default:
      return formatWeight(value, unit, locale);
  }
}

/**
 * What a finished workout did (§14): exercises, sets, reps, load volume and
 * how long it took. Volume counts working and drop sets with a load; body
 * weight isn't included.
 */
export function WorkoutSummaryView({
  draft,
  end,
  records,
  onDone,
  heading = true,
}: {
  draft: Pick<WorkoutDraft, "name" | "exercises" | "started_at">;
  end: Date;
  /** New personal records that beat an earlier best. */
  records: SummaryRecord[];
  /** Leave out to hide the "Back to training" button (e.g. inside a dialog). */
  onDone?: () => void;
  /** Show the "Workout saved" heading. */
  heading?: boolean;
}) {
  const { preferences: p } = usePreferences();
  const s = summarise(draft, end);
  const tiles = [
    { label: "Duration", value: formatDuration(s.durationSeconds) },
    { label: "Sets", value: String(s.totalSets) },
    { label: "Reps", value: String(s.totalReps) },
    { label: "Volume", value: formatWeight(s.volumeKg, p.weight_unit, p.locale) },
  ];
  return (
    <div className="space-y-4" data-testid="workout-summary">
      {heading && (
        <div>
          <h1 className="text-xl font-semibold">Workout saved</h1>
          <p className="text-sm text-muted-foreground">{draft.name}</p>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label} className="shadow-soft">
            <CardContent className="pt-5">
              <dt className="text-xs text-muted-foreground">{t.label}</dt>
              <dd className="text-2xl font-semibold tabular-nums" data-testid={`summary-${t.label.toLowerCase()}`}>
                {t.value}
              </dd>
            </CardContent>
          </Card>
        ))}
      </dl>
      {records.length > 0 && (
        <Card className="border-training/40 shadow-soft" data-testid="summary-records">
          <CardHeader>
            <CardTitle role="heading" aria-level={2} className="flex items-center gap-2 text-base">
              <Trophy className="size-4 text-training" aria-hidden /> Personal records
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {records.map((r) => (
                <li key={`${r.exercise}-${r.type}`}>
                  <span className="font-medium">{r.exercise}</span>: {recordLabels[r.type]},{" "}
                  {formatRecord(r.type, r.value, r.tracking, p.weight_unit, p.locale)}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card className="shadow-soft">
        <CardHeader>
          <CardTitle role="heading" aria-level={2} className="text-base">
            Exercises
          </CardTitle>
        </CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-normal">Exercise</th>
                <th className="py-1 text-right font-normal">Sets</th>
                <th className="py-1 text-right font-normal">Reps or time</th>
                <th className="py-1 text-right font-normal">Volume</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {s.exercises.map((e) => (
                <tr key={e.name}>
                  <td className="py-2 pr-2">{e.name}</td>
                  <td className="py-2 text-right tabular-nums">{e.sets}</td>
                  <td className="py-2 text-right whitespace-nowrap tabular-nums">
                    {e.reps ? `${e.reps} reps` : formatDuration(e.seconds)}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap tabular-nums">
                    {e.volumeKg ? formatWeight(e.volumeKg, p.weight_unit, p.locale) : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted-foreground">
            Volume is weight × reps for working and drop sets, using the added weight for weighted bodyweight exercises.
            Bodyweight, assisted and timed exercises count as reps or time.
          </p>
        </CardContent>
      </Card>
      {onDone && (
        <Button type="button" className="h-11 rounded-xl" onClick={onDone}>
          Back to training
        </Button>
      )}
    </div>
  );
}
