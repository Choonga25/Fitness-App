"use client";

import { useEffect, useMemo, useState } from "react";
import { Trophy } from "lucide-react";
import { useExerciseData } from "@/components/exercises/use-exercise-data";
import { usePreferences } from "@/components/providers/preferences-provider";
import { formatRecord } from "@/components/workout/workout-summary";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { IsoDate } from "@/lib/domain/dates";
import { lowerIsBetter, recordLabels, type RecordType } from "@/lib/domain/records";
import { weeklySummary } from "@/lib/domain/training-analytics";
import type { TrackingType } from "@/lib/domain/exercises";
import { formatDuration } from "@/lib/domain/workout";
import { loggedExercises, recordsBeatenBy, useSessionsBetween } from "./use-training-analytics";

interface WeekRecord {
  exercise: string;
  tracking: TrackingType;
  type: RecordType;
  value: number;
}

/** What the week's finished workouts added up to (§15). */
export function WeeklySummaryCard({
  dates,
  plannedDates,
  version,
}: {
  dates: readonly IsoDate[];
  /** Days in the week with a workout planned. */
  plannedDates: readonly IsoDate[];
  version: number;
}) {
  const { preferences: p } = usePreferences();
  const { data: library } = useExerciseData();
  const sessions = useSessionsBetween(dates[0], dates[6], version);
  const [records, setRecords] = useState<{ key: string; rows: WeekRecord[] } | null>(null);

  const setOwners = useMemo(
    () =>
      new Map(
        (sessions ?? []).flatMap((s) =>
          s.exercises.flatMap((e) =>
            e.sets.map(
              (x) =>
                [x.id, { exercise: e.exercise_name, exercise_id: e.exercise_id, tracking: e.tracking_type }] as const,
            ),
          ),
        ),
      ),
    [sessions],
  );
  const recordKey = sessions ? sessions.map((s) => s.id).join(",") + `|${version}` : null;

  useEffect(() => {
    if (recordKey === null) return;
    if (!setOwners.size) return;
    let cancelled = false;
    recordsBeatenBy(setOwners).then((rows) => {
      if (cancelled) return;
      // One line per exercise and record: the week's best.
      const best = new Map<string, WeekRecord>();
      for (const r of rows as WeekRecord[]) {
        const k = `${r.exercise}|${r.type}`;
        const prev = best.get(k);
        if (!prev || (lowerIsBetter(r.type) ? r.value < prev.value : r.value > prev.value)) best.set(k, r);
      }
      setRecords({ key: recordKey, rows: [...best.values()] });
    });
    return () => {
      cancelled = true;
    };
  }, [recordKey, setOwners]);

  if (!sessions || !library) return <Skeleton className="h-48 rounded-2xl" aria-label="Loading weekly summary" />;

  const muscles = new Map(library.exercises.map((e) => [e.id, { primary: e.primary, secondary: e.secondary }]));
  const muscleNames = new Map(library.muscles.map((m) => [m.id, m.name]));
  const s = weeklySummary({ sessions, exercises: loggedExercises(sessions), muscles, plannedDates });
  const weekRecords = records?.key === recordKey ? records.rows : [];
  const top = s.setsByMuscle[0]?.sets ?? 0;
  const tiles = [
    { id: "workouts", label: "Workouts", value: String(s.workouts) },
    { id: "sets", label: "Working sets", value: String(s.workingSets) },
    { id: "time", label: "Time training", value: formatDuration(s.durationSeconds) },
    {
      id: "planned",
      label: "Planned done",
      value: s.planned ? `${s.plannedDone} of ${s.planned}` : "–",
    },
  ];

  return (
    <Card className="shadow-soft" data-testid="weekly-summary">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Week summary
        </CardTitle>
        <CardDescription>
          Finished workouts this week, over {s.trainingDays} {s.trainingDays === 1 ? "day" : "days"}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tiles.map((t) => (
            <div key={t.id} className="rounded-xl border p-3">
              <dt className="text-xs text-muted-foreground">{t.label}</dt>
              <dd className="text-xl font-semibold tabular-nums" data-testid={`week-${t.id}`}>
                {t.value}
              </dd>
            </div>
          ))}
        </dl>

        {s.setsByMuscle.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Sets per muscle</h3>
            <table className="w-full text-sm" data-testid="week-muscles">
              <thead className="sr-only">
                <tr>
                  <th>Muscle</th>
                  <th>Sets</th>
                </tr>
              </thead>
              <tbody>
                {s.setsByMuscle.map((m) => (
                  <tr key={m.muscleId}>
                    <td className="w-28 py-1 pr-3 align-middle sm:w-36">{muscleNames.get(m.muscleId) ?? "Other"}</td>
                    <td className="py-1 align-middle">
                      <span className="flex items-center gap-2">
                        <span
                          className="h-3 rounded-r-[4px] bg-training"
                          style={{ width: `${Math.max(4, (m.sets / top) * 100)}%`, maxWidth: "calc(100% - 3rem)" }}
                          aria-hidden
                        />
                        <span className="tabular-nums">{m.sets.toLocaleString(p.locale)}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted-foreground">
              Working and drop sets. Each set counts once for the muscles an exercise mainly works, and as half a set
              for muscles it works secondarily.
            </p>
          </div>
        )}

        {weekRecords.length > 0 && (
          <div className="space-y-2" data-testid="week-records">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <Trophy className="size-4 text-training" aria-hidden /> Records this week
            </h3>
            <ul className="space-y-1 text-sm">
              {weekRecords.map((r, i) => (
                <li key={`${r.exercise}-${r.type}-${i}`}>
                  <span className="font-medium">{r.exercise}</span>: {recordLabels[r.type]},{" "}
                  {formatRecord(r.type, r.value, r.tracking, p.weight_unit, p.locale)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
