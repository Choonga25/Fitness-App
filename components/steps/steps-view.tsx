"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { removeSteps, saveSteps } from "@/app/(app)/steps/actions";
import { ProgressRing } from "@/components/common/progress-ring";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, formatDate, startOfWeek, todayIn, type IsoDate } from "@/lib/domain/dates";
import {
  goalOn,
  periodStats,
  stepBars,
  stepsByDay,
  type StepGoal,
  type StepRow,
  type StepView,
} from "@/lib/domain/steps";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const n = (v: number, locale: string) => v.toLocaleString(locale);
const pct = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);

function useStepsData() {
  const [data, setData] = useState<{ rows: StepRow[]; goals: StepGoal[] } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from("daily_steps")
        .select("step_date, steps, source, is_preferred")
        .is("deleted_at", null)
        .order("step_date", { ascending: true })
        .limit(5000),
      supabase
        .from("goals")
        .select("target_value, start_date, status, created_at")
        .eq("goal_type", "daily_steps")
        .is("deleted_at", null),
    ]).then(([rows, goals]) => {
      if (cancelled) return;
      if (rows.error) toast.error("Couldn't load your steps. Check your connection and refresh.");
      setData({
        rows: ((rows.data ?? []) as StepRow[]).map((r) => ({ ...r, steps: Number(r.steps) })),
        goals: (goals.data ?? []) as StepGoal[],
      });
    });
    return () => {
      cancelled = true;
    };
  }, [version]);
  return { data, reload };
}

/** Daily steps, goals and history (§17). */
export function StepsView() {
  const { data, reload } = useStepsData();
  const { preferences: p, loaded } = usePreferences();
  const [editing, setEditing] = useState<{ date: IsoDate; steps: number | null } | null>(null);
  const byDay = useMemo(() => (data ? stepsByDay(data.rows) : new Map<IsoDate, number>()), [data]);
  if (!data || !loaded) return <Skeleton className="h-96 rounded-2xl" aria-label="Loading steps" />;

  const today = todayIn(p.timezone);
  const todaySteps = byDay.get(today) ?? null;
  const goal = goalOn(data.goals, today);
  const week = periodStats(byDay, data.goals, startOfWeek(today, p.week_starts_on), today);
  const month = periodStats(byDay, data.goals, `${today.slice(0, 7)}-01`, today);
  const last30 = periodStats(byDay, data.goals, addDays(today, -29), today);
  const days = [...byDay.keys()].filter((d) => d <= today).sort((a, b) => b.localeCompare(a));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="shadow-soft">
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Today
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-5">
            <ProgressRing
              value={todaySteps}
              max={goal ?? 0}
              label="Steps today against goal"
              size={128}
              thickness={12}
              colorClassName="text-steps"
            >
              <span className="text-center">
                <span className="block text-xl font-semibold tabular-nums" data-testid="steps-today">
                  {todaySteps === null ? "–" : n(todaySteps, p.locale)}
                </span>
                <span className="block text-xs text-muted-foreground">steps</span>
              </span>
            </ProgressRing>
            <div className="min-w-0 flex-1 space-y-2 text-sm">
              <p data-testid="steps-goal-text">
                {goal === null
                  ? "No step goal set."
                  : todaySteps === null
                    ? `Goal ${n(goal, p.locale)} steps. Nothing recorded yet.`
                    : `${Math.round((todaySteps / goal) * 100)}% of your ${n(goal, p.locale)} step goal.`}
              </p>
              <Link
                href="/goals"
                className="inline-flex min-h-11 items-center font-medium text-primary hover:underline"
              >
                {goal === null ? "Set a step goal" : "Change step goal"}
              </Link>
            </div>
          </CardContent>
        </Card>
        <StepForm
          today={today}
          key={editing ? `${editing.date}` : "new"}
          initial={editing}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { id: "week-average", label: "This week's average", value: week.average },
          { id: "month-average", label: "This month's average", value: month.average },
          { id: "goal-rate", label: "Goal met, last 30 days", text: pct(last30.goalRate) },
          { id: "days-logged", label: "Days logged, last 30", text: `${last30.daysLogged} of 30` },
        ].map((t) => (
          <Card key={t.id} className="shadow-soft">
            <CardContent className="pt-5">
              <dt className="text-xs text-muted-foreground">{t.label}</dt>
              <dd className="text-lg font-semibold tabular-nums" data-testid={`steps-${t.id}`}>
                {"text" in t ? t.text : t.value === null ? "–" : n(t.value, p.locale)}
              </dd>
            </CardContent>
          </Card>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        Averages are of the days you logged; days with nothing logged aren&apos;t counted as zero. Each day is checked
        against the goal you had on that day.
      </p>

      <StepChart byDay={byDay} goals={data.goals} today={today} />

      <Card className="shadow-soft">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Daily history
          </CardTitle>
        </CardHeader>
        <CardContent>
          {days.length ? (
            <StepHistory
              days={days}
              byDay={byDay}
              goals={data.goals}
              onEdit={(date) => {
                setEditing({ date, steps: byDay.get(date) ?? null });
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onChanged={reload}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No steps logged yet. Add today&apos;s steps above.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StepForm({
  today,
  initial,
  onSaved,
}: {
  today: IsoDate;
  initial: { date: IsoDate; steps: number | null } | null;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(initial?.date ?? today);
  const [value, setValue] = useState(initial?.steps != null ? String(initial.steps) : "");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const steps = Number(value);
      const r = await saveSteps({ step_date: date, steps: value === "" ? NaN : steps });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Steps saved.");
      setValue("");
      onSaved();
    });
  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {initial ? "Change steps" : "Add steps"}
        </CardTitle>
        <CardDescription>Saving a day that already has steps replaces its count.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="w-36 space-y-1.5">
            <Label htmlFor="steps-value">Steps</Label>
            <Input
              id="steps-value"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              className="h-11"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
          </div>
          <div className="w-44 space-y-1.5">
            <Label htmlFor="steps-date">Date</Label>
            <Input
              id="steps-date"
              type="date"
              className="h-11"
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <Button type="submit" className="h-11 rounded-xl" disabled={pending}>
            Save steps
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

const viewLabels: Record<StepView, string> = { days: "Last 30 days", weeks: "Last 12 weeks", months: "Last 12 months" };

function StepChart({
  byDay,
  goals,
  today,
}: {
  byDay: ReadonlyMap<IsoDate, number>;
  goals: StepGoal[];
  today: IsoDate;
}) {
  const { preferences: p } = usePreferences();
  const [view, setView] = useState<StepView>("days");
  const bars = stepBars(byDay, goals, view, today, p.week_starts_on);
  const label = (start: IsoDate) => {
    if (view === "months")
      return new Date(`${start}T00:00:00Z`).toLocaleString(p.locale, { month: "short", timeZone: "UTC" });
    const [, m, d] = start.split("-");
    return p.date_format === "MM/DD/YYYY" ? `${m}/${d}` : `${d}/${m}`;
  };
  const rows = bars.map((b) => ({ ...b, label: label(b.start) }));
  const anyGoal = rows.some((r) => r.goal !== null);
  const anyValue = rows.some((r) => r.value !== null);
  const span = (b: (typeof rows)[number]) =>
    b.start === b.end
      ? formatDate(b.start, p.date_format)
      : `${formatDate(b.start, p.date_format)} to ${formatDate(b.end, p.date_format)}`;

  return (
    <Card className="shadow-soft">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle role="heading" aria-level={2}>
              Step history
            </CardTitle>
            <CardDescription>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-steps" aria-hidden />
                {view === "days" ? "Steps" : "Average steps a day"}
              </span>
              {anyGoal && (
                <span className="ml-4 inline-flex items-center gap-1.5">
                  <span className="h-0 w-4 border-t-2 border-dashed border-muted-foreground" aria-hidden /> Goal
                </span>
              )}
              <span className="sr-only">. The table below lists the same numbers.</span>
            </CardDescription>
          </div>
          <div className="flex rounded-xl border p-1" role="group" aria-label="Chart period">
            {(Object.keys(viewLabels) as StepView[]).map((v) => (
              <Button
                key={v}
                type="button"
                variant={view === v ? "secondary" : "ghost"}
                className="h-9 rounded-lg px-3"
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {v === "days" ? "Days" : v === "weeks" ? "Weeks" : "Months"}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {anyValue ? (
          <div className="h-56" aria-hidden data-testid="steps-chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={12}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof rows)[number];
                    return (
                      <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <p className="font-medium">{span(row)}</p>
                        <p>
                          {row.value === null
                            ? "Nothing logged"
                            : view === "days"
                              ? `${n(row.value, p.locale)} steps`
                              : `${n(row.value, p.locale)} a day over ${row.stats.daysLogged} logged days`}
                        </p>
                        {row.goal !== null && <p className="text-muted-foreground">Goal {n(row.goal, p.locale)}</p>}
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="value"
                  fill="var(--steps)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive={false}
                />
                <Line
                  dataKey="goal"
                  type="stepAfter"
                  stroke="var(--muted-foreground)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing logged in this period.</p>
        )}
        {anyValue && (
          <details>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium">
              Show as a table
            </summary>
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 font-normal">{view === "days" ? "Day" : view === "weeks" ? "Week" : "Month"}</th>
                  <th className="py-1 text-right font-normal">{view === "days" ? "Steps" : "Average a day"}</th>
                  <th className="py-1 text-right font-normal">Goal met</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {[...rows]
                  .reverse()
                  .filter((r) => r.value !== null)
                  .map((r) => (
                    <tr key={r.start}>
                      <td className="py-2">{span(r)}</td>
                      <td className="py-2 text-right tabular-nums">{n(r.value!, p.locale)}</td>
                      <td className="py-2 text-right tabular-nums">
                        {r.stats.daysWithGoal
                          ? view === "days"
                            ? r.stats.daysGoalMet
                              ? "Yes"
                              : "No"
                            : `${r.stats.daysGoalMet} of ${r.stats.daysWithGoal} days`
                          : "–"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

function StepHistory({
  days,
  byDay,
  goals,
  onEdit,
  onChanged,
}: {
  days: IsoDate[];
  byDay: ReadonlyMap<IsoDate, number>;
  goals: StepGoal[];
  onEdit: (date: IsoDate) => void;
  onChanged: () => void;
}) {
  const { preferences: p } = usePreferences();
  const [shown, setShown] = useState(14);
  const [pending, start] = useTransition();
  return (
    <>
      <ul className="divide-y" aria-label="Steps by day">
        {days.slice(0, shown).map((d) => {
          const steps = byDay.get(d)!;
          const goal = goalOn(goals, d);
          return (
            <li key={d} className="flex items-center gap-3 py-1" data-testid="steps-day">
              <div className="min-w-0 flex-1">
                <p className="font-medium tabular-nums">{n(steps, p.locale)} steps</p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(d, p.date_format)}
                  {goal !== null && (steps >= goal ? " · Goal met" : ` · ${Math.round((steps / goal) * 100)}% of goal`)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 rounded-xl"
                aria-label={`Change steps on ${d}`}
                onClick={() => onEdit(d)}
              >
                <Pencil />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 rounded-xl text-destructive"
                aria-label={`Remove steps on ${d}`}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await removeSteps(d);
                    if (!r.ok) toast.error(r.error);
                    else {
                      toast.success("Steps removed.");
                      onChanged();
                    }
                  })
                }
              >
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ul>
      {days.length > shown && (
        <Button
          type="button"
          variant="outline"
          className="mt-3 h-11 rounded-xl"
          onClick={() => setShown((x) => x + 30)}
        >
          Show older days
        </Button>
      )}
    </>
  );
}
