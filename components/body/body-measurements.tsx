"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { saveMeasurements } from "@/app/(app)/body/actions";
import { Sensitive } from "@/components/common/sensitive";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  bodyFatMethodLabels,
  bodyFatMethods,
  circumferenceTypes,
  composition,
  isSided,
  latestBy,
  measurementLabels,
  navyBodyFat,
  toStored,
  withGaps,
  type BodyFatMethod,
  type Measurement,
  type MeasurementType,
  type Side,
} from "@/lib/domain/body";
import { addDays, daysBetween, formatDate, type IsoDate } from "@/lib/domain/dates";
import { goalProgress, startingValue } from "@/lib/domain/goals";
import { progressRanges } from "@/lib/domain/training-analytics";
import { round } from "@/lib/domain/units";
import {
  displayValue,
  formatChange,
  formatMeasure,
  pickTicks,
  RangeSelect,
  ReadingActions,
  shortDate,
  unitLabel,
  useUnits,
} from "./body-shared";
import type { BodyData } from "./use-body-data";

const sideLabel = (side: Side) => (side === "left" ? "left" : side === "right" ? "right" : "");
const nameOf = (type: MeasurementType, side: Side) =>
  side === "none" ? measurementLabels[type] : `${measurementLabels[type]} (${sideLabel(side)})`;
const fieldKey = (type: MeasurementType, side: Side) => `${type}|${side}`;

/** Body fat and tape measurements (§19). */
export function BodyMeasurements({
  data,
  today,
  onChanged,
}: {
  data: BodyData;
  today: IsoDate;
  onChanged: () => void;
}) {
  const u = useUnits();
  const { preferences: p } = usePreferences();
  const rows = useMemo(
    () => data.measurements.filter((m) => m.measurement_type !== "body_weight"),
    [data.measurements],
  );
  const latest = latestBy(rows);
  const reading = (t: MeasurementType) =>
    data.measurements.filter((m) => m.measurement_type === t).map((m) => ({ date: m.measured_on, value: m.value }));
  const comp = composition(reading("body_weight"), reading("body_fat_percent"));
  const fatGoal = data.goals.find((g) => g.goal_type === "body_fat") ?? null;
  const latestFat = latest.find((l) => l.latest.measurement_type === "body_fat_percent")?.latest ?? null;

  return (
    <div className="space-y-4">
      <MeasurementForm data={data} today={today} onSaved={onChanged} />

      {latest.length === 0 ? (
        <Card className="shadow-soft">
          <CardContent className="pt-6 text-sm text-muted-foreground">
            No measurements yet. Add body fat or tape measurements above.
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Latest measurements
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Sensitive label="Latest measurements">
                <table className="w-full text-sm" data-testid="latest-measurements">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1 font-normal">Measurement</th>
                      <th className="py-1 text-right font-normal">Latest</th>
                      <th className="py-1 text-right font-normal">Change</th>
                      <th className="hidden py-1 text-right font-normal sm:table-cell">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {latest.map(({ latest: l, change }) => (
                      <tr key={fieldKey(l.measurement_type, l.side)}>
                        <td className="py-2 pr-2">
                          {nameOf(l.measurement_type, l.side)}
                          {l.is_estimate && (
                            <Badge variant="secondary" className="ml-2">
                              Estimate
                            </Badge>
                          )}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap tabular-nums">
                          {formatMeasure(l.measurement_type, l.value, u)}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap tabular-nums">
                          {change === null ? "–" : formatChange(l.measurement_type, change, u)}
                        </td>
                        <td className="hidden py-2 text-right sm:table-cell">
                          {formatDate(l.measured_on, p.date_format)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Sensitive>
              <p className="mt-2 text-xs text-muted-foreground">Change is from the reading before the latest one.</p>
            </CardContent>
          </Card>

          {(comp || (fatGoal && latestFat)) && (
            <div className="grid gap-4 md:grid-cols-2">
              {comp && (
                <Card className="shadow-soft" data-testid="composition">
                  <CardHeader>
                    <CardTitle role="heading" aria-level={2}>
                      Body composition <Badge variant="secondary">Estimate</Badge>
                    </CardTitle>
                    <CardDescription>
                      From your body fat on {formatDate(comp.date, p.date_format)} and the nearest weigh-in. Only as
                      accurate as the body fat reading.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Sensitive label="Body composition">
                      <dl className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="text-muted-foreground">Estimated lean mass</dt>
                          <dd className="text-lg font-semibold tabular-nums" data-testid="lean-mass">
                            {formatMeasure("body_weight", comp.leanKg, u)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Estimated fat mass</dt>
                          <dd className="text-lg font-semibold tabular-nums" data-testid="fat-mass">
                            {formatMeasure("body_weight", comp.fatKg, u)}
                          </dd>
                        </div>
                      </dl>
                    </Sensitive>
                  </CardContent>
                </Card>
              )}
              {fatGoal && latestFat && fatGoal.target_value !== null && (
                <FatGoalCard
                  title={fatGoal.title}
                  target={Number(fatGoal.target_value)}
                  start={startingValue(reading("body_fat_percent"), fatGoal.start_date)}
                  current={latestFat.value}
                />
              )}
            </div>
          )}

          <MeasurementChart rows={rows} today={today} />
          <MeasurementHistory rows={rows} onChanged={onChanged} />
        </>
      )}
    </div>
  );
}

function FatGoalCard({
  title,
  target,
  start,
  current,
}: {
  title: string;
  target: number;
  start: number | null;
  current: number;
}) {
  const u = useUnits();
  const progress = goalProgress("towards", { start, current, target });
  return (
    <Card className="shadow-soft" data-testid="body-fat-goal">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
        <CardDescription>
          <Sensitive label="Body fat goal">
            From {start !== null ? formatMeasure("body_fat_percent", start, u) : "–"} to{" "}
            {formatMeasure("body_fat_percent", target, u)}. Now {formatMeasure("body_fat_percent", current, u)}.
          </Sensitive>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {progress !== null ? (
          <>
            <Progress value={progress * 100} aria-label="Progress towards body fat goal" />
            <p className="text-sm tabular-nums">{Math.round(progress * 100)}% of the way</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Not enough readings to show progress yet.</p>
        )}
      </CardContent>
    </Card>
  );
}

function MeasurementForm({ data, today, onSaved }: { data: BodyData; today: IsoDate; onSaved: () => void }) {
  const u = useUnits();
  const [date, setDate] = useState(today);
  const [fat, setFat] = useState("");
  const [method, setMethod] = useState<BodyFatMethod>("scale");
  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [tapeNote, setTapeNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const typed = (type: MeasurementType, side: Side = "none") => {
    const n = Number(values[fieldKey(type, side)]);
    return values[fieldKey(type, side)] && Number.isFinite(n) && n > 0 ? toStored(type, n, u) : null;
  };

  const estimate = () => {
    const { sex, heightCm } = data.profile;
    if (!sex || !heightCm) {
      setTapeNote("Add your height and sex for calculations on Goals & Calculators first.");
      return;
    }
    const waist = typed("waist");
    const neck = typed("neck");
    const hips = typed("hips");
    if (!waist || !neck || (sex === "female" && !hips)) {
      setTapeNote(
        sex === "female" ? "Enter your neck, waist and hips below first." : "Enter your neck and waist below first.",
      );
      return;
    }
    const bf = navyBodyFat({ sex, heightCm, waistCm: waist, neckCm: neck, hipsCm: hips });
    if (bf === null) {
      setTapeNote("Those measurements don't give an estimate. Check them and try again.");
      return;
    }
    setFat(String(bf));
    setMethod("navy_tape");
    setTapeNote(`Estimated ${bf}% from your tape measurements (US Navy method). It's saved as an estimate.`);
  };

  const save = () =>
    start(async () => {
      const entries: {
        measurement_type: MeasurementType;
        side: Side;
        value: number;
        is_estimate: boolean;
        method: BodyFatMethod | null;
      }[] = [];
      const f = Number(fat);
      if (fat && Number.isFinite(f) && f > 0)
        entries.push({
          measurement_type: "body_fat_percent",
          side: "none",
          value: f,
          // Only a DEXA scan is treated as measured; scales, calipers and tape give estimates.
          is_estimate: method !== "dexa",
          method,
        });
      for (const type of circumferenceTypes)
        for (const side of isSided(type) ? (["left", "right"] as const) : (["none"] as const)) {
          const v = typed(type, side);
          if (v !== null) entries.push({ measurement_type: type, side, value: v, is_estimate: false, method: null });
        }
      if (!entries.length) {
        toast.error("Enter at least one measurement.");
        return;
      }
      const r = await saveMeasurements({ measured_on: date, notes: notes.trim() || null, entries });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setFat("");
      setValues({});
      setNotes("");
      setTapeNote(null);
      toast.success(entries.length === 1 ? "Measurement saved." : `${entries.length} measurements saved.`);
      onSaved();
    });

  const input = (type: MeasurementType, side: Side) => {
    const id = `m-${type}-${side}`;
    return (
      <div key={id} className="space-y-1.5">
        <Label htmlFor={id}>
          {nameOf(type, side)} ({unitLabel(type, u)})
        </Label>
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0"
          className="h-11"
          value={values[fieldKey(type, side)] ?? ""}
          onChange={(e) => setValues((v) => ({ ...v, [fieldKey(type, side)]: e.target.value }))}
        />
      </div>
    );
  };

  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Add measurements
        </CardTitle>
        <CardDescription>Fill in only what you measured. Leave the rest blank.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="w-44 space-y-1.5">
            <Label htmlFor="measure-date">Date</Label>
            <Input
              id="measure-date"
              type="date"
              className="h-11"
              max={addDays(today, 1)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Body fat</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="m-body-fat">Body fat (%)</Label>
                <Input
                  id="m-body-fat"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  max="75"
                  className="h-11"
                  value={fat}
                  onChange={(e) => setFat(e.target.value)}
                />
              </div>
              <RangeSelect
                id="m-body-fat-method"
                label="How it was measured"
                value={method}
                onChange={(v) => setMethod(v as BodyFatMethod)}
                options={bodyFatMethods.map((m) => ({ value: m, label: bodyFatMethodLabels[m] }))}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={estimate}>
                Estimate from tape measurements
              </Button>
              {tapeNote && (
                <p className="text-sm text-muted-foreground" role="status" data-testid="tape-note">
                  {tapeNote}
                  {tapeNote.includes("Goals & Calculators") && (
                    <>
                      {" "}
                      <Link href="/goals" className="font-medium text-primary hover:underline">
                        Open Goals &amp; Calculators
                      </Link>
                    </>
                  )}
                </p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Smart scales, calipers and tape give estimates and are labelled that way. A DEXA scan is treated as
              measured.
            </p>
          </fieldset>
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Tape measurements</legend>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {circumferenceTypes.flatMap((type) =>
                isSided(type) ? [input(type, "left"), input(type, "right")] : [input(type, "none")],
              )}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="measure-notes">Note (optional)</Label>
            <Input
              id="measure-notes"
              className="h-11"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <Button type="submit" className="h-11 rounded-xl" disabled={pending}>
            Save measurements
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function MeasurementChart({ rows, today }: { rows: Measurement[]; today: IsoDate }) {
  const u = useUnits();
  const { preferences: p } = usePreferences();
  const options = latestBy(rows).map(({ latest: l }) => ({
    value: fieldKey(l.measurement_type, l.side),
    label: nameOf(l.measurement_type, l.side),
  }));
  const [chosen, setChosen] = useState<string | null>(null);
  const [rangeId, setRangeId] = useState("1y");
  const key = options.find((o) => o.value === chosen)?.value ?? options[0]?.value;
  if (!key) return null;
  const [type, side] = key.split("|") as [MeasurementType, Side];
  const range = progressRanges.find((r) => r.id === rangeId) ?? progressRanges[3];
  const from = range.days ? addDays(today, -(range.days - 1)) : null;
  const series = rows.filter(
    (r) => r.measurement_type === type && r.side === side && (!from || r.measured_on >= from) && r.measured_on <= today,
  );
  const points = withGaps(series.map((r) => ({ date: r.measured_on, value: r.value })));
  const first = points[0]?.date;
  const chartData = points.map((pt) => ({
    ...pt,
    day: first ? daysBetween(first, pt.date) : 0,
    shown: pt.value === null ? null : displayValue(type, pt.value, u),
  }));
  const labelFor = new Map(chartData.map((r) => [r.day, shortDate(r.date, p.date_format)]));
  const withValue = chartData.filter((r) => r.value !== null);

  return (
    <Card className="shadow-soft">
      <CardHeader className="gap-3">
        <CardTitle role="heading" aria-level={2}>
          Measurement history
        </CardTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <RangeSelect id="measure-chart-type" label="Measurement" value={key} onChange={setChosen} options={options} />
          <RangeSelect
            id="measure-chart-range"
            label="Period"
            value={range.id}
            onChange={setRangeId}
            options={progressRanges.map((r) => ({ value: r.id, label: r.label }))}
          />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {withValue.length ? (
          <Sensitive label="Measurement chart">
            <div className="h-56 w-full" aria-hidden data-testid="measurement-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="day"
                    type="number"
                    domain={[0, Math.max(chartData.at(-1)?.day ?? 0, 1)]}
                    ticks={pickTicks(withValue.map((r) => r.day))}
                    tickFormatter={(d: number) => labelFor.get(d) ?? ""}
                    tickLine={false}
                    axisLine={false}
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
                      const row = payload[0].payload as (typeof chartData)[number];
                      if (row.value === null) return null;
                      return (
                        <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                          <p className="font-medium">{formatDate(row.date, p.date_format)}</p>
                          <p>{formatMeasure(type, row.value, u)}</p>
                        </div>
                      );
                    }}
                  />
                  <Line
                    dataKey="shown"
                    stroke="var(--body)"
                    strokeWidth={2}
                    connectNulls={false}
                    dot={{ r: 4, fill: "var(--body)", stroke: "var(--card)", strokeWidth: 2 }}
                    activeDot={{ r: 6, stroke: "var(--card)", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Sensitive>
        ) : (
          <p className="text-sm text-muted-foreground">No readings in this period.</p>
        )}
        <p className="text-xs text-muted-foreground">
          Readings more than three weeks apart aren&apos;t joined by a line.
          {type === "body_fat_percent" && " Body fat readings from scales, calipers and tape are estimates."}
        </p>
      </CardContent>
    </Card>
  );
}

function MeasurementHistory({ rows, onChanged }: { rows: Measurement[]; onChanged: () => void }) {
  const u = useUnits();
  const { preferences: p } = usePreferences();
  const [shown, setShown] = useState(8);
  const byDate = new Map<IsoDate, Measurement[]>();
  for (const r of [...rows].sort((a, b) => b.measured_on.localeCompare(a.measured_on)))
    byDate.set(r.measured_on, [...(byDate.get(r.measured_on) ?? []), r]);
  const dates = [...byDate.keys()];
  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          All measurements
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {dates.slice(0, shown).map((d) => (
          <section key={d} aria-label={formatDate(d, p.date_format)} data-testid="measurement-day">
            <h3 className="text-sm font-medium">{formatDate(d, p.date_format)}</h3>
            <ul className="divide-y">
              {byDate
                .get(d)!
                .sort(
                  (a, b) =>
                    circumferenceOrder(a.measurement_type) - circumferenceOrder(b.measurement_type) ||
                    a.side.localeCompare(b.side),
                )
                .map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-1">
                    <p className="min-w-0 flex-1 text-sm">
                      {nameOf(r.measurement_type, r.side)}:{" "}
                      <Sensitive label={nameOf(r.measurement_type, r.side)}>
                        <span className="font-medium tabular-nums">
                          {formatMeasure(r.measurement_type, r.value, u)}
                        </span>
                      </Sensitive>
                      {r.is_estimate && (
                        <span className="text-muted-foreground">
                          {" "}
                          (estimate
                          {r.method && r.method in bodyFatMethodLabels
                            ? `, ${bodyFatMethodLabels[r.method as BodyFatMethod]}`
                            : ""}
                          )
                        </span>
                      )}
                      {r.notes && <span className="block truncate text-xs text-muted-foreground">{r.notes}</span>}
                    </p>
                    <ReadingActions
                      reading={r}
                      label={`${nameOf(r.measurement_type, r.side).toLowerCase()} on ${r.measured_on}`}
                      onChanged={onChanged}
                    />
                  </li>
                ))}
            </ul>
          </section>
        ))}
        {dates.length > shown && (
          <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setShown((n) => n + 10)}>
            Show older measurements
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

const circumferenceOrder = (t: MeasurementType) =>
  t === "body_fat_percent" ? -1 : (circumferenceTypes as readonly MeasurementType[]).indexOf(t);
