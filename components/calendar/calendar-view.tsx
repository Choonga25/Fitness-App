"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteCalendarEvent, saveCalendarEvent } from "@/app/(app)/calendar/actions";
import { appConfig } from "@/config/app.config";
import { usePreferences } from "@/components/providers/preferences-provider";
import { selectClass } from "@/components/recipes/recipes-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  calendarCategories,
  calendarCategoryLabels,
  calendarIcs,
  groupByDate,
  sensitiveCategories,
  visibleEvents,
  type CalendarCategory,
  type UnifiedEvent,
} from "@/lib/domain/calendar";
import { addDays, formatDate, isoWeekday, startOfWeek, todayIn, type IsoDate } from "@/lib/domain/dates";
import { monthGrid } from "@/lib/domain/medication";
import { reminderText } from "@/lib/domain/reminders";
import { downloadText } from "@/lib/download";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { loadCalendar } from "./load-calendar";

type View = "day" | "week" | "month";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FILTER_KEY = "calendar-filters";

/** Colour for each category, from the app's category accents. Every event also shows its category in words. */
export const categoryMark: Record<CalendarCategory, string> = {
  workout: "bg-training",
  rest_day: "border-2 border-training bg-transparent",
  meal: "bg-nutrition",
  cardio: "bg-cardio",
  measurement: "bg-body",
  photo_checkin: "border-2 border-body bg-transparent",
  medication: "bg-medication",
  custom: "bg-foreground/60",
};

function monthLabel(date: IsoDate, locale: string) {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function shiftMonth(date: IsoDate, months: number): IsoDate {
  const [y, m] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01` as IsoDate;
}

function rangeFor(view: View, anchor: IsoDate): IsoDate[] {
  if (view === "day") return [anchor];
  if (view === "week") return Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor, 1), i));
  return monthGrid(anchor);
}

/** The unified fitness calendar (§22). */
export function CalendarView() {
  const { preferences: p, loaded } = usePreferences();
  const hidePrivate = p.hidden_categories.includes("medication");
  const [today, setToday] = useState<IsoDate | null>(null);
  const [view, setView] = useState<View>("month");
  const [anchor, setAnchor] = useState<IsoDate | null>(null);
  const [selected, setSelected] = useState<IsoDate | null>(null);
  const [filters, setFilters] = useState<Set<CalendarCategory>>(new Set(calendarCategories));
  const [events, setEvents] = useState<UnifiedEvent[] | null>(null);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<UnifiedEvent | "new" | null>(null);
  const [exporting, setExporting] = useState(false);
  const started = useRef(false);

  // Today and saved filters are read in the browser only.
  useEffect(() => {
    if (!loaded || started.current) return;
    started.current = true;
    const t = todayIn(p.timezone);
    let saved: CalendarCategory[] | null = null;
    try {
      const raw = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "null");
      if (Array.isArray(raw)) saved = raw.filter((c): c is CalendarCategory => calendarCategories.includes(c));
    } catch {
      saved = null;
    }
    queueMicrotask(() => {
      setToday(t);
      setAnchor(t);
      setSelected(t);
      if (saved) setFilters(new Set(saved));
    });
  }, [loaded, p.timezone]);

  const days = anchor ? rangeFor(view, anchor) : null;
  const from = days?.[0];
  const to = days?.at(-1);

  useEffect(() => {
    if (!from || !to || !today) return;
    let cancelled = false;
    loadCalendar(getSupabaseBrowserClient(), from, to, today, p.timezone, !hidePrivate).then((r) => {
      if (cancelled) return;
      if (r.failed) toast.error("Some events couldn't be loaded. Check your connection and refresh.");
      setEvents(r.events);
    });
    return () => {
      cancelled = true;
    };
  }, [from, to, today, p.timezone, hidePrivate, version]);

  if (!today || !anchor || !days || !selected) return <Skeleton className="h-96 w-full rounded-2xl" />;

  const shown = visibleEvents(events ?? [], filters, hidePrivate);
  const byDate = groupByDate(shown);
  const categories = calendarCategories.filter((c) => !(hidePrivate && sensitiveCategories.includes(c)));

  const toggle = (c: CalendarCategory) => {
    const next = new Set(filters);
    if (next.has(c)) next.delete(c);
    else next.add(c);
    setFilters(next);
    localStorage.setItem(FILTER_KEY, JSON.stringify([...next]));
  };
  const move = (dir: -1 | 1) => {
    const next =
      view === "month" ? shiftMonth(anchor, dir) : view === "week" ? addDays(anchor, 7 * dir) : addDays(anchor, dir);
    setAnchor(next);
    setSelected(view === "week" ? startOfWeek(next, 1) : next);
  };
  const changeView = (v: View) => {
    setView(v);
    setAnchor(selected);
  };
  const title =
    view === "month"
      ? monthLabel(anchor, p.locale)
      : view === "week"
        ? `${formatDate(days[0], p.date_format)} to ${formatDate(days[6], p.date_format)}`
        : `${WEEKDAYS[isoWeekday(anchor) - 1]} ${formatDate(anchor, p.date_format)}`;
  const changed = () => setVersion((v) => v + 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg border p-0.5" role="group" aria-label="Calendar view">
          {(["day", "week", "month"] as const).map((v) => (
            <Button
              key={v}
              variant={view === v ? "secondary" : "ghost"}
              className="h-10 px-3"
              aria-pressed={view === v}
              onClick={() => changeView(v)}
            >
              {v === "day" ? "Day" : v === "week" ? "Week" : "Month"}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={() => move(-1)}
            aria-label={`Previous ${view}`}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="outline"
            className="h-11"
            onClick={() => {
              setAnchor(today);
              setSelected(today);
            }}
          >
            Today
          </Button>
          <Button variant="ghost" size="icon" className="size-11" onClick={() => move(1)} aria-label={`Next ${view}`}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show categories" data-testid="calendar-filters">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={filters.has(c)}
            onClick={() => toggle(c)}
            className={cn(
              "flex h-11 items-center gap-2 rounded-full border px-3 text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              filters.has(c) ? "bg-card" : "text-muted-foreground line-through opacity-70",
            )}
          >
            <span className={cn("size-2.5 rounded-full", categoryMark[c])} aria-hidden />
            {calendarCategoryLabels[c]}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="h-11" onClick={() => setEditing("new")}>
          <Plus aria-hidden /> Add an event
        </Button>
        <Button variant="outline" className="h-11" onClick={() => setExporting(true)}>
          <Download aria-hidden /> Export
        </Button>
      </div>

      <Card>
        <CardContent className="space-y-3">
          <p className="text-center font-medium" data-testid="calendar-title" aria-live="polite">
            {title}
          </p>
          {events === null ? (
            <Skeleton className="h-72 w-full rounded-xl" />
          ) : view === "month" ? (
            <>
              <div className="grid grid-cols-7 gap-1" data-testid="calendar-month">
                {WEEKDAYS.map((d) => (
                  <div key={d} className="pb-1 text-center text-xs text-muted-foreground">
                    {d}
                  </div>
                ))}
                {days.map((d) => {
                  const list = byDate.get(d) ?? [];
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSelected(d)}
                      onDoubleClick={() => {
                        setSelected(d);
                        changeView("day");
                        setAnchor(d);
                      }}
                      aria-pressed={d === selected}
                      aria-label={`${formatDate(d, p.date_format)}, ${list.length} ${list.length === 1 ? "event" : "events"}`}
                      data-testid="calendar-day"
                      data-date={d}
                      className={cn(
                        "flex h-14 flex-col items-center justify-start gap-1 rounded-lg pt-1 text-sm tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        d.slice(0, 7) !== anchor.slice(0, 7) && "text-muted-foreground/50",
                        d === today && "font-semibold underline underline-offset-4",
                        d === selected ? "bg-primary/10 ring-1 ring-primary" : "hover:bg-muted",
                      )}
                    >
                      <span>{Number(d.slice(8))}</span>
                      <span className="flex max-w-full flex-wrap justify-center gap-0.5 px-0.5" aria-hidden>
                        {list.slice(0, 4).map((e) => (
                          <span key={e.key} className={cn("size-2 rounded-full", categoryMark[e.category])} />
                        ))}
                        {list.length > 4 && <span className="text-[10px] leading-2">+</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
              <DayEvents
                date={selected}
                events={byDate.get(selected) ?? []}
                onEdit={setEditing}
                onChanged={changed}
                testId="calendar-selected"
              />
            </>
          ) : (
            <div className="space-y-3" data-testid={view === "week" ? "calendar-week" : "calendar-day-view"}>
              {days.map((d) => (
                <DayEvents
                  key={d}
                  date={d}
                  today={d === today}
                  events={byDate.get(d) ?? []}
                  onEdit={setEditing}
                  onChanged={changed}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {editing && (
        <EventDialog
          event={editing === "new" ? null : editing}
          date={selected}
          hidePrivate={hidePrivate}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed();
          }}
        />
      )}
      {exporting && (
        <ExportDialog
          today={today}
          from={view === "month" ? `${anchor.slice(0, 7)}-01` : days[0]}
          to={view === "month" ? addDays(shiftMonth(anchor, 1), -1) : days.at(-1)!}
          filters={filters}
          hidePrivate={hidePrivate}
          onClose={() => setExporting(false)}
        />
      )}
    </div>
  );
}

function DayEvents({
  date,
  today,
  events,
  onEdit,
  onChanged,
  testId,
}: {
  date: IsoDate;
  today?: boolean;
  events: UnifiedEvent[];
  onEdit: (e: UnifiedEvent) => void;
  onChanged: () => void;
  testId?: string;
}) {
  const { preferences: p } = usePreferences();
  const [pending, start] = useTransition();
  const remove = (e: UnifiedEvent) =>
    start(async () => {
      const result = await deleteCalendarEvent(e.customId!);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Event removed.");
      onChanged();
    });
  return (
    <section
      className="rounded-xl border p-3"
      data-testid={testId ?? "calendar-day-events"}
      aria-label={formatDate(date, p.date_format)}
    >
      <p className="text-sm font-medium">
        {WEEKDAYS[isoWeekday(date) - 1]} {formatDate(date, p.date_format)}
        {today && <span className="ml-2 text-xs text-muted-foreground">Today</span>}
      </p>
      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing on this day.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {events.map((e) => (
            <li key={e.key} className="flex items-start gap-2" data-testid="calendar-event" data-category={e.category}>
              <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", categoryMark[e.category])} aria-hidden />
              <div className="min-w-0 flex-1 text-sm">
                <p>
                  <span className="tabular-nums">
                    {e.time ? (e.endTime ? `${e.time}–${e.endTime}` : e.time) : "All day"}
                  </span>{" "}
                  <span className="font-medium">{e.title}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {[calendarCategoryLabels[e.category], e.detail].filter(Boolean).join(" · ")}
                </p>
                {e.notes && <p className="text-xs text-muted-foreground">{e.notes}</p>}
              </div>
              {e.customId ? (
                <div className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    onClick={() => onEdit(e)}
                    aria-label={`Edit ${e.title}`}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    disabled={pending}
                    onClick={() => remove(e)}
                    aria-label={`Remove ${e.title}`}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              ) : (
                e.href && (
                  <Button asChild variant="ghost" size="icon" className="size-11 shrink-0">
                    <Link href={e.href} aria-label={`Open ${e.title} in ${calendarCategoryLabels[e.category]}`}>
                      <ExternalLink aria-hidden />
                    </Link>
                  </Button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EventDialog({
  event,
  date,
  hidePrivate,
  onClose,
  onSaved,
}: {
  event: UnifiedEvent | null;
  date: IsoDate;
  hidePrivate: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { preferences: p } = usePreferences();
  const [title, setTitle] = useState(event?.title ?? "");
  const [category, setCategory] = useState<CalendarCategory>(event?.category ?? "custom");
  const [day, setDay] = useState<string>(event?.date ?? date);
  const [startTime, setStart] = useState(event?.time ?? "");
  const [endTime, setEnd] = useState(event?.endTime ?? "");
  const [notes, setNotes] = useState(event?.notes ?? "");
  const [isPrivate, setPrivate] = useState(event?.sensitive ?? false);
  const [pending, start] = useTransition();
  const forcedPrivate = sensitiveCategories.includes(category);
  const choices = calendarCategories.filter((c) => !(hidePrivate && sensitiveCategories.includes(c)));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const result = await saveCalendarEvent(event?.customId ?? null, {
        title: title.trim(),
        category,
        date: day,
        startTime: startTime || null,
        endTime: startTime && endTime ? endTime : null,
        notes: notes.trim() || null,
        isSensitive: isPrivate || forcedPrivate,
        timezone: p.timezone,
      });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Event saved.");
      onSaved();
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{event ? "Edit event" : "Add an event"}</DialogTitle>
          <DialogDescription>
            For anything not already recorded elsewhere in the app, such as a physio appointment.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="event-title">Name</Label>
            <Input
              id="event-title"
              className="h-11"
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="event-category">Category</Label>
            <select
              id="event-category"
              className={selectClass}
              value={category}
              onChange={(e) => setCategory(e.target.value as CalendarCategory)}
            >
              {choices.map((c) => (
                <option key={c} value={c}>
                  {calendarCategoryLabels[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="event-date">Date</Label>
            <Input id="event-date" type="date" className="h-11" value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="event-start">Starts (optional)</Label>
              <Input
                id="event-start"
                type="time"
                className="h-11"
                value={startTime}
                onChange={(e) => setStart(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="event-end">Ends (optional)</Label>
              <Input
                id="event-end"
                type="time"
                className="h-11"
                disabled={!startTime}
                min={startTime}
                value={endTime}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="event-notes">Notes</Label>
            <Input
              id="event-notes"
              className="h-11"
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
            <div>
              <Label htmlFor="event-private">Private</Label>
              <p className="text-xs text-muted-foreground">Hidden with the injection diary and left out of exports.</p>
            </div>
            <Switch
              id="event-private"
              checked={isPrivate || forcedPrivate}
              disabled={forcedPrivate}
              onCheckedChange={setPrivate}
            />
          </div>
          <Button type="submit" className="h-11 w-full" disabled={pending || !title.trim() || !day}>
            Save event
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExportDialog({
  today,
  from: initialFrom,
  to: initialTo,
  filters,
  hidePrivate,
  onClose,
}: {
  today: IsoDate;
  from: IsoDate;
  to: IsoDate;
  filters: Set<CalendarCategory>;
  hidePrivate: boolean;
  onClose: () => void;
}) {
  const { preferences: p } = usePreferences();
  const [from, setFrom] = useState<string>(initialFrom);
  const [to, setTo] = useState<string>(initialTo);
  const [includePrivate, setIncludePrivate] = useState(false);
  const [pending, start] = useTransition();
  const shown = [...filters].filter((c) => !sensitiveCategories.includes(c));

  const run = () =>
    start(async () => {
      if (!from || !to || to < from) return void toast.error("Choose a start date before the end date.");
      if (addDays(from as IsoDate, 366) < to) return void toast.error("Export up to a year at a time.");
      const supabase = getSupabaseBrowserClient();
      const withPrivate = includePrivate && !hidePrivate;
      const [{ events, failed }, { data: notify }] = await Promise.all([
        loadCalendar(supabase, from as IsoDate, to as IsoDate, today, p.timezone, withPrivate),
        supabase.from("notification_preferences").select("reminder_text").maybeSingle(),
      ]);
      if (failed) return void toast.error("Couldn't load every event. Nothing was exported. Try again.");
      const categories = new Set(filters);
      if (withPrivate) categories.add("medication");
      const { ics, count } = calendarIcs(events, {
        categories,
        includePrivate: withPrivate,
        privateTitle: reminderText(notify?.reminder_text as string | null, appConfig.name),
        timezone: p.timezone,
        appName: appConfig.name,
        stamp: new Date().toISOString(),
      });
      if (!count) return void toast.error("There are no events to export in those dates.");
      downloadText(ics, `${appConfig.shortName.toLowerCase()}-calendar.ics`, "text/calendar;charset=utf-8");
      toast.success(
        `Exported ${count} ${count === 1 ? "event" : "events"}. Open the file to add them to your calendar.`,
      );
      onClose();
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Export the calendar</DialogTitle>
          <DialogDescription>
            Saves a calendar file you can open in Apple, Google or Outlook calendar. It&apos;s a one-off copy, not a
            live link.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="export-from">From</Label>
              <Input
                id="export-from"
                type="date"
                className="h-11"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="export-to">To</Label>
              <Input id="export-to" type="date" className="h-11" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <p className="text-sm text-muted-foreground" data-testid="export-categories">
            Includes the categories you&apos;re showing:{" "}
            {shown.length ? shown.map((c) => calendarCategoryLabels[c]).join(", ") : "none"}.
          </p>
          {!hidePrivate && (
            <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <Label htmlFor="export-private">Include private diary events</Label>
                <p className="text-xs text-muted-foreground">
                  Off by default. They&apos;re titled with your reminder wording, never the medication name.
                </p>
              </div>
              <Switch id="export-private" checked={includePrivate} onCheckedChange={setIncludePrivate} />
            </div>
          )}
          <Button className="h-11 w-full" disabled={pending} onClick={run}>
            <Download aria-hidden /> Save calendar file
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
