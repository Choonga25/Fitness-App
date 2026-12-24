"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { removeCardio, saveCardio } from "@/app/(app)/cardio/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  activityFields,
  activityLabels,
  activityName,
  activityTypes,
  estimateCalories,
  intensities,
  intensityLabels,
  speedFrom,
  totals,
  weeklyBars,
  type ActivityType,
  type CardioSession,
  type Intensity,
} from "@/lib/domain/cardio";
import { formatDate, startOfWeek, todayIn, type IsoDate } from "@/lib/domain/dates";
import { kmToMi, miToKm, round, type DistanceUnit } from "@/lib/domain/units";
import { formatDuration } from "@/lib/domain/workout";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const CARDIO_COLUMNS =
  "id, session_date, activity_type, custom_activity_name, duration_seconds, distance_m, avg_speed_kmh, incline_percent, resistance_level, avg_heart_rate, max_heart_rate, calories_kcal, calories_source, intensity, notes";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function useCardioData() {
  const [data, setData] = useState<{
    sessions: CardioSession[];
    weightKg: number | null;
    goals: { daily: number | null; weekly: number | null };
  } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from("cardio_sessions")
        .select(CARDIO_COLUMNS)
        .is("deleted_at", null)
        .order("session_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(2000),
      supabase
        .from("body_measurements")
        .select("value")
        .eq("measurement_type", "body_weight")
        .is("deleted_at", null)
        .order("measured_on", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("goals")
        .select("goal_type, target_value")
        .in("goal_type", ["daily_cardio_minutes", "weekly_cardio_minutes"])
        .eq("status", "active")
        .is("deleted_at", null),
    ]).then(([sessions, weight, goals]) => {
      if (cancelled) return;
      if (sessions.error) toast.error("Couldn't load your cardio. Check your connection and refresh.");
      const goal = (t: string) => num(goals.data?.find((g) => g.goal_type === t)?.target_value);
      setData({
        sessions: ((sessions.data ?? []) as Record<string, unknown>[]).map((r) => ({
          ...(r as unknown as CardioSession),
          duration_seconds: Number(r.duration_seconds),
          distance_m: num(r.distance_m),
          avg_speed_kmh: num(r.avg_speed_kmh),
          incline_percent: num(r.incline_percent),
          resistance_level: num(r.resistance_level),
          avg_heart_rate: num(r.avg_heart_rate),
          max_heart_rate: num(r.max_heart_rate),
          calories_kcal: num(r.calories_kcal),
        })),
        weightKg: weight.data ? Number(weight.data.value) : null,
        goals: { daily: goal("daily_cardio_minutes"), weekly: goal("weekly_cardio_minutes") },
      });
    });
    return () => {
      cancelled = true;
    };
  }, [version]);
  return { data, reload };
}

function formatDistance(m: number, unit: DistanceUnit, locale: string) {
  const v = unit === "mi" ? kmToMi(m / 1000) : m / 1000;
  return `${round(v, 2).toLocaleString(locale)} ${unit}`;
}

function formatSpeed(kmh: number, unit: DistanceUnit, locale: string) {
  return `${round(unit === "mi" ? kmToMi(kmh) : kmh, 1).toLocaleString(locale)} ${unit === "mi" ? "mph" : "km/h"}`;
}

type Editing = { mode: "new" } | { mode: "edit" | "copy"; session: CardioSession };

/** Cardio sessions, goals and history (§16). */
export function CardioView() {
  const { data, reload } = useCardioData();
  const { preferences: p, loaded } = usePreferences();
  const [editing, setEditing] = useState<Editing | null>(null);
  if (!data || !loaded) return <Skeleton className="h-96 rounded-2xl" aria-label="Loading cardio" />;

  const today = todayIn(p.timezone);
  const weekStart = startOfWeek(today, p.week_starts_on);
  const todayTotals = totals(data.sessions.filter((s) => s.session_date === today));
  const week = totals(data.sessions.filter((s) => s.session_date >= weekStart && s.session_date <= today));

  return (
    <div className="space-y-4">
      <Button type="button" className="h-11 rounded-xl" onClick={() => setEditing({ mode: "new" })}>
        <Plus aria-hidden /> Log cardio
      </Button>

      <div className="grid gap-4 md:grid-cols-2">
        <GoalCard
          title="Today"
          testId="cardio-today"
          minutes={todayTotals.minutes}
          sessions={todayTotals.sessions}
          goal={data.goals.daily}
          goalName="daily"
        />
        <GoalCard
          title="This week"
          testId="cardio-week"
          minutes={week.minutes}
          sessions={week.sessions}
          goal={data.goals.weekly}
          goalName="weekly"
          extra={week.distanceM > 0 ? formatDistance(week.distanceM, p.distance_unit, p.locale) : null}
        />
      </div>

      <CardioChart sessions={data.sessions} today={today} />

      <Card className="shadow-soft">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Sessions
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.sessions.length ? (
            <SessionList sessions={data.sessions} onEdit={setEditing} onChanged={reload} />
          ) : (
            <p className="text-sm text-muted-foreground">No cardio logged yet. Tap Log cardio to add a session.</p>
          )}
        </CardContent>
      </Card>

      <CardioDialog
        editing={editing}
        today={today}
        weightKg={data.weightKg}
        onOpenChange={(o) => !o && setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload();
        }}
      />
    </div>
  );
}

function GoalCard({
  title,
  testId,
  minutes,
  sessions,
  goal,
  goalName,
  extra,
}: {
  title: string;
  testId: string;
  minutes: number;
  sessions: number;
  goal: number | null;
  goalName: string;
  extra?: string | null;
}) {
  return (
    <Card className="shadow-soft" data-testid={testId}>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
        <CardDescription>
          {sessions} {sessions === 1 ? "session" : "sessions"}
          {extra ? `, ${extra}` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-2xl font-semibold tabular-nums" data-testid={`${testId}-minutes`}>
          {minutes} min
          {goal !== null && <span className="text-base font-normal text-muted-foreground"> of {goal}</span>}
        </p>
        {goal !== null ? (
          <Progress
            value={Math.min(100, (minutes / goal) * 100)}
            aria-label={`${title} cardio against ${goalName} goal`}
          />
        ) : (
          <Link
            href="/goals"
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          >
            Set a {goalName} cardio goal
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

type Metric = "minutes" | "sessions" | "distance";

function CardioChart({ sessions, today }: { sessions: CardioSession[]; today: IsoDate }) {
  const { preferences: p } = usePreferences();
  const [metric, setMetric] = useState<Metric>("minutes");
  const bars = weeklyBars(sessions, today, p.week_starts_on).map((b) => ({
    ...b,
    label: (() => {
      const [, m, d] = b.start.split("-");
      return p.date_format === "MM/DD/YYYY" ? `${m}/${d}` : `${d}/${m}`;
    })(),
    value:
      metric === "minutes"
        ? b.minutes
        : metric === "sessions"
          ? b.sessions
          : round(p.distance_unit === "mi" ? kmToMi(b.distanceM / 1000) : b.distanceM / 1000, 1),
  }));
  const unit = metric === "minutes" ? "min" : metric === "sessions" ? "" : p.distance_unit;
  const fmt = (b: (typeof bars)[number]) =>
    metric === "minutes"
      ? `${b.minutes} min`
      : metric === "sessions"
        ? `${b.sessions} ${b.sessions === 1 ? "session" : "sessions"}`
        : formatDistance(b.distanceM, p.distance_unit, p.locale);
  const any = bars.some((b) => b.sessions > 0);

  return (
    <Card className="shadow-soft">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle role="heading" aria-level={2}>
              Last 12 weeks
            </CardTitle>
            <CardDescription>
              {metric === "minutes" ? "Minutes" : metric === "sessions" ? "Sessions" : "Distance"} each week.
              <span className="sr-only"> The table below lists the same numbers.</span>
            </CardDescription>
          </div>
          <div className="flex rounded-xl border p-1" role="group" aria-label="Chart measure">
            {(["minutes", "sessions", "distance"] as const).map((m) => (
              <Button
                key={m}
                type="button"
                variant={metric === m ? "secondary" : "ghost"}
                className="h-9 rounded-lg px-3"
                aria-pressed={metric === m}
                onClick={() => setMetric(m)}
              >
                {m === "minutes" ? "Time" : m === "sessions" ? "Sessions" : "Distance"}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {any ? (
          <div className="h-56" aria-hidden data-testid="cardio-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bars} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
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
                  width={40}
                  allowDecimals={metric === "distance"}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const b = payload[0].payload as (typeof bars)[number];
                    return (
                      <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <p className="font-medium">Week of {formatDate(b.start, p.date_format)}</p>
                        <p>{fmt(b)}</p>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="value"
                  name={unit}
                  fill="var(--cardio)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No cardio in the last 12 weeks.</p>
        )}
        {any && (
          <details>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium">
              Show as a table
            </summary>
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 font-normal">Week of</th>
                  <th className="py-1 text-right font-normal">Sessions</th>
                  <th className="py-1 text-right font-normal">Time</th>
                  <th className="py-1 text-right font-normal">Distance</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {[...bars]
                  .reverse()
                  .filter((b) => b.sessions)
                  .map((b) => (
                    <tr key={b.start}>
                      <td className="py-2">{formatDate(b.start, p.date_format)}</td>
                      <td className="py-2 text-right tabular-nums">{b.sessions}</td>
                      <td className="py-2 text-right tabular-nums">{b.minutes} min</td>
                      <td className="py-2 text-right tabular-nums">
                        {b.distanceM ? formatDistance(b.distanceM, p.distance_unit, p.locale) : "–"}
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

function SessionList({
  sessions,
  onEdit,
  onChanged,
}: {
  sessions: CardioSession[];
  onEdit: (e: Editing) => void;
  onChanged: () => void;
}) {
  const { preferences: p } = usePreferences();
  const [shown, setShown] = useState(15);
  const [pending, start] = useTransition();
  return (
    <>
      <ul className="divide-y" aria-label="Cardio sessions">
        {sessions.slice(0, shown).map((s) => {
          const details = [
            formatDuration(s.duration_seconds),
            s.distance_m ? formatDistance(s.distance_m, p.distance_unit, p.locale) : null,
            s.avg_speed_kmh ? formatSpeed(s.avg_speed_kmh, p.distance_unit, p.locale) : null,
            s.incline_percent !== null ? `${s.incline_percent}% incline` : null,
            s.resistance_level !== null ? `level ${s.resistance_level}` : null,
            s.avg_heart_rate ? `${s.avg_heart_rate} bpm avg` : null,
          ].filter(Boolean);
          const name = activityName(s);
          return (
            <li key={s.id} className="flex items-start gap-2 py-2" data-testid="cardio-session">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {name}
                  {s.intensity && (
                    <span className="font-normal text-muted-foreground"> · {intensityLabels[s.intensity]}</span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground tabular-nums">{details.join(" · ")}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(s.session_date, p.date_format)}
                  {s.calories_kcal !== null && (
                    <>
                      {" · "}
                      {Math.round(s.calories_kcal).toLocaleString(p.locale)} kcal{" "}
                      <Badge variant="secondary" className="ml-1">
                        {s.calories_source === "measured" ? "Measured" : "Estimate"}
                      </Badge>
                    </>
                  )}
                </p>
                {s.notes && <p className="truncate text-xs text-muted-foreground">{s.notes}</p>}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 rounded-xl"
                aria-label={`Edit ${name} on ${s.session_date}`}
                onClick={() => onEdit({ mode: "edit", session: s })}
              >
                <Pencil />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 rounded-xl"
                aria-label={`Log ${name} again`}
                onClick={() => onEdit({ mode: "copy", session: s })}
              >
                <Copy />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 rounded-xl text-destructive"
                aria-label={`Remove ${name} on ${s.session_date}`}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await removeCardio(s.id);
                    if (!r.ok) toast.error(r.error);
                    else {
                      toast.success("Session removed.");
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
      {sessions.length > shown && (
        <Button
          type="button"
          variant="outline"
          className="mt-3 h-11 rounded-xl"
          onClick={() => setShown((x) => x + 30)}
        >
          Show older sessions
        </Button>
      )}
    </>
  );
}

type CaloriesMode = "estimate" | "measured" | "none";

interface FormState {
  date: IsoDate;
  activity: ActivityType;
  customName: string;
  minutes: string;
  distance: string;
  speed: string;
  incline: string;
  resistance: string;
  avgHr: string;
  maxHr: string;
  intensity: Intensity;
  caloriesMode: CaloriesMode;
  calories: string;
  notes: string;
}

const str = (v: number | null) => (v === null ? "" : String(v));

function initialState(editing: Editing | null, today: IsoDate, unit: DistanceUnit): FormState {
  if (!editing || editing.mode === "new")
    return {
      date: today,
      activity: "incline_walk",
      customName: "",
      minutes: "",
      distance: "",
      speed: "",
      incline: "",
      resistance: "",
      avgHr: "",
      maxHr: "",
      intensity: "moderate",
      caloriesMode: "estimate",
      calories: "",
      notes: "",
    };
  const s = editing.session;
  const dist =
    s.distance_m === null ? null : round(unit === "mi" ? kmToMi(s.distance_m / 1000) : s.distance_m / 1000, 2);
  const speed = s.avg_speed_kmh === null ? null : round(unit === "mi" ? kmToMi(s.avg_speed_kmh) : s.avg_speed_kmh, 1);
  return {
    date: editing.mode === "copy" ? today : s.session_date,
    activity: s.activity_type,
    customName: s.custom_activity_name ?? "",
    minutes: str(round(s.duration_seconds / 60, 1)),
    distance: str(dist),
    speed: str(speed),
    incline: str(s.incline_percent),
    resistance: str(s.resistance_level),
    avgHr: str(s.avg_heart_rate),
    maxHr: str(s.max_heart_rate),
    intensity: s.intensity ?? "moderate",
    caloriesMode: s.calories_source === "measured" ? "measured" : s.calories_source === "none" ? "none" : "estimate",
    calories: s.calories_source === "measured" ? str(s.calories_kcal) : "",
    notes: s.notes ?? "",
  };
}

function CardioDialog({
  editing,
  today,
  weightKg,
  onOpenChange,
  onSaved,
}: {
  editing: Editing | null;
  today: IsoDate;
  weightKg: number | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={!!editing} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {editing && (
          <CardioForm
            key={editing.mode === "new" ? "new" : `${editing.mode}-${editing.session.id}`}
            editing={editing}
            today={today}
            weightKg={weightKg}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CardioForm({
  editing,
  today,
  weightKg,
  onSaved,
}: {
  editing: Editing;
  today: IsoDate;
  weightKg: number | null;
  onSaved: () => void;
}) {
  const { preferences: p } = usePreferences();
  const unit = p.distance_unit;
  const [f, setF] = useState<FormState>(() => initialState(editing, today, unit));
  const [pending, start] = useTransition();
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }));
  const fields = activityFields[f.activity];
  const numOrNull = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));

  const durationSeconds = Math.round((numOrNull(f.minutes) ?? 0) * 60);
  const distanceKm = fields.includes("distance") ? numOrNull(f.distance) : null;
  const distanceM = distanceKm === null ? null : Math.round((unit === "mi" ? miToKm(distanceKm) : distanceKm) * 1000);
  const typedSpeed = fields.includes("speed") ? numOrNull(f.speed) : null;
  const speedKmh =
    typedSpeed !== null
      ? unit === "mi"
        ? round(miToKm(typedSpeed), 2)
        : typedSpeed
      : speedFrom(distanceM, durationSeconds);
  const incline = fields.includes("incline") ? numOrNull(f.incline) : null;
  const estimate = estimateCalories({
    activity: f.activity,
    durationSeconds,
    weightKg,
    intensity: f.intensity,
    speedKmh,
    inclinePercent: incline,
  });

  const save = () =>
    start(async () => {
      const calories =
        f.caloriesMode === "measured" ? numOrNull(f.calories) : f.caloriesMode === "estimate" ? estimate : null;
      if (f.caloriesMode === "measured" && calories === null) {
        toast.error("Enter the calories from your device, or choose another option.");
        return;
      }
      const r = await saveCardio({
        id: editing.mode === "edit" ? editing.session.id : null,
        session_date: f.date,
        activity_type: f.activity,
        custom_activity_name: f.activity === "custom" ? f.customName.trim() || null : null,
        duration_seconds: durationSeconds,
        distance_m: distanceM,
        avg_speed_kmh: speedKmh,
        incline_percent: incline,
        resistance_level: fields.includes("resistance") ? numOrNull(f.resistance) : null,
        avg_heart_rate: numOrNull(f.avgHr),
        max_heart_rate: numOrNull(f.maxHr),
        calories_kcal: calories,
        calories_source: calories === null ? "none" : f.caloriesMode === "measured" ? "measured" : "estimated",
        intensity: f.intensity,
        notes: f.notes.trim() || null,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Cardio saved.");
      onSaved();
    });

  const numberField = (id: string, label: string, key: keyof FormState, step = "0.1") => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        min="0"
        className="h-11"
        value={f[key] as string}
        onChange={(e) => set(key, e.target.value as never)}
      />
    </div>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editing.mode === "edit" ? "Edit cardio" : "Log cardio"}</DialogTitle>
        <DialogDescription>Fill in what you know. Only the activity and time are needed.</DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5 sm:col-span-1">
            <Label htmlFor="cardio-activity">Activity</Label>
            <select
              id="cardio-activity"
              className="h-11 w-full rounded-xl border bg-card px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              value={f.activity}
              onChange={(e) => set("activity", e.target.value as ActivityType)}
            >
              {activityTypes.map((a) => (
                <option key={a} value={a}>
                  {activityLabels[a]}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2 space-y-1.5 sm:col-span-1">
            <Label htmlFor="cardio-date">Date</Label>
            <Input
              id="cardio-date"
              type="date"
              className="h-11"
              max={today}
              value={f.date}
              onChange={(e) => set("date", e.target.value)}
              required
            />
          </div>
          {f.activity === "custom" && (
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="cardio-custom">Activity name</Label>
              <Input
                id="cardio-custom"
                className="h-11"
                maxLength={80}
                value={f.customName}
                onChange={(e) => set("customName", e.target.value)}
                required
              />
            </div>
          )}
          {numberField("cardio-minutes", "Time (minutes)", "minutes", "1")}
          <div className="space-y-1.5">
            <Label htmlFor="cardio-intensity">Effort</Label>
            <select
              id="cardio-intensity"
              className="h-11 w-full rounded-xl border bg-card px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              value={f.intensity}
              onChange={(e) => set("intensity", e.target.value as Intensity)}
            >
              {intensities.map((i) => (
                <option key={i} value={i}>
                  {intensityLabels[i]}
                </option>
              ))}
            </select>
          </div>
          {fields.includes("distance") && numberField("cardio-distance", `Distance (${unit})`, "distance", "0.01")}
          {fields.includes("speed") &&
            numberField("cardio-speed", `Speed (${unit === "mi" ? "mph" : "km/h"})`, "speed")}
          {fields.includes("incline") && numberField("cardio-incline", "Incline (%)", "incline", "0.5")}
          {fields.includes("resistance") && numberField("cardio-resistance", "Resistance level", "resistance", "1")}
          {numberField("cardio-avg-hr", "Avg heart rate (bpm)", "avgHr", "1")}
          {numberField("cardio-max-hr", "Max heart rate (bpm)", "maxHr", "1")}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Calories</legend>
          {(
            [
              ["estimate", "Estimate for me"],
              ["measured", "From my watch or machine"],
              ["none", "Don't record calories"],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="radio"
                name="cardio-calories-mode"
                className="size-4"
                checked={f.caloriesMode === v}
                onChange={() => set("caloriesMode", v)}
              />
              {label}
            </label>
          ))}
          {f.caloriesMode === "estimate" && (
            <p className="text-sm text-muted-foreground" data-testid="calorie-estimate">
              {estimate !== null ? (
                <>
                  About <span className="font-medium text-foreground">{estimate.toLocaleString(p.locale)} kcal</span>{" "}
                  (estimate), on top of what you&apos;d burn at rest. Worked out from the activity, time,
                  {speedKmh &&
                  (f.activity === "incline_walk" || f.activity === "running" || f.activity === "outdoor_walk")
                    ? " speed, incline"
                    : " effort"}{" "}
                  and your latest weight.
                </>
              ) : weightKg === null ? (
                <>
                  Add a weigh-in on{" "}
                  <Link href="/body" className="font-medium text-primary hover:underline">
                    Body Progress
                  </Link>{" "}
                  to estimate calories.
                </>
              ) : (
                "Enter the time to see an estimate."
              )}
            </p>
          )}
          {f.caloriesMode === "measured" &&
            numberField("cardio-calories", "Calories from your device (kcal)", "calories", "1")}
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="cardio-notes">Notes (optional)</Label>
          <Input
            id="cardio-notes"
            className="h-11"
            maxLength={500}
            value={f.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </div>
        <Button type="submit" className="h-11 rounded-xl" disabled={pending}>
          Save session
        </Button>
      </form>
    </>
  );
}
