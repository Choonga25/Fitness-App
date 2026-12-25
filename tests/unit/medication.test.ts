import { describe, expect, it } from "vitest";
import {
  dueEntries,
  localInstant,
  localParts,
  reviewReasons,
  scheduleDates,
  scheduleSummary,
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
