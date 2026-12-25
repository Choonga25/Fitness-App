import { describe, expect, it } from "vitest";
import {
  calendarItems,
  dueEntries,
  localInstant,
  localParts,
  monthGrid,
  reviewReasons,
  scheduleDates,
  scheduleSummary,
  siteHistory,
  weeklyTotals,
  type MedicationEntry,
  type MedicationSchedule,
} from "@/lib/domain/medication";

const TZ = "Australia/Sydney";

const schedule = (over: Partial<MedicationSchedule>): MedicationSchedule => ({
  id: "s1",
  medicationName: "Medication A",
  concentrationMgPerMl: 200,
  plannedDoseMg: 100,
  plannedVolumeMl: 0.5,
  intervalDays: 7,
  weekdays: null,
  timeOfDay: "08:00",
  startDate: "2026-12-01",
  endDate: null,
  isActive: true,
  reminderEnabled: false,
  reminderMinutesBefore: null,
  notes: null,
  ...over,
});

const entry = (over: Partial<MedicationEntry>): MedicationEntry => ({
  id: "e1",
  scheduleId: "s1",
  medicationName: "Medication A",
  status: "completed",
  scheduledAt: null,
  actualAt: null,
  rescheduledTo: null,
  doseMg: null,
  volumeMl: null,
  concentrationMgPerMl: null,
  injectionSite: null,
  needsReview: false,
  reviewReason: null,
  notes: null,
  ...over,
});

describe("medication schedules", () => {
  it("works out every-N-days dates from the start date, within the range and end date", () => {
    expect(scheduleDates(schedule({}), "2026-12-10", "2026-12-31")).toEqual(["2026-12-15", "2026-12-22", "2026-12-29"]);
    expect(scheduleDates(schedule({ intervalDays: 3, endDate: "2026-12-10" }), "2026-11-01", "2026-12-31")).toEqual([
      "2026-12-01",
      "2026-12-04",
      "2026-12-07",
      "2026-12-10",
    ]);
    expect(scheduleDates(schedule({ isActive: false }), "2026-12-01", "2026-12-31")).toEqual([]);
  });

  it("works out weekday schedules", () => {
    const s = schedule({ intervalDays: null, weekdays: [1, 4] });
    // 21/12/2026 is a Monday.
    expect(scheduleDates(s, "2026-12-21", "2026-12-31")).toEqual([
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
      "2026-12-31",
    ]);
    expect(scheduleSummary(s)).toBe("Mon and Thu at 08:00");
    expect(scheduleSummary(schedule({ timeOfDay: null }))).toBe("Every 7 days");
  });

  it("keeps the local time across daylight saving changes", () => {
    // Sydney is UTC+11 in summer and UTC+10 in winter.
    expect(localInstant("2026-12-15", "08:00", TZ).toISOString()).toBe("2026-12-14T21:00:00.000Z");
    expect(localInstant("2026-06-15", "08:00", TZ).toISOString()).toBe("2026-06-14T22:00:00.000Z");
    expect(localParts("2026-06-14T22:00:00.000Z", TZ)).toEqual({ date: "2026-06-15", time: "08:00" });
  });

  it("lists due entries not yet recorded, plus saved scheduled ones", () => {
    const s = schedule({});
    const recorded = entry({
      scheduledAt: localInstant("2026-12-15", "08:00", TZ).toISOString(),
      actualAt: "2026-12-14T21:30:00.000Z",
    });
    const moved = entry({
      id: "e2",
      status: "scheduled",
      scheduledAt: localInstant("2026-12-23", "18:00", TZ).toISOString(),
    });
    const original = entry({
      id: "e3",
      status: "rescheduled",
      scheduledAt: localInstant("2026-12-22", "08:00", TZ).toISOString(),
      rescheduledTo: moved.scheduledAt,
    });
    const due = dueEntries([s], [recorded, moved, original], "2026-12-10", "2026-12-31", TZ);
    expect(due.map((d) => [localParts(d.scheduledAt, TZ).date, d.entryId])).toEqual([
      ["2026-12-23", "e2"],
      ["2026-12-29", null],
    ]);
    expect(due[1]).toMatchObject({ plannedDoseMg: 100, plannedVolumeMl: 0.5 });
  });
});

describe("review flags", () => {
  const s = schedule({});
  it("flags mg, mL and concentration that don't agree", () => {
    expect(reviewReasons(entry({ doseMg: 100, volumeMl: 0.5, concentrationMgPerMl: 200 }), s)).toEqual([]);
    expect(reviewReasons(entry({ doseMg: 120, volumeMl: 0.5, concentrationMgPerMl: 200 }), null)).toEqual([
      "0.5 mL at 200 mg/mL is 100 mg, but 120 mg is recorded.",
    ]);
  });

  it("flags differences from the schedule and late records, but only for completed entries", () => {
    const r = reviewReasons(
      entry({
        doseMg: 150,
        volumeMl: 0.75,
        concentrationMgPerMl: 200,
        scheduledAt: "2026-12-14T21:00:00.000Z",
        actualAt: "2026-12-18T21:00:00.000Z",
      }),
      s,
    );
    expect(r).toEqual([
      "Recorded 150 mg; the schedule says 100 mg.",
      "Recorded 0.75 mL; the schedule says 0.5 mL.",
      "Recorded 4 days from its scheduled time.",
    ]);
    expect(reviewReasons(entry({ status: "missed", doseMg: 1 }), s)).toEqual([]);
  });
});

describe("weekly totals, site history and calendar", () => {
  const done = (id: string, actualAt: string, over: Partial<MedicationEntry> = {}) =>
    entry({ id, status: "completed", scheduledAt: actualAt, actualAt, doseMg: 100, volumeMl: 0.5, ...over });

  it("totals completed records only, Monday to Sunday in Sydney time", () => {
    const entries = [
      // Mon 14/12 08:00 Sydney
      done("a", "2026-12-13T21:00:00Z", { injectionSite: "Left glute" }),
      // Sun 20/12 23:30 Sydney = still the week of 14/12
      done("b", "2026-12-20T12:30:00Z", { doseMg: 50.5, volumeMl: 0.25, injectionSite: "Right glute" }),
      // Mon 21/12 00:30 Sydney = next week, though still the 20th in UTC
      done("c", "2026-12-20T13:30:00Z", { doseMg: null, injectionSite: "Left glute" }),
      entry({ id: "m", status: "missed", scheduledAt: "2026-12-15T21:00:00Z", doseMg: 100, volumeMl: 0.5 }),
      entry({ id: "s", status: "scheduled", scheduledAt: "2026-12-16T21:00:00Z", doseMg: 100, volumeMl: 0.5 }),
    ];
    const weeks = weeklyTotals(entries, "2026-12-07", "2026-12-27", TZ);
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-12-21", "2026-12-14", "2026-12-07"]);
    expect(weeks[1]).toMatchObject({ completed: 2, mg: 150.5, ml: 0.75, missingMg: 0 });
    expect(weeks[0]).toMatchObject({ completed: 1, mg: 0, ml: 0.5, missingMg: 1, missingMl: 0 });
    expect(weeks[2]).toMatchObject({ completed: 0, mg: 0, ml: 0 });

    expect(siteHistory(entries, TZ)).toEqual([
      { site: "Left glute", count: 2, lastDate: "2026-12-21" },
      { site: "Right glute", count: 1, lastDate: "2026-12-20" },
    ]);
  });

  it("puts records and due entries on their local days, kept separate", () => {
    const s = schedule({ intervalDays: 7, startDate: "2026-12-01" });
    const entries = [
      done("a", "2026-12-01T23:00:00Z", { scheduledAt: "2026-11-30T21:00:00.000Z" }),
      entry({ id: "m", status: "missed", scheduledAt: "2026-12-07T21:00:00.000Z" }),
    ];
    const items = calendarItems([s], entries, "2026-12-01", "2026-12-15", TZ);
    expect(items.get("2026-12-01")?.map((i) => i.kind)).toBeUndefined();
    expect(items.get("2026-12-02")?.map((i) => i.kind)).toEqual(["completed"]);
    expect(items.get("2026-12-08")?.map((i) => i.kind)).toEqual(["missed"]);
    expect(items.get("2026-12-15")?.map((i) => i.kind)).toEqual(["due"]);
  });

  it("builds whole Monday-to-Sunday weeks for a month", () => {
    const grid = monthGrid("2026-12-25");
    expect(grid[0]).toBe("2026-11-30");
    expect(grid.at(-1)).toBe("2027-01-03");
    expect(grid.length % 7).toBe(0);
  });
});
