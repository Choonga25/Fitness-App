"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { addDays, formatDate, startOfWeek, type IsoDate } from "@/lib/domain/dates";
import {
  calendarItems,
  formatMg,
  formatMl,
  localParts,
  monthGrid,
  siteHistory,
  statusLabels,
  weeklyTotals,
  type CalendarItem,
  type CalendarKind,
} from "@/lib/domain/medication";
import { cn } from "@/lib/utils";
import type { useDiaryData } from "./use-diary";

type Data = NonNullable<ReturnType<typeof useDiaryData>["data"]>;

/** Weeks of totals listed. */
const TOTAL_WEEKS = 12;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const kindLabel: Record<CalendarKind, string> = { ...statusLabels, due: "Due, not recorded" };

/** Small marks for a day cell. Each kind is also named in the legend and the day list. */
const markClass: Record<CalendarKind, string> = {
  completed: "bg-primary",
  due: "border-2 border-primary bg-transparent",
  scheduled: "border-2 border-primary bg-transparent",
  missed: "bg-muted-foreground/60",
  skipped: "bg-muted-foreground/30",
  rescheduled: "border-2 border-dashed border-muted-foreground",
};

/** Calendar, weekly totals and injection site history (§21 "Calendar and history"). */
export function HistoryPanel({ data }: { data: Data }) {
  return (
    <div className="space-y-4">
      <DiaryCalendar data={data} />
      <WeeklyTotals data={data} />
      <SiteHistory data={data} />
    </div>
  );
}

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

function DiaryCalendar({ data }: { data: Data }) {
  const { preferences: p } = usePreferences();
  const [view, setView] = useState<"week" | "month">("month");
  const [anchor, setAnchor] = useState<IsoDate>(data.today);
  const [selected, setSelected] = useState<IsoDate>(data.today);

  const days =
    view === "month" ? monthGrid(anchor) : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor, 1), i));
  const items = calendarItems(data.schedules, data.entries, days[0], days.at(-1)!, p.timezone);
  const month = anchor.slice(0, 7);
  const title =
    view === "month"
      ? monthLabel(anchor, p.locale)
      : `${formatDate(days[0], p.date_format)} to ${formatDate(days[6], p.date_format)}`;
  const move = (dir: -1 | 1) => {
    const next = view === "month" ? shiftMonth(anchor, dir) : addDays(anchor, 7 * dir);
    setAnchor(next);
    setSelected(view === "month" ? next : startOfWeek(next, 1));
  };
  const goToday = () => {
    setAnchor(data.today);
    setSelected(data.today);
  };
  const dayItems = items.get(selected) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Calendar
        </CardTitle>
        <CardDescription>Records and due entries by day.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-lg border p-0.5" role="group" aria-label="Calendar view">
            {(["week", "month"] as const).map((v) => (
              <Button
                key={v}
                variant={view === v ? "secondary" : "ghost"}
                className="h-10 px-3"
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {v === "week" ? "Week" : "Month"}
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
            <Button variant="outline" className="h-11" onClick={goToday}>
              Today
            </Button>
            <Button variant="ghost" size="icon" className="size-11" onClick={() => move(1)} aria-label={`Next ${view}`}>
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </div>
        <p className="text-center font-medium" data-testid="calendar-title" aria-live="polite">
          {title}
        </p>

        {view === "month" ? (
          <div className="grid grid-cols-7 gap-1" data-testid="month-grid">
            {WEEKDAYS.map((d) => (
              <div key={d} className="pb-1 text-center text-xs text-muted-foreground">
                {d}
              </div>
            ))}
            {days.map((d) => (
              <DayCell
                key={d}
                date={d}
                items={items.get(d) ?? []}
                outside={d.slice(0, 7) !== month}
                today={d === data.today}
                selected={d === selected}
                onSelect={() => setSelected(d)}
              />
            ))}
          </div>
        ) : (
          <ul className="divide-y rounded-xl border" data-testid="week-list">
            {days.map((d, i) => {
              const list = items.get(d) ?? [];
              return (
                <li key={d} className={cn("px-3 py-2", d === data.today && "bg-muted/50")}>
                  <p className="text-sm font-medium">
                    {WEEKDAYS[i]} {formatDate(d, p.date_format)}
                    {d === data.today && <span className="ml-2 text-xs text-muted-foreground">Today</span>}
                  </p>
                  {list.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nothing</p>
                  ) : (
                    <ItemList items={list} />
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Key">
          {(["completed", "due", "missed", "skipped", "rescheduled"] as const).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span className={cn("inline-block size-2.5 rounded-full", markClass[k])} aria-hidden />
              {kindLabel[k]}
            </li>
          ))}
        </ul>

        {view === "month" && (
          <section className="rounded-xl border p-3" data-testid="selected-day" aria-label="Selected day">
            <p className="text-sm font-medium">{formatDate(selected, p.date_format)}</p>
            {dayItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing on this day.</p>
            ) : (
              <ItemList items={dayItems} />
            )}
          </section>
        )}
      </CardContent>
    </Card>
  );
}

function DayCell({
  date,
  items,
  outside,
  today,
  selected,
  onSelect,
}: {
  date: IsoDate;
  items: CalendarItem[];
  outside: boolean;
  today: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const { preferences: p } = usePreferences();
  const summary = items.length ? `, ${items.map((i) => kindLabel[i.kind]).join(", ")}` : "";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${formatDate(date, p.date_format)}${summary}`}
      data-testid="day-cell"
      data-date={date}
      className={cn(
        "flex h-12 flex-col items-center justify-start gap-1 rounded-lg pt-1 text-sm tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        outside && "text-muted-foreground/50",
        today && "font-semibold underline underline-offset-4",
        selected ? "bg-primary/10 ring-1 ring-primary" : "hover:bg-muted",
      )}
    >
      <span>{Number(date.slice(8))}</span>
      <span className="flex gap-0.5" aria-hidden>
        {items.slice(0, 3).map((i) => (
          <span key={i.key} className={cn("size-2 rounded-full", markClass[i.kind])} />
        ))}
      </span>
    </button>
  );
}

function ItemList({ items }: { items: CalendarItem[] }) {
  const { preferences: p } = usePreferences();
  return (
    <ul className="mt-1 space-y-1">
      {items.map((i) => {
        const amounts =
          i.kind === "completed" && i.entry
            ? [formatMg(i.entry.doseMg), formatMl(i.entry.volumeMl), i.entry.injectionSite].filter(Boolean).join(" · ")
            : "";
        return (
          <li key={i.key} className="flex items-start gap-2 text-sm" data-testid="calendar-item">
            <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", markClass[i.kind])} aria-hidden />
            <span className="min-w-0">
              <span className="tabular-nums">{localParts(i.at, p.timezone).time}</span> {i.medicationName}
              <span className="text-muted-foreground"> · {kindLabel[i.kind]}</span>
              {amounts && <span className="block text-muted-foreground tabular-nums">{amounts}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function WeeklyTotals({ data }: { data: Data }) {
  const { preferences: p } = usePreferences();
  const from = addDays(startOfWeek(data.today, 1), -7 * (TOTAL_WEEKS - 1));
  const weeks = weeklyTotals(data.entries, from, data.today, p.timezone);
  const missing = weeks.reduce((n, w) => n + w.missingMg + w.missingMl, 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Weekly totals
        </CardTitle>
        <CardDescription>
          Recorded mg and mL from completed records only, Monday to Sunday. Planned amounts and missed or skipped
          entries don&apos;t count.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0 sm:px-6">
        <table className="w-full text-sm tabular-nums" data-testid="weekly-totals">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Week of</th>
              <th className="px-3 py-2 text-right font-medium">Records</th>
              <th className="px-3 py-2 text-right font-medium">mg</th>
              <th className="px-3 py-2 text-right font-medium">mL</th>
            </tr>
          </thead>
          <tbody className="divide-y border-y">
            {weeks.map((w) => (
              <tr key={w.weekStart} data-testid="week-total" data-week={w.weekStart}>
                <td className="px-3 py-2">
                  {formatDate(w.weekStart, p.date_format)}
                  {w.weekStart === startOfWeek(data.today, 1) && (
                    <span className="ml-1 text-xs text-muted-foreground">(this week)</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right">{w.completed}</td>
                <td className="px-3 py-2 text-right">
                  {w.completed ? formatMg(w.mg).replace(" mg", "") : "–"}
                  {w.missingMg > 0 && <span className="text-amber-700 dark:text-amber-400">*</span>}
                </td>
                <td className="px-3 py-2 text-right">
                  {w.completed ? formatMl(w.ml).replace(" mL", "") : "–"}
                  {w.missingMl > 0 && <span className="text-amber-700 dark:text-amber-400">*</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {missing > 0 && (
          <p className="px-3 pt-2 text-xs text-muted-foreground sm:px-0">
            * Some completed records in this week have no mg or mL typed in, so they aren&apos;t in that total.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function SiteHistory({ data }: { data: Data }) {
  const { preferences: p } = usePreferences();
  const sites = siteHistory(data.entries, p.timezone);
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Injection sites
        </CardTitle>
        <CardDescription>From completed records, most recently used first.</CardDescription>
      </CardHeader>
      <CardContent className="px-0 sm:px-6">
        {sites.length === 0 ? (
          <p className="px-6 text-sm text-muted-foreground sm:px-0">No sites recorded yet.</p>
        ) : (
          <ul className="divide-y border-y sm:rounded-xl sm:border" data-testid="site-history">
            {sites.map((s) => (
              <li key={s.site} className="flex items-center justify-between gap-2 px-3 py-2 text-sm" data-testid="site">
                <span className="font-medium">{s.site}</span>
                <span className="text-muted-foreground tabular-nums">
                  {s.count} {s.count === 1 ? "time" : "times"} · last {formatDate(s.lastDate, p.date_format)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
