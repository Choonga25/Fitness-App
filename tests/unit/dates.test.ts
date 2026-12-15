import { describe, expect, it } from "vitest";
import {
  addDays,
  dayBounds,
  daysBetween,
  formatDate,
  formatLongDate,
  hoursInDay,
  isIsoDate,
  isoWeekday,
  parseDisplayDate,
  startOfWeek,
  todayIn,
  weekDates,
} from "@/lib/domain/dates";

describe("todayIn (Australia/Sydney)", () => {
  it("is already tomorrow in Sydney when it is mid-afternoon UTC", () => {
    // 15:00 UTC on 14 Dec = 02:00 AEDT on 15 Dec
    expect(todayIn("Australia/Sydney", new Date("2026-12-14T15:00:00Z"))).toBe("2026-12-15");
  });
  it("uses AEST (+10) in winter", () => {
    // 13:59 UTC on 30 Jun = 23:59 AEST same day
    expect(todayIn("Australia/Sydney", new Date("2026-06-30T13:59:00Z"))).toBe("2026-06-30");
    expect(todayIn("Australia/Sydney", new Date("2026-06-30T14:00:00Z"))).toBe("2026-07-01");
  });
  it("uses AEDT (+11) in summer", () => {
    expect(todayIn("Australia/Sydney", new Date("2026-12-31T12:59:00Z"))).toBe("2026-12-31");
    expect(todayIn("Australia/Sydney", new Date("2026-12-31T13:00:00Z"))).toBe("2027-01-01");
  });
});

describe("daylight saving changeovers in Sydney", () => {
  it("has a 23-hour day when daylight saving starts (first Sunday in October)", () => {
    expect(hoursInDay("2026-10-04")).toBe(23);
  });
  it("has a 25-hour day when daylight saving ends (first Sunday in April)", () => {
    expect(hoursInDay("2026-04-05")).toBe(25);
  });
  it("has 24-hour days otherwise", () => {
    expect(hoursInDay("2026-10-03")).toBe(24);
    expect(hoursInDay("2026-10-05")).toBe(24);
    expect(hoursInDay("2026-12-15")).toBe(24);
  });
  it("gives day bounds at local midnight on each side of the change", () => {
    const { start, end } = dayBounds("2026-10-04");
    expect(start.toISOString()).toBe("2026-10-03T14:00:00.000Z"); // 00:00 AEST
    expect(end.toISOString()).toBe("2026-10-04T13:00:00.000Z"); // 00:00 AEDT
  });
  it("puts a late-evening entry on the right day after the change", () => {
    // 23:30 local on 4 Oct 2026 (AEDT) = 12:30 UTC
    expect(todayIn("Australia/Sydney", new Date("2026-10-04T12:30:00Z"))).toBe("2026-10-04");
  });
});

describe("calendar weeks start on Monday", () => {
  it("finds Monday for any day of the week", () => {
    expect(startOfWeek("2026-12-15")).toBe("2026-12-14"); // Tue -> Mon
    expect(startOfWeek("2026-12-14")).toBe("2026-12-14"); // Mon
    expect(startOfWeek("2026-12-20")).toBe("2026-12-14"); // Sun -> previous Mon
  });
  it("crosses month and year boundaries", () => {
    expect(startOfWeek("2027-01-01")).toBe("2026-12-28");
    expect(weekDates("2027-01-01")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });
  it("supports a Sunday start when chosen in settings", () => {
    expect(startOfWeek("2026-12-15", 0)).toBe("2026-12-13");
  });
  it("numbers weekdays ISO style", () => {
    expect(isoWeekday("2026-12-14")).toBe(1);
    expect(isoWeekday("2026-12-20")).toBe(7);
  });
});

describe("date arithmetic and formatting", () => {
  it("adds days across leap years and DST without drift", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-10-03", 2)).toBe("2026-10-05");
    expect(daysBetween("2026-01-01", "2026-12-31")).toBe(364);
  });
  it("formats DD/MM/YYYY by default", () => {
    expect(formatDate("2026-12-05")).toBe("05/12/2026");
    expect(formatDate("2026-12-05", "MM/DD/YYYY")).toBe("12/05/2026");
    expect(formatLongDate("2026-12-15")).toBe("Tuesday 15 December 2026");
  });
  it("parses typed dates and rejects impossible ones", () => {
    expect(parseDisplayDate("5/12/2026")).toBe("2026-12-05");
    expect(parseDisplayDate("31/02/2026")).toBeNull();
    expect(parseDisplayDate("2026-12-05")).toBeNull();
    expect(parseDisplayDate("12/31/2026", "MM/DD/YYYY")).toBe("2026-12-31");
  });
  it("validates ISO dates", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(() => formatDate("15/12/2026")).toThrow(RangeError);
  });
});
