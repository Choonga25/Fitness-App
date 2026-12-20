"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePreferences } from "@/components/providers/preferences-provider";
import { formatRecord } from "@/components/workout/workout-summary";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, formatDate, todayIn, type IsoDate } from "@/lib/domain/dates";
import { trackingTypeLabels } from "@/lib/domain/exercises";
import { bestsFrom, recordLabels, recordTypes } from "@/lib/domain/records";
import {
  exerciseProgress,
  isPlateau,
  lowerIsBetterMetric,
  metricLabels,
  metricsFor,
  PLATEAU_SESSIONS,
  progressRanges,
  trend,
  type ProgressMetric,
} from "@/lib/domain/training-analytics";
import { formatWeight, kgToLb, round, type WeightUnit } from "@/lib/domain/units";
import { formatDuration } from "@/lib/domain/workout";
import { useExerciseHistory, useLoggedExerciseOptions } from "./use-training-analytics";

const weightMetrics: ProgressMetric[] = ["topWeightKg", "bestE1rmKg", "volumeKg", "leastAssistanceKg"];

function formatMetric(metric: ProgressMetric, value: number, unit: WeightUnit, locale: string): string {
  if (metric === "longestSeconds") return formatDuration(value);
  if (metric === "maxReps" || metric === "totalReps") return `${value} reps`;
  const w = formatWeight(value, unit, locale);
  return metric === "bestE1rmKg" ? `${w} (estimate)` : w;
}

/** Day and month for the chart's axis, in the owner's date order. */
function shortDate(date: IsoDate, format: Parameters<typeof formatDate>[1]): string {
  const [, m, d] = date.split("-");
  return format === "MM/DD/YYYY" ? `${m}/${d}` : format === "YYYY-MM-DD" ? `${m}-${d}` : `${d}/${m}`;
}

/** The value drawn on the chart, in the owner's weight unit. */
const chartValue = (metric: ProgressMetric, value: number, unit: WeightUnit) =>
  weightMetrics.includes(metric) && unit === "lb" ? round(kgToLb(value), 1) : value;

function Select({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-xl border bg-card px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Progressive overload for one exercise at a time (§15): chart, bests and plain trend facts. */
export function ExerciseProgress({ version }: { version: number }) {
  const { preferences: p, loaded } = usePreferences();
  const options = useLoggedExerciseOptions(version);
  const [chosen, setChosen] = useState<string | null>(null);
  const [rangeId, setRangeId] = useState<string>("90d");
  const [chosenMetric, setChosenMetric] = useState<ProgressMetric | null>(null);

  const exercise = options?.find((o) => o.exercise_id === chosen) ?? options?.[0] ?? null;
  const history = useExerciseHistory(exercise?.exercise_id ?? null);
  const today = loaded ? todayIn(p.timezone) : null;

  const metrics = exercise ? metricsFor[exercise.tracking_type] : [];
  const metric = chosenMetric && metrics.includes(chosenMetric) ? chosenMetric : (metrics[0] ?? null);
  const range = progressRanges.find((r) => r.id === rangeId) ?? progressRanges[1];
  const from: IsoDate | null = today && range.days ? addDays(today, -(range.days - 1)) : null;

  const points = useMemo(
    () =>
      history && exercise
        ? exerciseProgress(history.rows, exercise.tracking_type).filter((pt) => !from || pt.date >= from)
        : [],
    [history, exercise, from],
  );

  if (!options || !today) return <Skeleton className="h-96 rounded-2xl" aria-label="Loading progress" />;
  if (!options.length || !exercise || !metric)
    return (
      <Card className="shadow-soft">
        <CardContent className="pt-6 text-sm text-muted-foreground">
          Finish a workout to see how each exercise is progressing.
        </CardContent>
      </Card>
    );

  const t = trend(points, metric);
  const plotted = points.filter((pt) => pt[metric] !== null);
  const chartData = plotted.map((pt) => ({
    date: pt.date,
    label: shortDate(pt.date, p.date_format),
    value: chartValue(metric, pt[metric]!, p.weight_unit),
    raw: pt[metric]!,
  }));
  const fmt = (v: number) => formatMetric(metric, v, p.weight_unit, p.locale);
  const bests = history ? bestsFrom(history.records) : {};
  const recordRows = recordTypes.filter((r) => bests[r] !== undefined);
  const previous = plotted.length >= 2 ? plotted[plotted.length - 2] : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Select
          id="progress-exercise"
          label="Exercise"
          value={exercise.exercise_id}
          onChange={(v) => {
            setChosen(v);
            setChosenMetric(null);
          }}
          options={options.map((o) => ({ value: o.exercise_id, label: o.name }))}
        />
        <Select
          id="progress-metric"
          label="Measure"
          value={metric}
          onChange={(v) => setChosenMetric(v as ProgressMetric)}
          options={metrics.map((m) => ({ value: m, label: metricLabels[m] }))}
        />
        <Select
          id="progress-range"
          label="Period"
          value={range.id}
          onChange={setRangeId}
          options={progressRanges.map((r) => ({ value: r.id, label: r.label }))}
        />
      </div>

      {!history ? (
        <Skeleton className="h-72 rounded-2xl" aria-label="Loading exercise history" />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Latest", value: t.latest !== null ? fmt(t.latest) : "–", id: "latest" },
              { label: "Session before", value: previous ? fmt(previous[metric]!) : "–", id: "previous" },
              { label: "Best in period", value: t.best !== null ? fmt(t.best) : "–", id: "best" },
              {
                label: "Sessions",
                value: String(t.sessions),
                id: "sessions",
              },
            ].map((tile) => (
              <Card key={tile.id} className="shadow-soft">
                <CardContent className="pt-5">
                  <dt className="text-xs text-muted-foreground">{tile.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums" data-testid={`progress-${tile.id}`}>
                    {tile.value}
                  </dd>
                </CardContent>
              </Card>
            ))}
          </dl>

          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                {metricLabels[metric]}
              </CardTitle>
              <CardDescription>
                {exercise.name}, {trackingTypeLabels[exercise.tracking_type].label.toLowerCase()}.
                {metric === "bestE1rmKg" && " Estimated from your sets with the Epley formula, not a tested max."}
                {lowerIsBetterMetric(metric) && " Lower is better."}
                <span className="sr-only"> The table below lists the same numbers.</span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {chartData.length ? (
                <div className="h-56" aria-hidden data-testid="progress-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                      <CartesianGrid vertical={false} stroke="var(--border)" />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        interval="preserveStartEnd"
                        minTickGap={16}
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={48}
                        domain={["auto", "auto"]}
                        reversed={lowerIsBetterMetric(metric)}
                        tickFormatter={(v: number) =>
                          metric === "longestSeconds" ? formatDuration(v) : v.toLocaleString(p.locale)
                        }
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <Tooltip
                        cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0].payload as (typeof chartData)[number];
                          return (
                            <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                              <p className="font-medium">{formatDate(row.date, p.date_format)}</p>
                              <p>{fmt(row.raw)}</p>
                            </div>
                          );
                        }}
                      />
                      <Line
                        dataKey="value"
                        type="monotone"
                        stroke="var(--training)"
                        strokeWidth={2}
                        dot={{ r: 4, fill: "var(--training)", stroke: "var(--card)", strokeWidth: 2 }}
                        activeDot={{ r: 6, stroke: "var(--card)", strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No sessions in this period.</p>
              )}
              <TrendText
                trendValue={t}
                fmt={fmt}
                dateFormat={p.date_format}
                lowerIsBetter={lowerIsBetterMetric(metric)}
              />
              {plotted.length > 0 && (
                <details>
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium">
                    Show sessions as a table
                  </summary>
                  <table className="mt-2 w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="py-1 font-normal">Date</th>
                        <th className="py-1 text-right font-normal">{metricLabels[metric]}</th>
                        <th className="py-1 text-right font-normal">Sets</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {[...plotted].reverse().map((pt) => (
                        <tr key={pt.sessionId}>
                          <td className="py-2">{formatDate(pt.date, p.date_format)}</td>
                          <td className="py-2 text-right tabular-nums">
                            {fmt(pt[metric]!)}
                            {metric === "topWeightKg" && pt.topWeightReps ? ` × ${pt.topWeightReps}` : ""}
                          </td>
                          <td className="py-2 text-right tabular-nums">{pt.sets}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </CardContent>
          </Card>

          <Card className="shadow-soft" data-testid="progress-records">
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Personal records
              </CardTitle>
              <CardDescription>All time, for {exercise.name}.</CardDescription>
            </CardHeader>
            <CardContent>
              {recordRows.length ? (
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  {recordRows.map((r) => (
                    <div key={r} className="flex justify-between gap-3 border-b py-1.5">
                      <dt className="text-muted-foreground">{recordLabels[r]}</dt>
                      <dd className="font-medium tabular-nums">
                        {formatRecord(r, bests[r]!, exercise.tracking_type, p.weight_unit, p.locale)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">No records saved for this exercise yet.</p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

/** Facts only: what changed, when the best was, and whether it has stalled. No advice (§15). */
function TrendText({
  trendValue: t,
  fmt,
  dateFormat,
  lowerIsBetter,
}: {
  trendValue: ReturnType<typeof trend>;
  lowerIsBetter: boolean;
  fmt: (v: number) => string;
  dateFormat: Parameters<typeof formatDate>[1];
}) {
  if (t.sessions < 2) return null;
  // change is "better" positive; turn it back into the raw direction for the wording.
  const pct = t.change === null ? null : Math.round((lowerIsBetter ? -t.change : t.change) * 1000) / 10;
  return (
    <ul className="space-y-1 text-sm" data-testid="progress-trend">
      <li>
        From {fmt(t.first!)} to {fmt(t.latest!)} over {t.sessions} sessions
        {pct !== null && pct !== 0 && ` (${pct > 0 ? "up" : "down"} ${Math.abs(pct)}%)`}
        {pct === 0 && " (no change)"}.
      </li>
      <li>
        Best in this period: {fmt(t.best!)} on {formatDate(t.bestDate!, dateFormat)}
        {t.sessionsSinceBest === 0
          ? ", in your latest session."
          : `, ${t.sessionsSinceBest} ${t.sessionsSinceBest === 1 ? "session" : "sessions"} ago.`}
      </li>
      {isPlateau(t) && (
        <li data-testid="progress-plateau">
          No new best in the last {t.sessionsSinceBest} sessions (a plateau is {PLATEAU_SESSIONS} or more sessions
          without one).
        </li>
      )}
    </ul>
  );
}
