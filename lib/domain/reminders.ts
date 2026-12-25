/**
 * Diary reminders (PROJECT_SPEC.md §21 "Reminders and privacy").
 *
 * Reminders only repeat the schedule the user typed in. The wording is
 * discreet by default and never names a medication or amount.
 */
import { addDays, type IsoDate } from "./dates";
import { localInstant, localParts, scheduleDates, type MedicationEntry, type MedicationSchedule } from "./medication";

/** The default phone and calendar wording. */
export const defaultReminderText = (appName: string) => `${appName}: you have a reminder`;

/** The wording to use: the user's own text, or the discreet default. */
export function reminderText(custom: string | null | undefined, appName: string): string {
  const t = custom?.trim();
  return t ? t.slice(0, 80) : defaultReminderText(appName);
}

/** Choices for "remind me" in the schedule form, in minutes before. */
export const reminderLeadOptions = [
  { minutes: 0, label: "At the time" },
  { minutes: 15, label: "15 minutes before" },
  { minutes: 30, label: "30 minutes before" },
  { minutes: 60, label: "1 hour before" },
  { minutes: 120, label: "2 hours before" },
  { minutes: 1440, label: "1 day before" },
] as const;

export function reminderLeadLabel(minutes: number | null): string {
  return reminderLeadOptions.find((o) => o.minutes === (minutes ?? 0))?.label ?? `${minutes} minutes before`;
}

export interface DueReminder {
  scheduleId: string;
  /** The scheduled time the reminder is for (ISO instant). */
  occurrenceAt: string;
  /** When the reminder goes off (ISO instant). */
  remindAt: string;
}

/**
 * Reminders that should go off in the window (now − lookbackMinutes, now]:
 * schedule dates with reminders on whose reminder time falls in the window
 * and that have no record yet (any status). A run that was missed is caught
 * up by the next run as long as it is inside the lookback.
 */
export function dueReminders(
  schedules: readonly MedicationSchedule[],
  entries: readonly Pick<MedicationEntry, "scheduleId" | "scheduledAt">[],
  now: Date,
  lookbackMinutes: number,
  timezone: string,
): DueReminder[] {
  const out: DueReminder[] = [];
  const windowStart = now.getTime() - lookbackMinutes * 60_000;
  const today = localParts(now, timezone).date;
  for (const s of schedules) {
    if (!s.reminderEnabled || !s.isActive) continue;
    const lead = (s.reminderMinutesBefore ?? 0) * 60_000;
    // Occurrences from yesterday to a little past the longest lead time.
    const to: IsoDate = addDays(today, Math.ceil(lead / 86_400_000) + 1);
    for (const date of scheduleDates(s, addDays(today, -1), to)) {
      const at = localInstant(date, s.timeOfDay, timezone);
      const remind = at.getTime() - lead;
      if (remind <= windowStart || remind > now.getTime()) continue;
      const iso = at.toISOString();
      const recorded = entries.some(
        (e) => e.scheduleId === s.id && e.scheduledAt && new Date(e.scheduledAt).getTime() === at.getTime(),
      );
      if (recorded) continue;
      out.push({ scheduleId: s.id, occurrenceAt: iso, remindAt: new Date(remind).toISOString() });
    }
  }
  return out.sort((a, b) => a.remindAt.localeCompare(b.remindAt));
}
