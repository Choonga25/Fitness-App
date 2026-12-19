"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Eye,
  EyeOff,
  LayoutGrid,
  Minus,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { ProgressRing } from "@/components/common/progress-ring";
import { DayTotals } from "@/components/diary/diary-view";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  dashboardCards,
  moveCard,
  resolveLayout,
  setCardHidden,
  weightSummary,
  type DashboardCardId,
  type LayoutItem,
  type Reading,
} from "@/lib/domain/dashboard";
import { addDays, formatDate, startOfWeek, todayIn } from "@/lib/domain/dates";
import { daysRemaining, fitnessGoalLabels, goalTypeInfo } from "@/lib/domain/goals";
import { sumEntries } from "@/lib/domain/nutrition";
import { formatWeight, round } from "@/lib/domain/units";
import { categoryStyles, findNavItem } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { GoalRow } from "@/components/goals/use-goals-data";
import { useDashboardData, type DashboardData } from "./use-dashboard-data";

const cardTitle = Object.fromEntries(dashboardCards.map((c) => [c.id, c.title])) as Record<DashboardCardId, string>;

/** The personalised dashboard (§6): today's numbers, quick actions, and cards you can reorder and hide. */
export function DashboardView() {
  const { preferences: p, loaded, update } = usePreferences();
  const period = useMemo(() => {
    if (!loaded) return null;
    const today = todayIn(p.timezone);
    const weekStart = startOfWeek(today, p.week_starts_on);
    return { today, weekStart, weekEnd: addDays(weekStart, 6) };
  }, [loaded, p.timezone, p.week_starts_on]);
  const data = useDashboardData(period);
  const [editing, setEditing] = useState(false);

  const medicationHidden = p.hidden_categories.includes("medication");
  const layout = resolveLayout(p.dashboard_layout).filter((i) => !(i.id === "medication" && medicationHidden));
  const saveLayout = (next: LayoutItem[]) => {
    // Keep the medication card's place when it's hidden from view in settings.
    const full = resolveLayout(p.dashboard_layout);
    const merged = medicationHidden ? [...next, ...full.filter((i) => i.id === "medication")] : next;
    void update({ dashboard_layout: merged });
  };

  if (!period || !data) {
    return (
      <div className="grid gap-5 lg:grid-cols-2" aria-busy="true" aria-label="Loading dashboard">
        <Skeleton className="h-72 rounded-2xl lg:col-span-2" />
        <Skeleton className="h-48 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  const visible = layout.filter((i) => !i.hidden);
  const hidden = layout.filter((i) => i.hidden);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-xl"
          aria-pressed={p.privacy_mode}
          onClick={() => update({ privacy_mode: !p.privacy_mode })}
        >
          {p.privacy_mode ? <EyeOff aria-hidden /> : <Eye aria-hidden />} Privacy mode {p.privacy_mode ? "on" : "off"}
        </Button>
        <Button
          type="button"
          variant={editing ? "default" : "outline"}
          className="h-11 rounded-xl"
          onClick={() => setEditing((e) => !e)}
        >
          <LayoutGrid aria-hidden /> {editing ? "Done" : "Edit dashboard"}
        </Button>
      </div>

      {editing && (
        <p className="text-sm text-muted-foreground" role="status">
          Move cards up or down, or hide the ones you don&apos;t need. Changes save as you go.
        </p>
      )}

      {visible.length === 0 && !editing && (
        <Card className="shadow-soft">
          <CardContent className="pt-6 text-sm text-muted-foreground">
            Every card is hidden. Choose Edit dashboard to show some again.
          </CardContent>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {visible.map((item, index) => (
          <DashboardCard
            key={item.id}
            id={item.id}
            wide={item.id === "nutrition" || item.id === "quick_actions"}
            editing={editing}
            isFirst={index === 0}
            isLast={index === visible.length - 1}
            onMove={(dir) => saveLayout(moveCard(layout, item.id, dir))}
            onHide={() => saveLayout(setCardHidden(layout, item.id, true))}
          >
            {renderCard(item.id, data, period.today, medicationHidden)}
          </DashboardCard>
        ))}
      </div>

      {editing && hidden.length > 0 && (
        <Card className="shadow-soft" data-testid="hidden-cards">
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Hidden cards
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {hidden.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
                  <span className="text-sm">{cardTitle[i.id]}</span>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-xl"
                    aria-label={`Show ${cardTitle[i.id]}`}
                    onClick={() => saveLayout(setCardHidden(layout, i.id, false))}
                  >
                    <Eye aria-hidden /> Show
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DashboardCard({
  id,
  wide,
  editing,
  isFirst,
  isLast,
  onMove,
  onHide,
  children,
}: {
  id: DashboardCardId;
  wide: boolean;
  editing: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (direction: -1 | 1) => void;
  onHide: () => void;
  children: ReactNode;
}) {
  const title = cardTitle[id];
  return (
    <Card
      className={cn("shadow-soft", wide && "lg:col-span-2", editing && "ring-2 ring-primary/30")}
      data-testid={`card-${id}`}
      aria-labelledby={`card-title-${id}`}
      role="region"
    >
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle role="heading" aria-level={2} id={`card-title-${id}`}>
          {title}
        </CardTitle>
        {editing && (
          <div className="flex gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 rounded-xl"
              aria-label={`Move ${title} up`}
              disabled={isFirst}
              onClick={() => onMove(-1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 rounded-xl"
              aria-label={`Move ${title} down`}
              disabled={isLast}
              onClick={() => onMove(1)}
            >
              <ArrowDown aria-hidden />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-xl"
              aria-label={`Hide ${title}`}
              onClick={onHide}
            >
              <EyeOff aria-hidden /> Hide
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function renderCard(id: DashboardCardId, data: DashboardData, today: string, medicationHidden: boolean) {
  switch (id) {
    case "nutrition":
      return <NutritionCard data={data} />;
    case "quick_actions":
      return <QuickActions medicationHidden={medicationHidden} />;
    case "goal":
      return <GoalCard goals={data.goals} today={today} />;
    case "activity":
      return <ActivityCard data={data} />;
    case "workout":
      return <TodayWorkoutCard workout={data.todayWorkout} />;
    case "weekly_training":
      return <WeeklyTrainingCard data={data} />;
    case "body_weight":
      return <WeightCard readings={data.weights} today={today} />;
    case "planned_meals":
      return <LaterPhase href="/meal-planner" text="Meals planned for today will show here." />;
    case "medication":
      return <LaterPhase href="/diary" text="Upcoming reminders from your private diary will show here." sensitive />;
  }
}

/** Hides a sensitive value behind a placeholder while privacy mode is on, until tapped (§6, §22). */
function Sensitive({ label, children }: { label: string; children: ReactNode }) {
  const { preferences: p } = usePreferences();
  const [shown, setShown] = useState(false);
  if (!p.privacy_mode || shown) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className="inline-flex min-h-11 items-center rounded-lg bg-muted px-3 text-sm text-muted-foreground"
      aria-label={`${label} hidden by privacy mode. Show`}
      data-testid="sensitive-hidden"
    >
      <span className="blur-[3px] select-none" aria-hidden>
        ●●●●
      </span>
      <span className="ml-2 text-xs">Tap to show</span>
    </button>
  );
}

function CardLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="mt-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
    >
      {children} <ChevronRight className="size-4" aria-hidden />
    </Link>
  );
}

function LaterPhase({ href, text, sensitive }: { href: string; text: string; sensitive?: boolean }) {
  const item = findNavItem(href)!;
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {sensitive ? "Nothing to show yet. " : ""}
        {text} {item.title} arrives in Phase {item.phase}.
      </p>
      <Badge variant="secondary">Phase {item.phase}</Badge>
    </div>
  );
}

function NutritionCard({ data }: { data: DashboardData }) {
  const totals = sumEntries(data.entries);
  return (
    <>
      <DayTotals totals={totals} target={data.target} />
      <CardLink href="/nutrition">Open the food diary</CardLink>
    </>
  );
}

const quickActions: { label: string; href: string; medication?: boolean }[] = [
  { label: "Log food", href: "/nutrition" },
  { label: "Start workout", href: "/training" },
  { label: "Log cardio", href: "/cardio" },
  { label: "Add steps", href: "/steps" },
  { label: "Record body weight", href: "/body" },
  { label: "Upload progress photo", href: "/photos" },
  { label: "Record medication entry", href: "/diary", medication: true },
];

function QuickActions({ medicationHidden }: { medicationHidden: boolean }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {quickActions
        .filter((a) => !(a.medication && medicationHidden))
        .map((a) => {
          const item = findNavItem(a.href)!;
          const Icon: LucideIcon = item.icon;
          const later = item.phase > 2;
          return (
            <li key={a.label}>
              <Link
                href={a.href}
                className="flex h-full min-h-20 flex-col items-start gap-2 rounded-2xl border p-3 transition-colors hover:bg-accent/60"
              >
                <span className={cn("grid size-9 place-items-center rounded-xl", categoryStyles[item.category].soft)}>
                  <Icon className={cn("size-4", categoryStyles[item.category].text)} aria-hidden />
                </span>
                <span className="text-sm leading-tight font-medium">{a.label}</span>
                {later && <span className="text-xs text-muted-foreground">Phase {item.phase}</span>}
              </Link>
            </li>
          );
        })}
    </ul>
  );
}

function GoalCard({ goals, today }: { goals: GoalRow[]; today: string }) {
  const { preferences: p } = usePreferences();
  const fitness = goals.find((g) => g.goal_type === "fitness_goal");
  const others = goals.filter((g) => g.goal_type !== "fitness_goal");
  const left = fitness ? daysRemaining(today, fitness.target_date) : null;

  const targetText = (g: GoalRow) => {
    if (g.target_value == null) return null;
    if (g.goal_type === "body_weight")
      return <Sensitive label="Target weight">{formatWeight(g.target_value, p.weight_unit)}</Sensitive>;
    if (g.goal_type === "body_fat") return <Sensitive label="Target body fat">{round(g.target_value, 1)}%</Sensitive>;
    return `${g.target_value.toLocaleString("en-AU")}${g.unit ? ` ${g.unit}` : ""}`;
  };

  return (
    <div className="space-y-3">
      {fitness ? (
        <div data-testid="current-fitness-goal">
          <p className="text-lg font-semibold">
            {fitness.fitness_goal ? fitnessGoalLabels[fitness.fitness_goal] : fitness.title}
          </p>
          <p className="text-sm text-muted-foreground">
            Since {formatDate(fitness.start_date, p.date_format)}
            {left !== null && (left >= 0 ? ` · ${left} days to go` : ` · target date passed`)}
            {fitness.status === "paused" && " · Paused"}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No current fitness goal. Set one to tailor your targets.</p>
      )}
      {others.length > 0 && (
        <ul className="space-y-1.5 text-sm" aria-label="Other goals">
          {others.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{goalTypeInfo[g.goal_type].label}</span>
              <span className="text-muted-foreground tabular-nums">{targetText(g) ?? g.title}</span>
            </li>
          ))}
        </ul>
      )}
      <CardLink href="/goals">{goals.length ? "Manage goals" : "Set a goal"}</CardLink>
    </div>
  );
}

function goalTarget(goals: GoalRow[], type: GoalRow["goal_type"]): number | null {
  const g = goals.find((x) => x.goal_type === type && x.status === "active");
  return g?.target_value ?? null;
}

function ActivityCard({ data }: { data: DashboardData }) {
  const stepGoal = goalTarget(data.goals, "daily_steps");
  const steps = data.stepsToday;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <ProgressRing
        value={steps}
        max={stepGoal ?? 0}
        label="Steps today against goal"
        size={104}
        thickness={10}
        colorClassName="text-steps"
      >
        <span className="text-center">
          <span className="block text-lg font-semibold tabular-nums">
            {steps === null ? "–" : steps.toLocaleString("en-AU")}
          </span>
          <span className="block text-xs text-muted-foreground">steps</span>
        </span>
      </ProgressRing>
      <div className="min-w-0 flex-1 space-y-2 text-sm">
        <p data-testid="steps-summary">
          {steps === null
            ? "No steps recorded today."
            : stepGoal
              ? `${Math.round((steps / stepGoal) * 100)}% of your ${stepGoal.toLocaleString("en-AU")} step goal.`
              : `${steps.toLocaleString("en-AU")} steps today.`}
        </p>
        <p data-testid="cardio-summary">
          {data.cardioMinutesToday === null
            ? "No cardio recorded today."
            : `${data.cardioMinutesToday} minutes of cardio today.`}
        </p>
        {steps === null && data.cardioMinutesToday === null && (
          <p className="text-xs text-muted-foreground">Step and cardio logging arrive in Phase 4.</p>
        )}
      </div>
    </div>
  );
}

function TodayWorkoutCard({ workout }: { workout: DashboardData["todayWorkout"] }) {
  if (workout.status === "in_progress")
    return (
      <div className="space-y-1" data-testid="today-workout">
        <p className="text-lg font-semibold">{workout.name}</p>
        <p className="text-sm text-muted-foreground">In progress</p>
        <CardLink href="/training/workout">Resume workout</CardLink>
      </div>
    );
  if (workout.status === "completed")
    return (
      <div className="space-y-1" data-testid="today-workout">
        <p className="text-lg font-semibold">{workout.name ?? "Workout"}</p>
        <Badge variant="secondary">Done</Badge>
        <div>
          <CardLink href="/training">See your week</CardLink>
        </div>
      </div>
    );
  if (workout.plan === "workout")
    return (
      <div className="space-y-1" data-testid="today-workout">
        <p className="text-lg font-semibold">{workout.name}</p>
        <p className="text-sm text-muted-foreground">Not started yet</p>
        <CardLink href="/training">Start workout</CardLink>
      </div>
    );
  return (
    <div className="space-y-1" data-testid="today-workout">
      <p className="text-lg font-semibold">{workout.plan === "rest" ? "Rest day" : "No programme yet"}</p>
      <p className="text-sm text-muted-foreground">
        {workout.plan === "rest" ? "Nothing planned today." : "Choose a programme to plan your week."}
      </p>
      <CardLink href="/training">{workout.plan === "rest" ? "See your week" : "Set up training"}</CardLink>
    </div>
  );
}

function WeeklyTrainingCard({ data }: { data: DashboardData }) {
  const workoutGoal = goalTarget(data.goals, "weekly_workouts");
  const cardioGoal = goalTarget(data.goals, "weekly_cardio_minutes");
  const rows = [
    { label: "Workouts", value: data.workoutsThisWeek ?? 0, goal: workoutGoal, unit: "" },
    { label: "Cardio", value: data.cardioMinutesThisWeek ?? 0, goal: cardioGoal, unit: " min" },
  ];
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.label} className="space-y-1">
          <div className="flex justify-between text-sm">
            <span>{r.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {r.value}
              {r.goal ? ` of ${r.goal}` : ""}
              {r.unit} this week
            </span>
          </div>
          {r.goal ? (
            <Progress
              value={Math.min(100, (r.value / r.goal) * 100)}
              aria-label={`${r.label} this week against goal`}
            />
          ) : null}
        </div>
      ))}
      {!workoutGoal && !cardioGoal && (
        <p className="text-xs text-muted-foreground">
          Add weekly workout or cardio goals on Goals &amp; Calculators to see progress bars. Workout logging arrives in
          Phase 3.
        </p>
      )}
    </div>
  );
}

function WeightCard({ readings, today }: { readings: Reading[]; today: string }) {
  const { preferences: p } = usePreferences();
  const s = weightSummary(readings, today);
  if (!s.latest) {
    return (
      <p className="text-sm text-muted-foreground">
        No weigh-ins in the last 30 days. Body weight tracking arrives in Phase 4.
      </p>
    );
  }
  const change = s.change7;
  const TrendIcon = change === null || Math.abs(change) < 0.05 ? Minus : change < 0 ? TrendingDown : TrendingUp;
  return (
    <Sensitive label="Body weight">
      <div className="space-y-3" data-testid="weight-summary">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-2xl font-semibold tabular-nums">{formatWeight(s.latest.value, p.weight_unit)}</p>
            <p className="text-xs text-muted-foreground">Latest, {formatDate(s.latest.date, p.date_format)}</p>
          </div>
          <Sparkline readings={readings} />
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted-foreground">7-day average</dt>
            <dd className="font-medium tabular-nums">
              {s.average7 === null ? "No readings this week" : formatWeight(s.average7, p.weight_unit)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Change from last week</dt>
            <dd className="flex items-center gap-1 font-medium tabular-nums">
              <TrendIcon className="size-4" aria-hidden />
              {change === null
                ? "Not enough readings"
                : `${change > 0 ? "+" : change < 0 ? "−" : ""}${formatWeight(Math.abs(change), p.weight_unit)}`}
            </dd>
          </div>
        </dl>
      </div>
    </Sensitive>
  );
}

/** A small line of the last 30 days' weigh-ins. Decorative: the numbers are shown beside it. */
function Sparkline({ readings }: { readings: Reading[] }) {
  if (readings.length < 2) return null;
  const w = 120;
  const h = 36;
  const values = readings.map((r) => r.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = readings
    .map((r, i) => `${(i / (readings.length - 1)) * w},${h - 3 - ((r.value - min) / span) * (h - 6)}`)
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="text-body" aria-hidden>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}
