import { describe, expect, it } from "vitest";
import {
  calendarCategories,
  calendarIcs,
  cardioEvents,
  customEvents,
  groupByDate,
  mealEvents,
  measurementEvents,
  medicationEvents,
  photoEvents,
  visibleEvents,
  workoutEvents,
  type UnifiedEvent,
} from "@/lib/domain/calendar";
import { calendarItems, type MedicationSchedule } from "@/lib/domain/medication";

const TZ = "Australia/Sydney";

describe("unified calendar events", () => {
  it("shows logged workouts, planned days from today and saved planner days", () => {
    // 21/12/2026 is a Monday; today is Wednesday 23/12.
    const events = workoutEvents(
      {
        pattern: [
          { weekday: 1, isRest: false, name: "Push" },
          { weekday: 3, isRest: false, name: "Pull" },
          { weekday: 4, isRest: true, name: null },
          { weekday: 5, isRest: false, name: "Legs" },
        ],
        scheduled: [
          { id: "x", date: "2026-12-22", isRest: false, name: "Arms", status: "skipped" },
          { id: "y", date: "2026-12-25", isRest: true, name: null, status: "planned" },
        ],
        sessions: [
          {
            id: "s1",
            date: "2026-12-21",
            name: "Push",
            status: "completed",
            startedAt: "2026-12-20T20:00:00Z",
            durationSeconds: 3600,
          },
        ],
      },
      "2026-12-21",
      "2026-12-27",
      "2026-12-23",
      TZ,
    );
    const summary = events.map((e) => `${e.date} ${e.category} ${e.title} ${e.detail ?? ""}`.trim());
    expect(summary).toEqual([
      "2026-12-21 workout Push Completed · 60 min",
      "2026-12-22 workout Arms Skipped",
      "2026-12-23 workout Pull Planned",
      "2026-12-24 rest_day Rest day",
      "2026-12-25 rest_day Rest day",
    ]);
    expect(events[0].time).toBe("07:00");
  });

  it("uses the most recently changed meal plan for each day", () => {
    const meal = (id: string, planId: string, at: string, date: string, slot: number) => ({
      id,
      planId,
      planUpdatedAt: at,
      date,
      slot,
      slotLabel: "Lunch",
      time: "12:30:00",
      title: `Meal ${id}`,
      energyKcal: 612.4,
    });
    const events = mealEvents(
      [
        meal("a", "old", "2026-12-01T00:00:00Z", "2026-12-24", 1),
        meal("b", "new", "2026-12-05T00:00:00Z", "2026-12-24", 2),
        meal("c", "old", "2026-12-01T00:00:00Z", "2026-12-25", 1),
      ],
      "2026-12-24",
      "2026-12-31",
    );
    expect(events.map((e) => e.title)).toEqual(["Meal b", "Meal c"]);
    expect(events[0]).toMatchObject({ time: "12:30", detail: "Lunch · 612 kcal", href: "/meal-planner" });
  });

  it("groups measurements and photos by day without showing values", () => {
    const m = measurementEvents([
      { measured_on: "2026-12-20", measurement_type: "body_weight" },
      { measured_on: "2026-12-20", measurement_type: "waist" },
      { measured_on: "2026-12-21", measurement_type: "body_weight" },
    ]);
    expect(m.map((e) => e.title)).toEqual(["Weigh-in and measurements", "Weigh-in"]);
    expect(JSON.stringify(m)).not.toMatch(/\d+\.\d|kg/);
    const p = photoEvents([{ taken_on: "2026-12-20" }, { taken_on: "2026-12-20" }]);
    expect(p).toMatchObject([{ title: "Progress photo check-in", detail: "2 photos" }]);
    const c = cardioEvents(
      [
        {
          id: "c1",
          session_date: "2026-12-20",
          activity_type: "incline_walk",
          custom_activity_name: null,
          duration_seconds: 1800,
          started_at: null,
        },
      ],
      TZ,
    );
    expect(c[0]).toMatchObject({ category: "cardio", detail: "30 min", time: null });
  });

  it("marks diary and private custom events as sensitive and hides them when asked", () => {
    const s: MedicationSchedule = {
      id: "s1",
      medicationName: "Medication A",
      concentrationMgPerMl: null,
      plannedDoseMg: null,
      plannedVolumeMl: null,
      intervalDays: 7,
      weekdays: null,
      timeOfDay: "08:00",
      startDate: "2026-12-21",
      endDate: null,
      isActive: true,
      reminderEnabled: false,
      reminderMinutesBefore: null,
      notes: null,
    };
    const med = medicationEvents(calendarItems([s], [], "2026-12-21", "2026-12-27", TZ), TZ);
    expect(med).toMatchObject([{ date: "2026-12-21", time: "08:00", sensitive: true, status: "due" }]);
    const custom = customEvents(
      [
        {
          id: "e1",
          event_date: "2026-12-22",
          starts_at: "2026-12-21T22:00:00Z",
          ends_at: "2026-12-21T23:30:00Z",
          all_day: false,
          category: "custom",
          title: "Physio",
          notes: null,
          is_sensitive: false,
        },
        {
          id: "e2",
          event_date: "2026-12-23",
          starts_at: null,
          ends_at: null,
          all_day: true,
          category: "custom",
          title: "Clinic",
          notes: null,
          is_sensitive: true,
        },
      ],
      TZ,
    );
    expect(custom[0]).toMatchObject({ time: "09:00", endTime: "10:30", customId: "e1", sensitive: false });
    const all = new Set(calendarCategories);
    expect(visibleEvents([...med, ...custom], all, false)).toHaveLength(3);
    expect(visibleEvents([...med, ...custom], all, true).map((e) => e.title)).toEqual(["Physio"]);
    expect(visibleEvents([...med, ...custom], new Set(["medication"] as const), false)).toHaveLength(1);
    expect(groupByDate(custom).get("2026-12-22")?.[0].title).toBe("Physio");
  });

  it("exports a calendar file without private events unless ticked", () => {
    const events: UnifiedEvent[] = [
      {
        key: "a",
        category: "workout",
        date: "2026-12-23",
        time: "18:00",
        title: "Pull",
        href: "/training",
        sensitive: false,
      },
      {
        key: "b",
        category: "medication",
        date: "2026-12-23",
        time: "08:00",
        title: "Medication A",
        href: "/diary",
        sensitive: true,
      },
      {
        key: "c",
        category: "custom",
        date: "2026-12-24",
        time: "09:00",
        endTime: "10:30",
        title: "Physio",
        href: null,
        sensitive: false,
      },
    ];
    const base = {
      categories: new Set(calendarCategories),
      privateTitle: "GetJacked: you have a reminder",
      timezone: TZ,
      appName: "GetJacked",
      stamp: "2026-12-25T00:00:00Z",
    };
    const without = calendarIcs(events, { ...base, includePrivate: false });
    expect(without.count).toBe(2);
    expect(without.ics).not.toContain("Medication");
    expect(without.ics).not.toContain("you have a reminder");
    expect(without.ics).toContain("DURATION:PT90M");
    const withPrivate = calendarIcs(events, { ...base, includePrivate: true });
    expect(withPrivate.count).toBe(3);
    expect(withPrivate.ics).toContain("SUMMARY:GetJacked: you have a reminder");
    expect(withPrivate.ics).not.toContain("Medication");
    expect(calendarIcs(events, { ...base, categories: new Set(["custom"] as const), includePrivate: true }).count).toBe(
      1,
    );
  });
});
