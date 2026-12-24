"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { saveMeasurements } from "@/app/(app)/body/actions";
import { Sensitive } from "@/components/common/sensitive";
import type { GoalRow } from "@/components/goals/use-goals-data";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toStored, weightChart, weightSummary, type Measurement, type Reading } from "@/lib/domain/body";
import { addDays, formatDate, todayIn, type IsoDate } from "@/lib/domain/dates";
import { daysRemaining, goalProgress, startingValue } from "@/lib/domain/goals";
import { progressRanges } from "@/lib/domain/training-analytics";
import { round } from "@/lib/domain/units";
import { BodyMeasurements } from "./body-measurements";
import {
  displayValue,
  formatChange,
  formatMeasure,
  pickTicks,
  RangeSelect,
  ReadingActions,
  shortDate,
  useUnits,
} from "./body-shared";
import { useBodyData } from "./use-body-data";

/** Body weight and measurements (§19). */
export function BodyView() {
  const { data, reload } = useBodyData();
  const { preferences: p, loaded } = usePreferences();
  const [tab, setTab] = useState("weight");
  if (!data || !loaded) return <Skeleton className="h-96 rounded-2xl" aria-label="Loading body measurements" />;
  const today = todayIn(p.timezone);
  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-5">
      <TabsList className="h-11 w-full sm:w-auto">
        <TabsTrigger value="weight" className="px-6">
          Weight
        </TabsTrigger>
        <TabsTrigger value="measurements" className="px-6">
          Measurements
        </TabsTrigger>
      </TabsList>
      <TabsContent value="weight">
        <WeightPanel
          readings={data.measurements.filter((m) => m.measurement_type === "body_weight")}
          goal={data.goals.find((g) => g.goal_type === "body_weight") ?? null}
          today={today}
          onChanged={reload}
        />
      </TabsContent>
      <TabsContent value="measurements">
        <BodyMeasurements data={data} today={today} onChanged={reload} />
      </TabsContent>
    </Tabs>
  );
}

function WeightPanel({
  readings,
  goal,
  today,
  onChanged,
}: {
  readings: Measurement[];
  goal: GoalRow | null;
  today: IsoDate;
  onChanged: () => void;
}) {
  const u = useUnits();
  const { preferences: p } = usePreferences();
  const values: Reading[] = useMemo(() => readings.map((r) => ({ date: r.measured_on, value: r.value })), [readings]);
  const s = weightSummary(values, today);
  const [shown, setShown] = useState(20);
  const newestFirst = [...readings].sort(
    (a, b) => b.measured_on.localeCompare(a.measured_on) || b.created_at.localeCompare(a.created_at),
  );

  const tiles = [
    { id: "latest", label: "Latest", value: s.latest ? formatMeasure("body_weight", s.latest.value, u) : "–" },
    {
      id: "average",
      label: "7-day average",
      value: s.average7 !== null ? formatMeasure("body_weight", s.average7, u) : "No weigh-ins this week",
    },
    { id: "week", label: "Change from last week", change: s.weekChange },
    { id: "month", label: "Change over 4 weeks", change: s.monthChange },
  ];

  return (
    <div className="space-y-4">
      <WeighInForm today={today} onSaved={onChanged} />
      {s.latest ? (
        <>
          <Sensitive label="Body weight summary">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="weight-tiles">
              {tiles.map((t) => {
                const change = "change" in t ? t.change : undefined;
                const Icon =
                  change === undefined || change === null || Math.abs(change) < 0.05
                    ? Minus
                    : change < 0
                      ? TrendingDown
                      : TrendingUp;
                return (
                  <Card key={t.id} className="shadow-soft">
                    <CardContent className="pt-5">
                      <dt className="text-xs text-muted-foreground">{t.label}</dt>
                      <dd
                        className="flex items-center gap-1 text-lg font-semibold tabular-nums"
                        data-testid={`weight-${t.id}`}
                      >
                        {change !== undefined && <Icon className="size-4 shrink-0" aria-hidden />}
                        {change === undefined
                          ? t.value
                          : change === null
                            ? "Not enough weigh-ins"
                            : formatChange("body_weight", change, u)}
                      </dd>
                    </CardContent>
                  </Card>
                );
              })}
            </dl>
          </Sensitive>
          <p className="text-xs text-muted-foreground">
            Changes compare 7-day averages, so a single heavy or light morning doesn&apos;t swing them.
          </p>
          {goal && <GoalCard goal={goal} values={values} current={s.latest.value} today={today} />}
          <WeightChart values={values} today={today} />
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Weigh-ins
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y" aria-label="Weigh-ins">
                {newestFirst.slice(0, shown).map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-1" data-testid="weigh-in">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium tabular-nums">
                        <Sensitive label="Weight">{formatMeasure("body_weight", r.value, u)}</Sensitive>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {formatDate(r.measured_on, p.date_format)}
                        {r.notes ? ` · ${r.notes}` : ""}
                      </p>
                    </div>
                    <ReadingActions reading={r} label={`weigh-in on ${r.measured_on}`} onChanged={onChanged} />
                  </li>
                ))}
              </ul>
              {newestFirst.length > shown && (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 h-11 rounded-xl"
                  onClick={() => setShown((n) => n + 30)}
                >
                  Show older weigh-ins
                </Button>
              )}
            </CardContent>
          </Card>
        </>
      ) : (
        <Card className="shadow-soft">
          <CardContent className="pt-6 text-sm text-muted-foreground">
            No weigh-ins yet. Add one above to start your weight history.
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function WeighInForm({ today, onSaved }: { today: IsoDate; onSaved: () => void }) {
  const u = useUnits();
  const [date, setDate] = useState(today);
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const n = Number(value);
      if (!value || !Number.isFinite(n) || n <= 0) {
        toast.error("Enter your weight.");
        return;
      }
      const r = await saveMeasurements({
        measured_on: date,
        notes: null,
        entries: [
          {
            measurement_type: "body_weight",
            side: "none",
            value: toStored("body_weight", n, u),
            is_estimate: false,
            method: null,
          },
        ],
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setValue("");
      toast.success("Weigh-in saved.");
      onSaved();
    });
  return (
    <Card className="shadow-soft">
      <CardContent className="pt-5">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="w-40 space-y-1.5">
            <Label htmlFor="weigh-in-value">Weight ({u.weight})</Label>
            <Input
              id="weigh-in-value"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              className="h-11"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
          </div>
          <div className="w-44 space-y-1.5">
            <Label htmlFor="weigh-in-date">Date</Label>
            <Input
              id="weigh-in-date"
              type="date"
              className="h-11"
              max={addDays(today, 1)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <Button type="submit" className="h-11 rounded-xl" disabled={pending}>
            Add weigh-in
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function GoalCard({
  goal,
  values,
  current,
  today,
}: {
  goal: GoalRow;
  values: Reading[];
  current: number;
  today: IsoDate;
}) {
  const u = useUnits();
  const { preferences: p } = usePreferences();
  const target = goal.target_value === null ? null : Number(goal.target_value);
  const start = startingValue(values, goal.start_date);
  const progress = goalProgress("towards", { start, current, target });
  const left = daysRemaining(today, goal.target_date);
  if (target === null) return null;
  return (
    <Card className="shadow-soft" data-testid="weight-goal">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {goal.title}
        </CardTitle>
        <CardDescription>
          <Sensitive label="Weight goal">
            From {start !== null ? formatMeasure("body_weight", start, u) : "–"} to{" "}
            {formatMeasure("body_weight", target, u)}. Now {formatMeasure("body_weight", current, u)}.
          </Sensitive>
          {left !== null && (
            <span>
              {" "}
              {left >= 0
                ? `${left} days left, to ${formatDate(goal.target_date!, p.date_format)}.`
                : "Target date passed."}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {progress !== null ? (
          <>
            <Progress value={progress * 100} aria-label="Progress towards weight goal" />
            <p className="text-sm tabular-nums">{Math.round(progress * 100)}% of the way</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Not enough weigh-ins to show progress yet.</p>
        )}
        <Link
          href="/goals"
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
        >
          Change goal
        </Link>
      </CardContent>
    </Card>
  );
}

function WeightChart({ values, today }: { values: Reading[]; today: IsoDate }) {
  const u = useUnits();
  const { preferences: p } = usePreferences();
  const [rangeId, setRangeId] = useState("90d");
  const range = progressRanges.find((r) => r.id === rangeId) ?? progressRanges[1];
  const from = range.days ? addDays(today, -(range.days - 1)) : null;
  const rows = weightChart(values, from, today).map((r) => ({
    ...r,
    label: shortDate(r.date, p.date_format),
    shownValue: r.value === null ? null : displayValue("body_weight", r.value, u),
    shownAverage: r.average === null ? null : displayValue("body_weight", r.average, u),
  }));
  const lastDay = rows.at(-1)?.day ?? 0;
  const labelFor = new Map(rows.map((r) => [r.day, r.label]));
  const withValue = rows.filter((r) => r.value !== null);

  return (
    <Card className="shadow-soft">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle role="heading" aria-level={2}>
              Weight trend
            </CardTitle>
            <CardDescription>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-body" aria-hidden /> Weigh-ins
              </span>
              <span className="ml-4 inline-flex items-center gap-1.5">
                <span className="h-0 w-4 border-t-2 border-foreground" aria-hidden /> 7-day average
              </span>
              <span className="sr-only">. The table below lists the same numbers.</span>
            </CardDescription>
          </div>
          <div className="w-40">
            <RangeSelect
              id="weight-range"
              label="Period"
              value={range.id}
              onChange={setRangeId}
              options={progressRanges.map((r) => ({ value: r.id, label: r.label }))}
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {withValue.length ? (
          <Sensitive label="Weight chart">
            <div className="h-60 w-full" aria-hidden data-testid="weight-chart">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="day"
                    type="number"
                    domain={[0, Math.max(lastDay, 1)]}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(d: number) => labelFor.get(d) ?? ""}
                    ticks={pickTicks(rows.map((r) => r.day))}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  />
                  <YAxis
                    domain={["auto", "auto"]}
                    tickLine={false}
                    axisLine={false}
                    width={44}
                    tickCount={5}
                    tickFormatter={(v: number) => round(v, 1).toLocaleString(u.locale)}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as (typeof rows)[number];
                      return (
                        <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                          <p className="font-medium">{formatDate(row.date, p.date_format)}</p>
                          {row.value !== null && <p>Weigh-in {formatMeasure("body_weight", row.value, u)}</p>}
                          {row.average !== null && (
                            <p className="text-muted-foreground">
                              7-day average {formatMeasure("body_weight", row.average, u)}
                            </p>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Line
                    dataKey="shownAverage"
                    type="monotone"
                    stroke="var(--foreground)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    dataKey="shownValue"
                    stroke="none"
                    dot={{ r: 4, fill: "var(--body)", stroke: "var(--card)", strokeWidth: 2 }}
                    activeDot={{ r: 6, fill: "var(--body)", stroke: "var(--card)", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Sensitive>
        ) : (
          <p className="text-sm text-muted-foreground">No weigh-ins in this period.</p>
        )}
        <p className="text-xs text-muted-foreground">Days without a weigh-in are left as gaps.</p>
        {withValue.length > 0 && (
          <details>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium">
              Show as a table
            </summary>
            <Sensitive label="Weight table">
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-1 font-normal">Date</th>
                    <th className="py-1 text-right font-normal">Weigh-in</th>
                    <th className="py-1 text-right font-normal">7-day average</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {[...withValue].reverse().map((r) => (
                    <tr key={r.date}>
                      <td className="py-2">{formatDate(r.date, p.date_format)}</td>
                      <td className="py-2 text-right tabular-nums">{formatMeasure("body_weight", r.value!, u)}</td>
                      <td className="py-2 text-right tabular-nums">
                        {r.average !== null ? formatMeasure("body_weight", r.average, u) : "–"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sensitive>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
