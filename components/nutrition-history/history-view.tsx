"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, todayIn, type IsoDate } from "@/lib/domain/dates";
import {
  historyDays,
  periodDates,
  shiftPeriod,
  summarise,
  weeksOf,
  type DayTarget,
  type HistoryDay,
  type HistoryPeriod,
  type PeriodSummary,
} from "@/lib/domain/nutrition-history";
import type { NutrientValues } from "@/lib/domain/nutrition";
import { formatEnergy, kcalToKj, round } from "@/lib/domain/units";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Entry = NutrientValues & { entry_date: string };

function useHistoryData(from: IsoDate | null, to: IsoDate | null) {
  const [data, setData] = useState<{ key: string; entries: Entry[]; targets: DayTarget[] } | null>(null);
  useEffect(() => {
    if (!from || !to) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from("food_diary_entries")
        .select("entry_date, energy_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg")
        .gte("entry_date", from)
        .lte("entry_date", to)
        .is("deleted_at", null)
        .limit(5000),
      supabase
        .from("nutrition_targets")
        .select("effective_from, calories_kcal, protein_g, carbs_g, fat_g")
        .lte("effective_from", to)
        .is("deleted_at", null),
    ]).then(([entries, targets]) => {
      if (cancelled) return;
      if (entries.error || targets.error) toast.error("Couldn't load your history. Check your connection and refresh.");
      const num = (v: unknown) => (v == null ? null : Number(v));
      setData({
        key: `${from}:${to}`,
        entries: (entries.data ?? []).map((r) => ({
          entry_date: r.entry_date as string,
          energy_kcal: num(r.energy_kcal),
          protein_g: num(r.protein_g),
          carbs_g: num(r.carbs_g),
          fat_g: num(r.fat_g),
          fibre_g: num(r.fibre_g),
          sugar_g: num(r.sugar_g),
          sodium_mg: num(r.sodium_mg),
        })),
        targets: (targets.data ?? []).map((t) => ({
          effective_from: t.effective_from as string,
          calories_kcal: Number(t.calories_kcal),
          protein_g: Number(t.protein_g),
          carbs_g: Number(t.carbs_g),
          fat_g: Number(t.fat_g),
        })),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [from, to]);
  return data && data.key === `${from}:${to}` ? data : null;
}

/** Daily, weekly and monthly nutrition history (§7). */
export function NutritionHistory() {
  const { preferences: p, loaded } = usePreferences();
  const today = useMemo(() => (loaded ? todayIn(p.timezone) : null), [loaded, p.timezone]);
  const [period, setPeriod] = useState<HistoryPeriod>("week");
  const [anchor, setAnchor] = useState<IsoDate | null>(null);
  const date = anchor ?? today;
  const dates = useMemo(
    () => (date ? periodDates(date, period, p.week_starts_on) : null),
    [date, period, p.week_starts_on],
  );
  const data = useHistoryData(dates?.[0] ?? null, dates?.at(-1) ?? null);

  if (!today || !dates) return <Skeleton className="h-96 rounded-2xl" aria-label="Loading history" />;

  const isCurrent = dates.includes(today);
  const label =
    period === "month"
      ? new Intl.DateTimeFormat(p.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
          new Date(`${dates[0]}T00:00:00Z`),
        )
      : `${formatDate(dates[0], p.date_format)} to ${formatDate(dates[6], p.date_format)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border p-1" role="group" aria-label="History period">
          {(["week", "month"] as const).map((v) => (
            <Button
              key={v}
              type="button"
              variant={period === v ? "default" : "ghost"}
              className="h-9 rounded-lg px-4"
              aria-pressed={period === v}
              onClick={() => setPeriod(v)}
            >
              {v === "week" ? "Week" : "Month"}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 rounded-xl"
            aria-label={`Previous ${period}`}
            onClick={() => setAnchor(shiftPeriod(dates[0], period, -1, p.week_starts_on))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <p className="min-w-44 text-center text-sm font-medium" data-testid="history-period" aria-live="polite">
            {isCurrent ? (period === "week" ? "This week" : "This month") : label}
          </p>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 rounded-xl"
            aria-label={`Next ${period}`}
            disabled={isCurrent}
            onClick={() => setAnchor(shiftPeriod(dates[0], period, 1, p.week_starts_on))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      {!data ? (
        <Skeleton className="h-96 rounded-2xl" aria-label="Loading history" />
      ) : (
        <HistoryBody
          days={historyDays(
            dates.filter((d) => d <= today),
            data.entries,
            data.targets,
          )}
          period={period}
          periodLength={dates.filter((d) => d <= today).length}
        />
      )}
    </div>
  );
}

function HistoryBody({
  days,
  period,
  periodLength,
}: {
  days: HistoryDay[];
  period: HistoryPeriod;
  periodLength: number;
}) {
  const { preferences: p } = usePreferences();
  const summary = summarise(days);
  const energyLabel = p.energy_unit === "kj" ? "kJ" : "kcal";
  const toUnit = (kcal: number) => (p.energy_unit === "kj" ? Math.round(kcalToKj(kcal)) : Math.round(kcal));

  if (summary.loggedDays === 0) {
    return (
      <Card className="shadow-soft">
        <CardContent className="pt-6 text-sm text-muted-foreground" data-testid="history-empty">
          Nothing logged in this {period}. Food you add to the diary shows here.
        </CardContent>
      </Card>
    );
  }

  const chartData = days.map((d) => ({
    date: d.date,
    label:
      period === "week"
        ? new Intl.DateTimeFormat(p.locale, { weekday: "short", timeZone: "UTC" }).format(
            new Date(`${d.date}T00:00:00Z`),
          )
        : String(Number(d.date.slice(8))),
    eaten: d.totals ? toUnit(d.totals.values.energy_kcal) : null,
    target: d.target ? toUnit(d.target.calories_kcal) : null,
  }));

  return (
    <div className="space-y-5">
      <Averages summary={summary} periodLength={periodLength} />

      <Card className="shadow-soft">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Daily calories
          </CardTitle>
          <CardDescription>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-nutrition" aria-hidden /> Eaten
            </span>
            <span className="ml-4 inline-flex items-center gap-1.5">
              <span className="h-0 w-4 border-t-2 border-dashed border-muted-foreground" aria-hidden /> Target
            </span>
            <span className="sr-only">. The table below lists the same numbers.</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-56" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 4, bottom: 0, left: -12 }}
                barCategoryGap={period === "week" ? "30%" : "15%"}
              >
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  interval={period === "month" ? "preserveStartEnd" : 0}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                />
                <YAxis
                  tickFormatter={(v: number) => v.toLocaleString("en-AU")}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof chartData)[number];
                    return (
                      <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <p className="font-medium">{formatDate(row.date, p.date_format)}</p>
                        <p>
                          {row.eaten === null
                            ? "Nothing logged"
                            : `${row.eaten.toLocaleString("en-AU")} ${energyLabel} eaten`}
                        </p>
                        {row.target !== null && (
                          <p className="text-muted-foreground">
                            Target {row.target.toLocaleString("en-AU")} {energyLabel}
                          </p>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="eaten"
                  fill="var(--nutrition)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                  isAnimationActive={false}
                />
                <Line
                  dataKey="target"
                  type="stepAfter"
                  stroke="var(--muted-foreground)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {period === "month" && <WeeklyTable days={days} />}
      <DailyTable days={period === "month" ? days.filter((d) => d.totals) : days} />
    </div>
  );
}

function Averages({ summary, periodLength }: { summary: PeriodSummary; periodLength: number }) {
  const { preferences: p } = usePreferences();
  const a = summary.average!;
  const t = summary.averageTarget;
  const tiles = [
    {
      label: "Calories",
      value: formatEnergy(a.energy_kcal, p.energy_unit),
      target: t ? formatEnergy(t.energy_kcal, p.energy_unit) : null,
    },
    { label: "Protein", value: `${round(a.protein_g, 0)} g`, target: t ? `${round(t.protein_g, 0)} g` : null },
    { label: "Carbohydrates", value: `${round(a.carbs_g, 0)} g`, target: t ? `${round(t.carbs_g, 0)} g` : null },
    { label: "Fat", value: `${round(a.fat_g, 0)} g`, target: t ? `${round(t.fat_g, 0)} g` : null },
  ];
  return (
    <Card className="shadow-soft" data-testid="history-averages">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Daily average
        </CardTitle>
        <CardDescription>
          Average of the {summary.loggedDays} {summary.loggedDays === 1 ? "day" : "days"} with food logged, out of{" "}
          {periodLength}. Days with nothing logged aren&apos;t counted as zero.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-xl border p-3">
              <dt className="text-xs text-muted-foreground">{tile.label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{tile.value}</dd>
              {tile.target && <dd className="text-xs text-muted-foreground tabular-nums">Target {tile.target}</dd>}
            </div>
          ))}
        </dl>
        {summary.incomplete && (
          <p className="mt-3 text-xs text-muted-foreground">
            Some foods don&apos;t list calories or every macro, so these averages may be low.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function DailyTable({ days }: { days: HistoryDay[] }) {
  const { preferences: p } = usePreferences();
  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Day by day
        </CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm whitespace-nowrap" data-testid="history-daily">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 font-medium">
                Date
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Energy
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Protein
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Carbs
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Fat
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {[...days].reverse().map((d) => (
              <tr key={d.date} className={cn(!d.totals && "text-muted-foreground")}>
                <th scope="row" className="py-2 text-left font-normal">
                  {new Intl.DateTimeFormat(p.locale, { weekday: "short", timeZone: "UTC" }).format(
                    new Date(`${d.date}T00:00:00Z`),
                  )}{" "}
                  {formatDate(d.date, p.date_format)}
                </th>
                {d.totals ? (
                  <>
                    <td className="py-2 text-right tabular-nums">
                      {formatEnergy(d.totals.values.energy_kcal, p.energy_unit)}
                      {d.totals.incomplete.has("energy_kcal") && <span title="Some foods don't list this"> *</span>}
                    </td>
                    <td className="py-2 text-right tabular-nums">{round(d.totals.values.protein_g, 0)} g</td>
                    <td className="py-2 text-right tabular-nums">{round(d.totals.values.carbs_g, 0)} g</td>
                    <td className="py-2 text-right tabular-nums">{round(d.totals.values.fat_g, 0)} g</td>
                  </>
                ) : (
                  <td colSpan={4} className="py-2 text-right">
                    Nothing logged
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function WeeklyTable({ days }: { days: HistoryDay[] }) {
  const { preferences: p } = usePreferences();
  const weeks = weeksOf(days, p.week_starts_on);
  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Week by week
        </CardTitle>
        <CardDescription>Daily averages for each week, from days with food logged.</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm whitespace-nowrap" data-testid="history-weekly">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 font-medium">
                Week
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Days logged
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Energy
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Protein
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {weeks.map((w) => (
              <tr key={w.weekStart} className={cn(!w.summary.average && "text-muted-foreground")}>
                <th scope="row" className="py-2 pr-2 text-left font-normal whitespace-normal">
                  {formatDate(w.from, p.date_format)} to {formatDate(w.to, p.date_format)}
                </th>
                <td className="py-2 text-right tabular-nums">{w.summary.loggedDays}</td>
                <td className="py-2 text-right tabular-nums">
                  {w.summary.average ? formatEnergy(w.summary.average.energy_kcal, p.energy_unit) : "–"}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {w.summary.average ? `${round(w.summary.average.protein_g, 0)} g` : "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
