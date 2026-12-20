"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  Play,
  Plus,
  Settings2,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  activateProgramme,
  createProgramme,
  duplicateProgramme,
  removeProgramme,
  resetWeekDay,
  setPatternDay,
  setWeekDays,
  updateProgramme,
} from "@/app/(app)/training/actions";
import { useExerciseData } from "@/components/exercises/use-exercise-data";
import { usePreferences } from "@/components/providers/preferences-provider";
import { NativeSelect } from "@/components/settings/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, formatDate, isoWeekday, todayIn, weekDates, type IsoDate } from "@/lib/domain/dates";
import { moveDay, splitLabels, splitTypes, weekPlan, type PlanDay, type SplitType } from "@/lib/domain/programmes";
import { beginWorkout, findUnfinishedWorkout } from "@/components/workout/use-workout";
import type { ExerciseRow } from "@/lib/domain/exercises";
import { startDraft, type WorkoutDraft } from "@/lib/domain/workout";
import { ExerciseProgress } from "./exercise-progress";
import { TemplateEditor } from "./template-editor";
import { useProgrammes, useScheduledWeek, type Programme, type Template } from "./use-training-data";
import { WeeklySummaryCard } from "./weekly-summary";
import { WorkoutHistory } from "./workout-history";

const weekdayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayName = (date: IsoDate) => weekdayNames[isoWeekday(date) - 1];

/** Programmes, workouts and the weekly planner (§12). */
export function TrainingView() {
  const { programmes, reload } = useProgrammes();
  const { data: library } = useExerciseData();
  const { preferences: p, loaded } = usePreferences();
  const router = useRouter();
  const [tab, setTab] = useState("week");
  const [unfinished, setUnfinished] = useState<WorkoutDraft | null>(null);
  const [starting, setStarting] = useState(false);
  // Bumped when a finished workout is removed, so the week and progress views reload.
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    findUnfinishedWorkout().then(setUnfinished, () => setUnfinished(null));
  }, []);

  if (!programmes || !library) return <Skeleton className="h-96 rounded-2xl" aria-label="Loading training" />;
  const active = programmes.find((x) => x.is_active) ?? null;

  const start = async (template: Template | null) => {
    if (unfinished) {
      toast.error("Finish or discard the workout in progress first.");
      return;
    }
    setStarting(true);
    const draft = startDraft({
      id: crypto.randomUUID(),
      date: todayIn(p.timezone),
      now: new Date(),
      newId: () => crypto.randomUUID(),
      exercises: new Map<string, ExerciseRow>(library.exercises.map((e) => [e.id, e])),
      template,
      programmeId: active?.id ?? null,
      // A planned workout follows its programme's rest timer unless the workout sets its own (or N/A).
      restTimer:
        template && active
          ? {
              enabled: template.rest_timer_enabled ?? active.rest_timer_enabled,
              working_seconds: active.default_rest_seconds,
              warmup_seconds: active.warmup_rest_seconds,
            }
          : undefined,
    });
    if (await beginWorkout(draft)) router.push("/training/workout");
    else {
      setStarting(false);
      toast.error("Your session has expired. Sign in again.");
    }
  };

  return (
    <div className="space-y-5">
      {unfinished ? (
        <Card className="border-training/40 bg-training/5 shadow-soft" data-testid="unfinished-workout">
          <CardContent className="flex flex-wrap items-center gap-3 pt-5">
            <div className="min-w-0 flex-1">
              <p className="font-medium">Workout in progress: {unfinished.name}</p>
              <p className="text-sm text-muted-foreground">
                Started{" "}
                {new Date(unfinished.started_at).toLocaleString(p.locale, {
                  timeZone: p.timezone,
                  weekday: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </p>
            </div>
            <Button asChild className="h-11 rounded-xl">
              <Link href="/training/workout">
                <Play aria-hidden /> Resume workout
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-xl"
          disabled={starting}
          onClick={() => start(null)}
        >
          <Plus aria-hidden /> Start an empty workout
        </Button>
      )}
      <Tabs value={tab} onValueChange={setTab} className="gap-5">
        <TabsList className="h-11 w-full sm:w-auto">
          <TabsTrigger value="week" className="px-3 sm:px-6">
            This week
          </TabsTrigger>
          <TabsTrigger value="programmes" className="px-3 sm:px-6">
            Programmes
          </TabsTrigger>
          <TabsTrigger value="history" className="px-3 sm:px-6">
            History
          </TabsTrigger>
          <TabsTrigger value="progress" className="px-3 sm:px-6">
            Progress
          </TabsTrigger>
        </TabsList>
        <TabsContent value="week">
          {active ? (
            <WeekPlanner
              programme={active}
              onStart={unfinished || starting ? null : start}
              historyVersion={historyVersion}
            />
          ) : (
            <Card className="shadow-soft">
              <CardContent className="space-y-3 pt-6">
                <p className="text-sm text-muted-foreground">
                  {programmes.length
                    ? "No programme is active. Choose one under Programmes to see your week."
                    : "You don't have a programme yet. Create one to plan your week."}
                </p>
                <Button type="button" className="h-11 rounded-xl" onClick={() => setTab("programmes")}>
                  Go to programmes
                </Button>
              </CardContent>
            </Card>
          )}
          {!active && loaded && (
            <div className="mt-4">
              <WeeklySummaryCard
                dates={weekDates(todayIn(p.timezone), p.week_starts_on)}
                plannedDates={[]}
                version={historyVersion}
              />
            </div>
          )}
        </TabsContent>
        <TabsContent value="programmes">
          <ProgrammesPanel programmes={programmes} exercises={library.exercises} reload={reload} />
        </TabsContent>
        <TabsContent value="history">
          <WorkoutHistory onChanged={() => setHistoryVersion((v) => v + 1)} />
        </TabsContent>
        <TabsContent value="progress">
          <ExerciseProgress version={historyVersion} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function WeekPlanner({
  programme,
  onStart,
  historyVersion,
}: {
  programme: Programme;
  historyVersion: number;
  /** null while a workout is already in progress or starting. */
  onStart: ((template: Template) => void) | null;
}) {
  const { preferences: p, loaded } = usePreferences();
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<PlanDay | null>(null);
  const today = loaded ? todayIn(p.timezone) : null;
  const dates = useMemo(
    () => (today ? weekDates(addDays(today, offset * 7), p.week_starts_on) : null),
    [today, offset, p.week_starts_on],
  );
  const scheduled = useScheduledWeek(dates, version + historyVersion);

  if (!dates || !scheduled) return <Skeleton className="h-80 rounded-2xl" aria-label="Loading this week" />;
  const plan = weekPlan(dates, programme.pattern, scheduled);
  const templates = new Map(programme.templates.map((t) => [t.id, t]));
  const label = offset === 0 ? "This week" : offset === 1 ? "Next week" : offset === -1 ? "Last week" : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 rounded-xl"
          aria-label="Previous week"
          onClick={() => setOffset((o) => o - 1)}
        >
          <ChevronLeft />
        </Button>
        <p className="min-w-0 flex-1 text-center font-medium" aria-live="polite" data-testid="week-label">
          {label ? `${label}, ` : ""}
          {formatDate(dates[0], p.date_format)} to {formatDate(dates[6], p.date_format)}
        </p>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 rounded-xl"
          aria-label="Next week"
          onClick={() => setOffset((o) => o + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Following <span className="font-medium text-foreground">{programme.name}</span>. Changes here affect this week
        only.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Days of the week">
        {plan.map((day) => {
          const t = day.templateId ? templates.get(day.templateId) : undefined;
          const what = t ? t.name : day.rest || day.templateId ? "Rest day" : "Nothing planned";
          return (
            <li key={day.date}>
              <Card className="h-full shadow-soft" data-testid="plan-day" data-day={dayName(day.date)}>
                <CardContent className="flex h-full items-start gap-3 pt-5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs text-muted-foreground">
                      {dayName(day.date)} {formatDate(day.date, p.date_format)}
                    </p>
                    <p className="font-medium" data-testid="plan-day-workout">
                      {what}
                    </p>
                    {t && (
                      <p className="text-xs text-muted-foreground">
                        {t.exercises.length} {t.exercises.length === 1 ? "exercise" : "exercises"}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {day.date === today && <Badge>Today</Badge>}
                      {day.source === "week" && (
                        <Badge variant="secondary">
                          {day.scheduled?.moved_from_date
                            ? `Moved from ${dayName(day.scheduled.moved_from_date)}`
                            : "Changed this week"}
                        </Badge>
                      )}
                      {day.scheduled?.status === "completed" && <Badge variant="secondary">Done</Badge>}
                    </div>
                    {t && day.date === today && day.scheduled?.status !== "completed" && onStart && (
                      <Button type="button" className="mt-2 h-11 rounded-xl" onClick={() => onStart(t)}>
                        <Play aria-hidden /> Start {t.name}
                      </Button>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 rounded-xl"
                    aria-label={`Change ${dayName(day.date)}`}
                    onClick={() => setEditing(day)}
                  >
                    <Pencil />
                  </Button>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
      <WeeklySummaryCard
        dates={dates}
        plannedDates={plan.filter((d) => d.templateId && !d.rest).map((d) => d.date)}
        version={historyVersion}
      />
      <DayDialog
        day={editing}
        plan={plan}
        programme={programme}
        dateFormat={p.date_format}
        onOpenChange={(o) => !o && setEditing(null)}
        onSaved={() => {
          setEditing(null);
          setVersion((v) => v + 1);
        }}
      />
    </div>
  );
}

function DayDialog({
  day,
  plan,
  programme,
  dateFormat,
  onOpenChange,
  onSaved,
}: {
  day: PlanDay | null;
  plan: PlanDay[];
  programme: Programme;
  dateFormat: Parameters<typeof formatDate>[1];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={!!day} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {day && (
          <DayForm
            key={day.date}
            day={day}
            plan={plan}
            programme={programme}
            dateFormat={dateFormat}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DayForm({
  day,
  plan,
  programme,
  dateFormat,
  onSaved,
}: {
  day: PlanDay;
  plan: PlanDay[];
  programme: Programme;
  dateFormat: Parameters<typeof formatDate>[1];
  onSaved: () => void;
}) {
  const [workout, setWorkout] = useState(day.rest || !day.templateId ? "" : day.templateId);
  const [moveTo, setMoveTo] = useState("");
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Something went wrong. Try again.");
      else {
        toast.success(done);
        onSaved();
      }
    });

  const save = () => {
    if (moveTo) {
      const target = plan.find((d) => d.date === moveTo)!;
      run(() => setWeekDays(programme.id, moveDay(day, target)), `Moved to ${dayName(moveTo as IsoDate)}.`);
    } else {
      run(
        () =>
          setWeekDays(programme.id, [
            {
              date: day.date,
              templateId: workout || null,
              rest: !workout,
              movedFrom: null,
            },
          ]),
        "Day changed for this week.",
      );
    }
  };

  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>
          {dayName(day.date)} {formatDate(day.date, dateFormat)}
        </DialogTitle>
        <DialogDescription>This changes this week only. Your programme stays the same.</DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="day-workout">Workout</Label>
        <NativeSelect
          id="day-workout"
          value={workout}
          onChange={setWorkout}
          disabled={!!moveTo}
          options={[
            { value: "", label: "Rest day" },
            ...programme.templates.map((t) => ({ value: t.id, label: t.name })),
          ]}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="day-move">Or move this day to</Label>
        <NativeSelect
          id="day-move"
          value={moveTo}
          onChange={setMoveTo}
          options={[
            { value: "", label: "Don't move" },
            ...plan
              .filter((d) => d.date !== day.date)
              .map((d) => ({ value: d.date, label: `${dayName(d.date)} ${formatDate(d.date, dateFormat)}` })),
          ]}
        />
        <p className="text-xs text-muted-foreground">Moving swaps the two days, so nothing is lost.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 rounded-xl" disabled={pending} onClick={save}>
          Save day
        </Button>
        {day.source === "week" && (
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl"
            disabled={pending}
            onClick={() => run(() => resetWeekDay(day.date), "Back to the programme's plan.")}
          >
            Back to programme
          </Button>
        )}
      </div>
    </div>
  );
}

function ProgrammesPanel({
  programmes,
  exercises,
  reload,
}: {
  programmes: Programme[];
  exercises: Parameters<typeof TemplateEditor>[0]["exercises"];
  reload: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [settings, setSettings] = useState(false);
  const [editor, setEditor] = useState<{ open: boolean; template: Template | null }>({ open: false, template: null });
  const [pending, startTransition] = useTransition();

  const selected =
    programmes.find((p) => p.id === selectedId) ?? programmes.find((p) => p.is_active) ?? programmes[0] ?? null;

  const run = (fn: () => Promise<{ ok: boolean; error?: string; id?: string }>, done: string, select = false) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Something went wrong. Try again.");
      else {
        toast.success(done);
        if (select && res.id) setSelectedId(res.id);
        reload();
      }
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {programmes.length > 0 && (
          <div className="space-y-1">
            <label htmlFor="programme-select" className="text-xs text-muted-foreground">
              Programme
            </label>
            <NativeSelect
              id="programme-select"
              value={selected?.id ?? ""}
              onChange={setSelectedId}
              options={programmes.map((p) => ({ value: p.id, label: p.is_active ? `${p.name} (active)` : p.name }))}
            />
          </div>
        )}
        <Button type="button" className="ml-auto h-11 rounded-xl" onClick={() => setCreating(true)}>
          <Plus aria-hidden /> New programme
        </Button>
      </div>

      {!selected ? (
        <Card className="shadow-soft">
          <CardContent className="pt-6 text-sm text-muted-foreground">
            Start from a split such as push, pull, legs. You can begin with suggested exercises or empty days, and
            change everything afterwards.
          </CardContent>
        </Card>
      ) : (
        <Card className="shadow-soft" data-testid="programme-card">
          <CardHeader className="flex flex-row flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <CardTitle role="heading" aria-level={2} className="text-lg">
                {selected.name}
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {splitLabels[selected.split_type]} · Rest timer{" "}
                {selected.rest_timer_enabled
                  ? `${selected.default_rest_seconds} s, warm-ups ${selected.warmup_rest_seconds} s`
                  : "N/A"}
              </p>
            </div>
            {selected.is_active ? (
              <Badge>Active</Badge>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-xl"
                disabled={pending}
                onClick={() => run(() => activateProgramme(selected.id), `${selected.name} is now active.`)}
              >
                <Star aria-hidden /> Make active
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            <section aria-labelledby="pattern-heading" className="space-y-2">
              <h3 id="pattern-heading" className="flex items-center gap-2 text-sm font-medium">
                <CalendarDays className="size-4" aria-hidden /> Weekly pattern
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {weekdayNames.map((name, i) => {
                  const d = selected.pattern.find((x) => x.weekday === i + 1);
                  const value = d && !d.is_rest_day && d.workout_template_id ? d.workout_template_id : "";
                  return (
                    <div key={name} className="flex items-center justify-between gap-3">
                      <label htmlFor={`pattern-${i + 1}`} className="text-sm">
                        {name}
                      </label>
                      <NativeSelect
                        id={`pattern-${i + 1}`}
                        value={value}
                        disabled={pending}
                        onChange={(v) =>
                          run(
                            () => setPatternDay(selected.id, { weekday: i + 1, templateId: v || null }),
                            `${name} updated.`,
                          )
                        }
                        options={[
                          { value: "", label: "Rest day" },
                          ...selected.templates.map((t) => ({ value: t.id, label: t.name })),
                        ]}
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="workouts-heading" className="space-y-2">
              <h3 id="workouts-heading" className="text-sm font-medium">
                Workouts
              </h3>
              <ul className="divide-y rounded-2xl border" aria-label="Workouts">
                {selected.templates.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center gap-3 px-3 py-3 text-left hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                      onClick={() => setEditor({ open: true, template: t })}
                      data-testid="workout-row"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{t.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {t.exercises.length} {t.exercises.length === 1 ? "exercise" : "exercises"}
                          {t.rest_timer_enabled === false && " · No rest timer"}
                        </span>
                      </span>
                      <Pencil className="size-4 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-xl"
                onClick={() => setEditor({ open: true, template: null })}
              >
                <Plus aria-hidden /> Add workout
              </Button>
            </section>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setSettings(true)}>
                <Settings2 aria-hidden /> Programme settings
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-xl"
                disabled={pending}
                onClick={() =>
                  run(
                    () => duplicateProgramme(selected.id, `${selected.name} (copy)`),
                    `Copied ${selected.name}.`,
                    true,
                  )
                }
              >
                <Copy aria-hidden /> Duplicate
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <NewProgrammeDialog
        open={creating}
        onOpenChange={setCreating}
        firstProgramme={programmes.length === 0}
        onCreated={(id) => {
          setCreating(false);
          setSelectedId(id);
          reload();
        }}
      />
      {selected && (
        <>
          <SettingsDialog
            key={selected.id}
            programme={selected}
            open={settings}
            onOpenChange={setSettings}
            onSaved={() => {
              setSettings(false);
              reload();
            }}
            onRemoved={() => {
              setSettings(false);
              setSelectedId(null);
              reload();
            }}
          />
          <TemplateEditor
            programme={selected}
            template={editor.template}
            exercises={exercises}
            open={editor.open}
            onOpenChange={(o) => setEditor((e) => ({ ...e, open: o }))}
            onSaved={() => {
              setEditor({ open: false, template: null });
              reload();
            }}
          />
        </>
      )}
    </div>
  );
}

function NewProgrammeDialog({
  open,
  onOpenChange,
  firstProgramme,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  firstProgramme: boolean;
  onCreated: (id: string) => void;
}) {
  const [split, setSplit] = useState<SplitType>("push_pull_legs");
  const [name, setName] = useState("");
  const [suggested, setSuggested] = useState<"yes" | "no">("yes");
  const [activate, setActivate] = useState(true);
  const [pending, startTransition] = useTransition();

  const create = () =>
    startTransition(async () => {
      const res = await createProgramme({
        name: name.trim() || splitLabels[split],
        split_type: split,
        suggested: suggested === "yes" && split !== "custom",
        activate: firstProgramme || activate,
      });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Programme created.");
        setName("");
        onCreated(res.id);
      }
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New programme</DialogTitle>
          <DialogDescription>
            Pick a split. You can change the days, workouts and exercises afterwards.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-split">Split</Label>
            <NativeSelect
              id="new-split"
              value={split}
              onChange={(v) => setSplit(v as SplitType)}
              options={splitTypes.map((s) => ({ value: s, label: splitLabels[s] }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-name">Name</Label>
            <Input
              id="new-name"
              value={name}
              placeholder={splitLabels[split]}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              className="h-11 rounded-xl"
            />
          </div>
          {split !== "custom" && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Would you like suggested exercises?</legend>
              {(
                [
                  [
                    "yes",
                    "Yes, suggest exercises",
                    "A starting set of exercises for each day. Change or swap any of them.",
                  ],
                  ["no", "No, start with empty days", "Add your own exercises to each workout."],
                ] as const
              ).map(([value, label, help]) => (
                <label
                  key={value}
                  className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 has-[:checked]:border-primary"
                >
                  <input
                    type="radio"
                    name="suggested"
                    value={value}
                    checked={suggested === value}
                    onChange={() => setSuggested(value)}
                    className="mt-1 size-4"
                  />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-xs text-muted-foreground">{help}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {!firstProgramme && (
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="new-activate">Make this my active programme</Label>
              <Switch id="new-activate" checked={activate} onCheckedChange={setActivate} />
            </div>
          )}
          <Button type="button" className="h-11 w-full rounded-xl" disabled={pending} onClick={create}>
            Create programme
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SettingsDialog({
  programme,
  open,
  onOpenChange,
  onSaved,
  onRemoved,
}: {
  programme: Programme;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  onRemoved: () => void;
}) {
  const [name, setName] = useState(programme.name);
  const [timer, setTimer] = useState(programme.rest_timer_enabled);
  const [rest, setRest] = useState(String(programme.default_rest_seconds));
  const [warmup, setWarmup] = useState(String(programme.warmup_rest_seconds));
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const res = await updateProgramme(programme.id, {
        name,
        rest_timer_enabled: timer,
        default_rest_seconds: Math.round(Number(rest) || 0),
        warmup_rest_seconds: Math.round(Number(warmup) || 0),
      });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Programme saved.");
        onSaved();
      }
    });

  const remove = () =>
    startTransition(async () => {
      const res = await removeProgramme(programme.id);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${programme.name} removed.`);
        onRemoved();
      }
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setConfirming(false);
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Programme settings</DialogTitle>
          <DialogDescription>
            Rest times apply to every workout unless a workout or exercise sets its own.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="programme-name">Name</Label>
            <Input
              id="programme-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="programme-timer">Rest timer</Label>
              <p className="text-xs text-muted-foreground">Turn off for N/A, when rest isn&apos;t the focus.</p>
            </div>
            <Switch id="programme-timer" checked={timer} onCheckedChange={setTimer} />
          </div>
          {timer && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="programme-rest">Working sets (seconds)</Label>
                <Input
                  id="programme-rest"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={3600}
                  value={rest}
                  onChange={(e) => setRest(e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="programme-warmup">Warm-up sets (seconds)</Label>
                <Input
                  id="programme-warmup"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={3600}
                  value={warmup}
                  onChange={(e) => setWarmup(e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>
            </div>
          )}
          <Button type="button" className="h-11 w-full rounded-xl" disabled={pending} onClick={save}>
            Save settings
          </Button>
          <div className="border-t pt-4">
            {confirming ? (
              <div className="space-y-2">
                <p className="text-sm">
                  Remove {programme.name}? Workouts you&apos;ve already logged stay in your history.
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-11 rounded-xl"
                    disabled={pending}
                    onClick={remove}
                  >
                    Remove programme
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-xl"
                    onClick={() => setConfirming(false)}
                  >
                    Keep it
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={() => setConfirming(true)}>
                <Trash2 aria-hidden /> Remove programme
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
