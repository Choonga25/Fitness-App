import { describe, expect, it } from "vitest";
import { buildIcs, icsEscape, icsFold } from "@/lib/domain/ics";
import { scheduleRrule, type MedicationSchedule } from "@/lib/domain/medication";
import { defaultReminderText, dueReminders, reminderText } from "@/lib/domain/reminders";

const TZ = "Australia/Sydney";
const schedule = (over: Partial<MedicationSchedule> = {}): MedicationSchedule => ({
  id: "s1",
  medicationName: "Medication A",
  concentrationMgPerMl: 200,
  plannedDoseMg: 100,
  plannedVolumeMl: 0.5,
  intervalDays: 3,
  weekdays: null,
  timeOfDay: "08:00",
  startDate: "2026-12-01",
  endDate: null,
  isActive: true,
  reminderEnabled: true,
  reminderMinutesBefore: 30,
  notes: null,
  ...over,
});

describe("reminders", () => {
  it("uses discreet wording unless the user wrote their own", () => {
    expect(defaultReminderText("GetJacked")).toBe("GetJacked: you have a reminder");
    expect(reminderText(null, "GetJacked")).toBe("GetJacked: you have a reminder");
    expect(reminderText("  ", "GetJacked")).toBe("GetJacked: you have a reminder");
    expect(reminderText("Check the diary", "GetJacked")).toBe("Check the diary");
  });

  it("finds reminders whose time falls in the window and aren't recorded", () => {
    // 01/12 is a schedule date; 08:00 Sydney (UTC+11) = 21:00 UTC on 30/11; 30 min before = 20:30 UTC.
    const s = schedule();
    const at = (iso: string) => new Date(iso);
    expect(dueReminders([s], [], at("2026-11-30T20:29:00Z"), 15, TZ)).toEqual([]);
    expect(dueReminders([s], [], at("2026-11-30T20:31:00Z"), 15, TZ)).toEqual([
      { scheduleId: "s1", occurrenceAt: "2026-11-30T21:00:00.000Z", remindAt: "2026-11-30T20:30:00.000Z" },
    ]);
    // Caught up within the lookback, dropped after it.
    expect(dueReminders([s], [], at("2026-11-30T20:44:00Z"), 15, TZ)).toHaveLength(1);
    expect(dueReminders([s], [], at("2026-11-30T20:46:00Z"), 15, TZ)).toEqual([]);
    // Already recorded, reminders off, or paused: nothing.
    const rec = [{ scheduleId: "s1", scheduledAt: "2026-11-30T21:00:00Z" }];
    expect(dueReminders([s], rec, at("2026-11-30T20:31:00Z"), 15, TZ)).toEqual([]);
    expect(dueReminders([schedule({ reminderEnabled: false })], [], at("2026-11-30T20:31:00Z"), 15, TZ)).toEqual([]);
    expect(dueReminders([schedule({ isActive: false })], [], at("2026-11-30T20:31:00Z"), 15, TZ)).toEqual([]);
  });

  it("handles a reminder a day before", () => {
    const s = schedule({ reminderMinutesBefore: 1440 });
    // The 04/12 08:00 entry reminds at 03/12 08:00 Sydney = 02/12 21:00 UTC.
    const r = dueReminders([s], [], new Date("2026-12-02T21:02:00Z"), 15, TZ);
    expect(r.map((x) => x.occurrenceAt)).toEqual(["2026-12-03T21:00:00.000Z"]);
  });
});

describe("calendar files", () => {
  it("escapes and folds text", () => {
    expect(icsEscape("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const folded = icsFold("SUMMARY:" + "x".repeat(100));
    expect(folded.split("\r\n ").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe("SUMMARY:" + "x".repeat(100));
  });

  it("writes repeat rules for schedules", () => {
    expect(scheduleRrule({ intervalDays: 3, weekdays: null, endDate: null }, TZ)).toBe("FREQ=DAILY;INTERVAL=3");
    expect(scheduleRrule({ intervalDays: null, weekdays: [4, 1], endDate: "2027-03-31" }, TZ)).toBe(
      // 31/03/2027 23:59 Sydney (UTC+11) = 12:59 UTC.
      "FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20270331T125900Z",
    );
  });

  it("builds a calendar file with a local time and an alarm", () => {
    const ics = buildIcs(
      [
        {
          uid: "s1@getjacked",
          summary: "GetJacked: you have a reminder",
          date: "2026-12-01",
          time: "08:00",
          rrule: "FREQ=DAILY;INTERVAL=3",
          alarmMinutesBefore: 30,
        },
      ],
      TZ,
      "2026-12-25T01:02:03.456Z",
      "GetJacked",
    );
    expect(ics).toContain("DTSTART;TZID=Australia/Sydney:20261201T080000\r\n");
    expect(ics).toContain("DTSTAMP:20261225T010203Z\r\n");
    expect(ics).toContain("RRULE:FREQ=DAILY;INTERVAL=3\r\n");
    expect(ics).toContain("TRIGGER:-PT30M\r\n");
    expect(ics).not.toContain("Medication");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
