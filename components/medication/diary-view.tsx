"use client";

import { useState, useTransition } from "react";
import {
  Bell,
  BellOff,
  CalendarClock,
  CalendarPlus,
  Check,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteEntry,
  deleteSchedule,
  saveEntry,
  saveSchedule,
  setScheduleActive,
  type EntryInput,
} from "@/app/(app)/diary/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { selectClass } from "@/components/recipes/recipes-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, formatDate } from "@/lib/domain/dates";
import {
  dueEntries,
  formatConc,
  formatMg,
  formatMl,
  injectionSites,
  localInstant,
  localParts,
  medicationStatuses,
  reviewReasons,
  scheduleRrule,
  scheduleSummary,
  statusLabels,
  type DueEntry,
  type MedicationEntry,
  type MedicationSchedule,
  type MedicationStatus,
} from "@/lib/domain/medication";
import { HistoryPanel } from "./diary-history";
import { appConfig } from "@/config/app.config";
import { downloadText } from "@/lib/download";
import { buildIcs } from "@/lib/domain/ics";
import { reminderLeadLabel, reminderLeadOptions, reminderText } from "@/lib/domain/reminders";
import { useDiaryData } from "./use-diary";

type Data = NonNullable<ReturnType<typeof useDiaryData>["data"]>;

const textareaClass =
  "min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm";

const numOrNull = (s: string) => {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const str = (n: number | null) => (n === null ? "" : String(n));

/** Days of past schedule dates still shown as "not recorded". */
const LOOKBACK_DAYS = 14;
/** Days ahead shown as upcoming. */
const LOOKAHEAD_DAYS = 28;

/** The private injection diary (§21). Record keeping only: no dose advice. */
export function DiaryView() {
  const { preferences: p } = usePreferences();
  const { data, reload } = useDiaryData(p.timezone);
  const [tab, setTab] = useState("due");
  if (!data) return <Skeleton className="h-96 w-full rounded-2xl" />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" data-testid="diary-note">
        A private record of the schedule your clinician gave you. GetJacked doesn&apos;t suggest doses or changes, and
        doesn&apos;t say what to do about a missed entry. Ask your clinician.
      </p>
      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="h-11 w-full sm:w-auto">
          <TabsTrigger value="due" className="px-3">
            Due
          </TabsTrigger>
          <TabsTrigger value="records" className="px-3">
            Records
          </TabsTrigger>
          <TabsTrigger value="history" className="px-3">
            History
          </TabsTrigger>
          <TabsTrigger value="schedules" className="px-3">
            Schedules
          </TabsTrigger>
        </TabsList>
        <TabsContent value="due">
          <DuePanel data={data} onChanged={reload} onAddSchedule={() => setTab("schedules")} />
        </TabsContent>
        <TabsContent value="records">
          <RecordsPanel data={data} onChanged={reload} />
        </TabsContent>
        <TabsContent value="history">
          <HistoryPanel data={data} />
        </TabsContent>
        <TabsContent value="schedules">
          <SchedulesPanel data={data} onChanged={reload} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** What the entry dialog opens with. */
interface EntryDraft {
  id: string | null;
  scheduleId: string | null;
  medicationName: string;
  status: MedicationStatus;
  scheduledAt: string | null;
  actualAt: string | null;
  rescheduledTo: string | null;
  doseMg: number | null;
  volumeMl: number | null;
  concentrationMgPerMl: number | null;
  injectionSite: string | null;
  notes: string | null;
}

const fromDue = (d: DueEntry, status: MedicationStatus): EntryDraft => ({
  id: d.entryId,
  scheduleId: d.scheduleId,
  medicationName: d.medicationName,
  status,
  scheduledAt: d.scheduledAt,
  actualAt: status === "completed" ? d.scheduledAt : null,
  rescheduledTo: null,
  doseMg: d.plannedDoseMg,
  volumeMl: d.plannedVolumeMl,
  concentrationMgPerMl: d.concentrationMgPerMl,
  injectionSite: null,
  notes: null,
});

function useWhen() {
  const { preferences: p } = usePreferences();
  return (iso: string | null) => {
    if (!iso) return "";
    const { date, time } = localParts(iso, p.timezone);
    return `${formatDate(date, p.date_format)} ${time}`;
  };
}

function DuePanel({
  data,
  onChanged,
  onAddSchedule,
}: {
  data: Data;
  onChanged: () => void;
  onAddSchedule: () => void;
}) {
  const { preferences: p } = usePreferences();
  const when = useWhen();
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const due = dueEntries(
    data.schedules,
    data.entries,
    addDays(data.today, -LOOKBACK_DAYS),
    addDays(data.today, LOOKAHEAD_DAYS),
    p.timezone,
  );
  const now = new Date().toISOString();
  const past = due.filter((d) => d.scheduledAt < now);
  const upcoming = due.filter((d) => d.scheduledAt >= now);

  const blank: EntryDraft = {
    id: null,
    scheduleId: null,
    medicationName: data.schedules[0]?.medicationName ?? "",
    status: "completed",
    scheduledAt: null,
    actualAt: new Date().toISOString(),
    rescheduledTo: null,
    doseMg: null,
    volumeMl: null,
    concentrationMgPerMl: null,
    injectionSite: null,
    notes: null,
  };

  const row = (d: DueEntry, overdue: boolean) => (
    <li key={d.key} className="space-y-2 px-3 py-3" data-testid="due-entry">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{d.medicationName}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{when(d.scheduledAt)}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {[formatMg(d.plannedDoseMg), formatMl(d.plannedVolumeMl)].filter(Boolean).join(" · ") || "No amount set"}
        {overdue && " · Not recorded"}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="h-11"
          onClick={() => setDraft(fromDue(d, "completed"))}
          aria-label={`Record ${d.medicationName} ${when(d.scheduledAt)}`}
        >
          <Check aria-hidden /> Record
        </Button>
        <Button variant="outline" className="h-11" onClick={() => setDraft(fromDue(d, "rescheduled"))}>
          <CalendarClock aria-hidden /> Reschedule
        </Button>
        <Button variant="ghost" className="h-11" onClick={() => setDraft(fromDue(d, "missed"))}>
          Missed
        </Button>
        <Button variant="ghost" className="h-11" onClick={() => setDraft(fromDue(d, "skipped"))}>
          Skipped
        </Button>
      </div>
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button className="h-11" onClick={() => setDraft(blank)}>
          <Plus aria-hidden /> Add a record
        </Button>
      </div>
      {data.schedules.length === 0 && (
        <Card>
          <CardContent className="space-y-3 py-5 text-sm">
            <p>Add the schedule your clinician gave you and upcoming entries will show here.</p>
            <Button variant="outline" className="h-11" onClick={onAddSchedule}>
              Add a schedule
            </Button>
          </CardContent>
        </Card>
      )}
      {past.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Not recorded yet
            </CardTitle>
            <CardDescription>Scheduled in the last {LOOKBACK_DAYS} days with no record.</CardDescription>
          </CardHeader>
          <CardContent className="px-0 sm:px-6">
            <ul className="divide-y border-y sm:rounded-xl sm:border" data-testid="overdue-list">
              {past.map((d) => row(d, true))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Upcoming
          </CardTitle>
          <CardDescription>The next {LOOKAHEAD_DAYS} days.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 sm:px-6">
          {upcoming.length === 0 ? (
            <p className="px-6 text-sm text-muted-foreground sm:px-0">Nothing scheduled.</p>
          ) : (
            <ul className="divide-y border-y sm:rounded-xl sm:border" data-testid="upcoming-list">
              {upcoming.map((d) => row(d, false))}
            </ul>
          )}
        </CardContent>
      </Card>
      {draft && (
        <EntryDialog
          data={data}
          draft={draft}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

type RecordFilter = "all" | Exclude<MedicationStatus, "scheduled">;

function RecordsPanel({ data, onChanged }: { data: Data; onChanged: () => void }) {
  const when = useWhen();
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [pending, start] = useTransition();
  const [show, setShow] = useState<RecordFilter>("all");
  const records = data.entries.filter((e) => e.status !== "scheduled" && (show === "all" || e.status === show));
  const remove = (e: MedicationEntry) =>
    start(async () => {
      const result = await deleteEntry(e.id);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Record removed.");
      onChanged();
    });
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Records
        </CardTitle>
        <CardDescription>Newest first.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-0 sm:px-6">
        <div className="px-6 sm:px-0">
          <Label htmlFor="record-filter">Show</Label>
          <select
            id="record-filter"
            className={selectClass}
            value={show}
            onChange={(e) => setShow(e.target.value as RecordFilter)}
          >
            <option value="all">All records</option>
            <option value="completed">Completed</option>
            <option value="missed">Missed</option>
            <option value="skipped">Skipped</option>
            <option value="rescheduled">Rescheduled</option>
          </select>
        </div>
        {records.length === 0 ? (
          <p className="px-6 text-sm text-muted-foreground sm:px-0">
            {show === "all" ? "No records yet." : "No records with this status."}
          </p>
        ) : (
          <ul className="divide-y border-y sm:rounded-xl sm:border" data-testid="records-list">
            {records.map((e) => (
              <li key={e.id} className="space-y-1 px-3 py-3" data-testid="record">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{e.medicationName}</span>
                  <Badge variant={e.status === "completed" ? "default" : "secondary"}>{statusLabels[e.status]}</Badge>
                </div>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {e.status === "completed"
                    ? `Taken ${when(e.actualAt)}`
                    : e.status === "rescheduled"
                      ? `Moved from ${when(e.scheduledAt)} to ${when(e.rescheduledTo)}`
                      : `Scheduled ${when(e.scheduledAt)}`}
                </p>
                {e.status === "completed" && (
                  <p className="text-sm tabular-nums">
                    {[formatMg(e.doseMg), formatMl(e.volumeMl), formatConc(e.concentrationMgPerMl), e.injectionSite]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {e.needsReview && (
                  <p
                    className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400"
                    data-testid="review-flag"
                  >
                    <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>Check this record: {e.reviewReason}</span>
                  </p>
                )}
                {e.notes && <p className="text-xs text-muted-foreground">{e.notes}</p>}
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    className="h-11"
                    onClick={() => setDraft({ ...e })}
                    aria-label={`Edit ${e.medicationName} record`}
                  >
                    <Pencil aria-hidden /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    disabled={pending}
                    onClick={() => remove(e)}
                    aria-label={`Remove ${e.medicationName} record`}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {draft && (
        <EntryDialog
          data={data}
          draft={draft}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null);
            onChanged();
          }}
        />
      )}
    </Card>
  );
}

function EntryDialog({
  data,
  draft,
  onClose,
  onSaved,
}: {
  data: Data;
  draft: EntryDraft;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { preferences: p } = usePreferences();
  const tz = p.timezone;
  const split = (iso: string | null) => (iso ? localParts(iso, tz) : { date: "", time: "" });
  const [scheduleId, setScheduleId] = useState(draft.scheduleId ?? "");
  const [medicationName, setName] = useState(draft.medicationName);
  const [status, setStatus] = useState<MedicationStatus>(draft.status);
  const [sched, setSched] = useState(split(draft.scheduledAt));
  const [actual, setActual] = useState(split(draft.actualAt));
  const [moved, setMoved] = useState(split(draft.rescheduledTo));
  const [dose, setDose] = useState(str(draft.doseMg));
  const [volume, setVolume] = useState(str(draft.volumeMl));
  const [conc, setConc] = useState(str(draft.concentrationMgPerMl));
  const presetSite = (injectionSites as readonly string[]).includes(draft.injectionSite ?? "");
  const [site, setSite] = useState(draft.injectionSite ? (presetSite ? draft.injectionSite : "other") : "");
  const [otherSite, setOtherSite] = useState(presetSite ? "" : (draft.injectionSite ?? ""));
  const [notes, setNotes] = useState(draft.notes ?? "");
  const [pending, start] = useTransition();
  const schedule = data.schedules.find((s) => s.id === scheduleId) ?? null;

  const toIso = (v: { date: string; time: string }) =>
    v.date ? localInstant(v.date, v.time || "00:00", tz).toISOString() : null;
  const input: EntryInput = {
    scheduleId: scheduleId || null,
    medicationName: medicationName.trim(),
    status,
    scheduledAt: toIso(sched),
    actualAt: status === "completed" ? toIso(actual) : null,
    rescheduledTo: status === "rescheduled" ? toIso(moved) : null,
    doseMg: numOrNull(dose),
    volumeMl: numOrNull(volume),
    concentrationMgPerMl: numOrNull(conc),
    injectionSite: site === "other" ? otherSite.trim() || null : site || null,
    notes: notes.trim() || null,
  };
  const badNumber = [input.doseMg, input.volumeMl, input.concentrationMgPerMl].some((n) => Number.isNaN(n));
  const preview = badNumber
    ? []
    : reviewReasons(
        {
          status,
          doseMg: input.doseMg ?? null,
          volumeMl: input.volumeMl ?? null,
          concentrationMgPerMl: input.concentrationMgPerMl ?? null,
          scheduledAt: input.scheduledAt ?? null,
          actualAt: input.actualAt ?? null,
        },
        schedule,
      );

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (badNumber) return void toast.error("Enter amounts as numbers.");
    start(async () => {
      const result = await saveEntry(draft.id, input);
      if (!result.ok) return void toast.error(result.error);
      toast.success(
        status === "rescheduled"
          ? "Rescheduled. The new date is in Upcoming."
          : `Saved as ${statusLabels[status].toLowerCase()}.`,
      );
      onSaved();
    });
  };

  const amounts = status === "completed" || status === "scheduled";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{draft.id ? "Edit record" : "Diary record"}</DialogTitle>
          <DialogDescription>
            Record what happened. Amounts are what you took, as written on the label.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {data.schedules.length > 0 && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="entry-schedule">Schedule</Label>
                <select
                  id="entry-schedule"
                  className={selectClass}
                  value={scheduleId}
                  onChange={(e) => {
                    setScheduleId(e.target.value);
                    const s = data.schedules.find((x) => x.id === e.target.value);
                    if (s) setName(s.medicationName);
                  }}
                >
                  <option value="">Not on a schedule</option>
                  {data.schedules.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.medicationName} ({scheduleSummary(s)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="entry-name">Medication name</Label>
              <Input
                id="entry-name"
                className="h-11"
                maxLength={120}
                value={medicationName}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-status">Status</Label>
              <select
                id="entry-status"
                className={selectClass}
                value={status}
                onChange={(e) => setStatus(e.target.value as MedicationStatus)}
              >
                {medicationStatuses.map((s) => (
                  <option key={s} value={s}>
                    {statusLabels[s]}
                  </option>
                ))}
              </select>
            </div>
            <DateTime id="entry-scheduled" label="Scheduled" value={sched} onChange={setSched} />
            {status === "completed" && <DateTime id="entry-actual" label="Taken" value={actual} onChange={setActual} />}
            {status === "rescheduled" && (
              <DateTime id="entry-moved" label="New date" value={moved} onChange={setMoved} />
            )}
          </div>
          {amounts && (
            <div className="grid grid-cols-3 gap-3">
              <NumberField id="entry-dose" label="Dose (mg)" value={dose} onChange={setDose} />
              <NumberField id="entry-volume" label="Volume (mL)" value={volume} onChange={setVolume} />
              <NumberField id="entry-conc" label="Label (mg/mL)" value={conc} onChange={setConc} />
            </div>
          )}
          {status === "completed" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="entry-site">Injection site</Label>
                <select id="entry-site" className={selectClass} value={site} onChange={(e) => setSite(e.target.value)}>
                  <option value="">Not recorded</option>
                  {injectionSites.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="other">Other</option>
                </select>
              </div>
              {site === "other" && (
                <div className="space-y-1.5">
                  <Label htmlFor="entry-site-other">Site</Label>
                  <Input
                    id="entry-site-other"
                    className="h-11"
                    maxLength={80}
                    value={otherSite}
                    onChange={(e) => setOtherSite(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="entry-notes">Notes</Label>
            <textarea
              id="entry-notes"
              className={textareaClass}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          {preview.length > 0 && (
            <div
              className="rounded-xl border border-amber-500/40 p-3 text-sm"
              role="status"
              data-testid="review-preview"
            >
              <p className="font-medium">This record will be flagged for review:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {preview.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          <Button type="submit" className="h-11 w-full" disabled={pending || !medicationName.trim()}>
            Save record
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DateTime({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: { date: string; time: string };
  onChange: (v: { date: string; time: string }) => void;
}) {
  return (
    <fieldset className="space-y-1.5 sm:col-span-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Input
          id={`${id}-date`}
          type="date"
          className="h-11"
          aria-label={`${label} date`}
          value={value.date}
          onChange={(e) => onChange({ ...value, date: e.target.value })}
        />
        <Input
          id={`${id}-time`}
          type="time"
          className="h-11"
          aria-label={`${label} time`}
          value={value.time}
          onChange={(e) => onChange({ ...value, time: e.target.value })}
        />
      </div>
    </fieldset>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        className="h-11"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/**
 * Downloads a calendar file that repeats the schedule, with an alert if a
 * reminder is set. The event uses the discreet reminder wording, not the
 * medication name, because calendars are often shared or synced.
 */
function exportSchedule(s: MedicationSchedule, text: string | null, timezone: string) {
  const ics = buildIcs(
    [
      {
        uid: `${s.id}@${appConfig.shortName.toLowerCase()}`,
        summary: reminderText(text, appConfig.name),
        description: "Open the diary for details.",
        date: s.startDate,
        time: s.timeOfDay,
        rrule: scheduleRrule(s, timezone),
        alarmMinutesBefore: s.reminderEnabled ? (s.reminderMinutesBefore ?? 0) : null,
      },
    ],
    timezone,
    new Date().toISOString(),
    appConfig.name,
  );
  downloadText(ics, "reminder.ics", "text/calendar;charset=utf-8");
  toast.success("Calendar file saved. Open it to add the reminders to your calendar.");
}

const weekdayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function SchedulesPanel({ data, onChanged }: { data: Data; onChanged: () => void }) {
  const { preferences: p } = usePreferences();
  const [editing, setEditing] = useState<MedicationSchedule | "new" | null>(null);
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const result = await fn();
      if (!result.ok) return void toast.error(result.error ?? "Something went wrong.");
      toast.success(done);
      onChanged();
    });
  return (
    <div className="space-y-4">
      <Button className="h-11" onClick={() => setEditing("new")}>
        <Plus aria-hidden /> Add a schedule
      </Button>
      {data.schedules.length === 0 ? (
        <p className="text-sm text-muted-foreground">No schedules yet. Enter the one your clinician gave you.</p>
      ) : (
        <ul className="space-y-3" data-testid="schedules">
          {data.schedules.map((s) => (
            <li key={s.id}>
              <Card className="gap-3 py-4">
                <CardHeader className="px-4">
                  <CardTitle role="heading" aria-level={2} className="flex flex-wrap items-center gap-2 text-base">
                    {s.medicationName}
                    {!s.isActive && <Badge variant="secondary">Paused</Badge>}
                  </CardTitle>
                  <CardDescription>
                    {scheduleSummary(s)} · from {formatDate(s.startDate, p.date_format)}
                    {s.endDate && ` to ${formatDate(s.endDate, p.date_format)}`}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 px-4 text-sm">
                  <p className="tabular-nums">
                    {[formatMg(s.plannedDoseMg), formatMl(s.plannedVolumeMl), formatConc(s.concentrationMgPerMl)]
                      .filter(Boolean)
                      .join(" · ") || "No amounts entered"}
                  </p>
                  <p className="flex items-center gap-1.5 text-muted-foreground" data-testid="schedule-reminder">
                    {s.reminderEnabled ? (
                      <Bell className="size-4" aria-hidden />
                    ) : (
                      <BellOff className="size-4" aria-hidden />
                    )}
                    {s.reminderEnabled
                      ? `Reminder ${reminderLeadLabel(s.reminderMinutesBefore).toLowerCase()}`
                      : "No reminder"}
                  </p>
                  {s.notes && <p className="text-muted-foreground">{s.notes}</p>}
                  <div className="flex flex-wrap gap-1">
                    <Button variant="outline" className="h-11" onClick={() => setEditing(s)}>
                      <Pencil aria-hidden /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-11"
                      onClick={() => exportSchedule(s, data.notify.text, p.timezone)}
                      aria-label={`Add ${s.medicationName} to your calendar`}
                    >
                      <CalendarPlus aria-hidden /> Add to calendar
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-11"
                      disabled={pending}
                      onClick={() =>
                        act(
                          () => setScheduleActive(s.id, !s.isActive),
                          s.isActive ? "Schedule paused." : "Schedule resumed.",
                        )
                      }
                    >
                      {s.isActive ? <Pause aria-hidden /> : <Play aria-hidden />} {s.isActive ? "Pause" : "Resume"}
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-11"
                      disabled={pending}
                      onClick={() => act(() => deleteSchedule(s.id), "Schedule removed. Its records are kept.")}
                      aria-label={`Remove ${s.medicationName} schedule`}
                    >
                      <Trash2 aria-hidden /> Remove
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <ScheduleDialog
          today={data.today}
          schedule={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function ScheduleDialog({
  today,
  schedule: s,
  onClose,
  onSaved,
}: {
  today: string;
  schedule: MedicationSchedule | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(s?.medicationName ?? "");
  const [conc, setConc] = useState(str(s?.concentrationMgPerMl ?? null));
  const [dose, setDose] = useState(str(s?.plannedDoseMg ?? null));
  const [volume, setVolume] = useState(str(s?.plannedVolumeMl ?? null));
  const [repeat, setRepeat] = useState<"interval" | "weekdays">(s && !s.intervalDays ? "weekdays" : "interval");
  const [interval, setIntervalDays] = useState(str(s?.intervalDays ?? 7));
  const [weekdays, setWeekdays] = useState<number[]>(s?.weekdays ?? []);
  const [time, setTime] = useState(s?.timeOfDay ?? "08:00");
  const [startDate, setStart] = useState(s?.startDate ?? today);
  const [endDate, setEnd] = useState(s?.endDate ?? "");
  const [notes, setNotes] = useState(s?.notes ?? "");
  const [remind, setRemind] = useState(s?.reminderEnabled ?? false);
  const [lead, setLead] = useState(s?.reminderMinutesBefore ?? 30);
  const [pending, start] = useTransition();

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const nums = [numOrNull(conc), numOrNull(dose), numOrNull(volume)];
    const every = repeat === "interval" ? numOrNull(interval) : null;
    if (nums.some((n) => Number.isNaN(n)) || Number.isNaN(every)) return void toast.error("Enter amounts as numbers.");
    start(async () => {
      const result = await saveSchedule(s?.id ?? null, {
        medicationName: name.trim(),
        concentrationMgPerMl: nums[0],
        plannedDoseMg: nums[1],
        plannedVolumeMl: nums[2],
        intervalDays: every,
        weekdays: repeat === "weekdays" ? weekdays : null,
        timeOfDay: time || null,
        startDate,
        endDate: endDate || null,
        reminderEnabled: remind,
        reminderMinutesBefore: remind ? lead : null,
        notes: notes.trim() || null,
      });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Schedule saved.");
      onSaved();
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{s ? "Edit schedule" : "Add a schedule"}</DialogTitle>
          <DialogDescription>Enter the schedule exactly as your clinician gave it to you.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="sched-name">Medication name</Label>
            <Input
              id="sched-name"
              className="h-11"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <NumberField id="sched-dose" label="Dose (mg)" value={dose} onChange={setDose} />
            <NumberField id="sched-volume" label="Volume (mL)" value={volume} onChange={setVolume} />
            <NumberField id="sched-conc" label="Label (mg/mL)" value={conc} onChange={setConc} />
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium" id="repeat-label">
              Repeats
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="repeat-label">
              <Button
                type="button"
                className="h-11"
                variant={repeat === "interval" ? "default" : "outline"}
                aria-pressed={repeat === "interval"}
                onClick={() => setRepeat("interval")}
              >
                Every few days
              </Button>
              <Button
                type="button"
                className="h-11"
                variant={repeat === "weekdays" ? "default" : "outline"}
                aria-pressed={repeat === "weekdays"}
                onClick={() => setRepeat("weekdays")}
              >
                On set weekdays
              </Button>
            </div>
            {repeat === "interval" ? (
              <div className="flex items-center gap-2 pt-1">
                <Label htmlFor="sched-interval">Every</Label>
                <Input
                  id="sched-interval"
                  type="number"
                  min={1}
                  max={365}
                  className="h-11 w-24"
                  value={interval}
                  onChange={(e) => setIntervalDays(e.target.value)}
                />
                <span className="text-sm">days</span>
              </div>
            ) : (
              <div className="flex flex-wrap gap-1 pt-1" role="group" aria-label="Weekdays">
                {weekdayNames.map((d, i) => {
                  const on = weekdays.includes(i + 1);
                  return (
                    <Button
                      key={d}
                      type="button"
                      variant={on ? "default" : "outline"}
                      className="size-11 px-0"
                      aria-pressed={on}
                      onClick={() => setWeekdays(on ? weekdays.filter((x) => x !== i + 1) : [...weekdays, i + 1])}
                    >
                      {d}
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="sched-time">Time</Label>
              <Input
                id="sched-time"
                type="time"
                className="h-11"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sched-start">Starts</Label>
              <Input
                id="sched-start"
                type="date"
                className="h-11"
                value={startDate}
                onChange={(e) => e.target.value && setStart(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sched-end">Ends (optional)</Label>
              <Input
                id="sched-end"
                type="date"
                className="h-11"
                min={startDate}
                value={endDate}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2 rounded-xl border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="sched-remind">Remind me</Label>
              <Switch id="sched-remind" checked={remind} onCheckedChange={setRemind} />
            </div>
            {remind && (
              <>
                <Label htmlFor="sched-lead" className="sr-only">
                  When to remind
                </Label>
                <select
                  id="sched-lead"
                  className={selectClass}
                  value={lead}
                  onChange={(e) => setLead(Number(e.target.value))}
                >
                  {reminderLeadOptions.map((o) => (
                    <option key={o.minutes} value={o.minutes}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Shown in the app, and on your phone if notifications are on in Settings. The wording never names the
                  medication.
                </p>
              </>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sched-notes">Notes</Label>
            <textarea
              id="sched-notes"
              className={textareaClass}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <Button type="submit" className="h-11 w-full" disabled={pending || !name.trim()}>
            Save schedule
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
