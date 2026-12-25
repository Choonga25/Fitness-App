import { describe, expect, it } from "vitest";
import {
  composition,
  dailyValues,
  latestBy,
  measurementBatchSchema,
  navyBodyFat,
  toStored,
  weightChart,
  weightSummary,
  withGaps,
  type Measurement,
} from "@/lib/domain/body";

const r = (date: string, value: number) => ({ date, value });

describe("weightSummary", () => {
  it("uses 7-day averages for weekly and monthly change", () => {
    const readings = [
      r("2026-11-23", 90),
      r("2026-11-26", 89),
      r("2026-12-08", 88.4),
      r("2026-12-10", 88),
      r("2026-12-15", 87.6),
      r("2026-12-18", 87),
      r("2026-12-21", 87.2),
    ];
    const s = weightSummary(readings, "2026-12-21");
    expect(s.latest).toEqual(r("2026-12-21", 87.2));
    expect(s.average7).toBeCloseTo((87.6 + 87 + 87.2) / 3);
    expect(s.weekChange).toBeCloseTo((87.6 + 87 + 87.2) / 3 - (88.4 + 88) / 2);
    // Four weeks earlier: the 7 days ending 23/11 hold only the 90 kg reading.
    expect(s.monthChange).toBeCloseTo((87.6 + 87 + 87.2) / 3 - 90);
  });

  it("gives no change without readings to compare, rather than zero", () => {
    const s = weightSummary([r("2026-12-21", 80)], "2026-12-21");
    expect(s.weekChange).toBeNull();
    expect(s.monthChange).toBeNull();
    expect(weightSummary([], "2026-12-21").latest).toBeNull();
  });

  it("averages several weigh-ins on one day first", () => {
    expect(dailyValues([r("2026-12-01", 80), r("2026-12-01", 81), r("2026-11-30", 79)])).toEqual([
      r("2026-11-30", 79),
      r("2026-12-01", 80.5),
    ]);
  });
});

describe("charts", () => {
  it("breaks the average line across long gaps instead of bridging them", () => {
    const rows = weightChart([r("2026-12-01", 80), r("2026-12-20", 79)], null, "2026-12-20");
    const firstGap = rows.findIndex((x) => x.average === null && x.value === null);
    expect(firstGap).toBeGreaterThan(0);
    expect(rows[firstGap].date).toBe("2026-12-08");
    expect(rows.filter((x) => x.value !== null)).toHaveLength(2);
    expect(rows.at(-1)).toMatchObject({ date: "2026-12-20", value: 79, average: 79 });
    expect(rows.find((x) => x.date === "2026-12-12")).toBeUndefined();
  });

  it("puts a gap marker between measurements far apart", () => {
    expect(withGaps([r("2026-01-01", 40), r("2026-01-10", 41), r("2026-03-01", 42)], 21)).toEqual([
      r("2026-01-01", 40),
      r("2026-01-10", 41),
      { date: "2026-01-11", value: null },
      r("2026-03-01", 42),
    ]);
  });
});

describe("composition and estimates", () => {
  it("estimates lean and fat mass from body fat and a nearby weigh-in", () => {
    const c = composition([r("2026-12-01", 90), r("2026-12-18", 88)], [r("2026-12-20", 15)]);
    expect(c).toMatchObject({ weightKg: 88, bodyFatPercent: 15, date: "2026-12-20" });
    expect(c!.fatKg).toBeCloseTo(13.2);
    expect(c!.leanKg).toBeCloseTo(74.8);
    expect(composition([r("2026-11-01", 90)], [r("2026-12-20", 15)])).toBeNull();
  });

  it("estimates body fat with the US Navy tape method", () => {
    // 180 cm man, 85 cm waist, 38 cm neck: about 15–16%.
    const male = navyBodyFat({ sex: "male", heightCm: 180, waistCm: 85, neckCm: 38 })!;
    expect(male).toBeGreaterThan(14);
    expect(male).toBeLessThan(17);
    const female = navyBodyFat({ sex: "female", heightCm: 165, waistCm: 72, neckCm: 32, hipsCm: 98 })!;
    expect(female).toBeGreaterThan(22);
    expect(female).toBeLessThan(30);
    expect(navyBodyFat({ sex: "female", heightCm: 165, waistCm: 72, neckCm: 32 })).toBeNull();
    expect(navyBodyFat({ sex: "male", heightCm: 180, waistCm: 30, neckCm: 38 })).toBeNull();
  });
});

describe("measurements", () => {
  const m = (over: Partial<Measurement>): Measurement => ({
    id: crypto.randomUUID(),
    measured_on: "2026-12-01",
    measurement_type: "waist",
    side: "none",
    value: 85,
    is_estimate: false,
    method: null,
    notes: null,
    created_at: "2026-12-01T00:00:00Z",
    ...over,
  });

  it("lists the latest of each measurement and side with the change", () => {
    const rows = latestBy([
      m({ value: 86, measured_on: "2026-11-01" }),
      m({ value: 84.5 }),
      m({ measurement_type: "upper_arm", side: "left", value: 40 }),
      m({ measurement_type: "upper_arm", side: "right", value: 40.5 }),
    ]);
    expect(rows.map((x) => `${x.latest.measurement_type}:${x.latest.side}`)).toEqual([
      "waist:none",
      "upper_arm:left",
      "upper_arm:right",
    ]);
    expect(rows[0].change).toBeCloseTo(-1.5);
    expect(rows[1].change).toBeNull();
  });

  it("converts typed values to kg and cm and checks entries", () => {
    expect(toStored("body_weight", 200, { weight: "lb", length: "cm" })).toBeCloseTo(90.718, 2);
    expect(toStored("waist", 34, { weight: "kg", length: "in" })).toBeCloseTo(86.36);
    expect(toStored("body_fat_percent", 15, { weight: "lb", length: "in" })).toBe(15);
    const ok = measurementBatchSchema.safeParse({
      measured_on: "2026-12-20",
      notes: null,
      entries: [{ measurement_type: "thigh", side: "left", value: 60, is_estimate: false, method: null }],
    });
    expect(ok.success).toBe(true);
    const noSide = measurementBatchSchema.safeParse({
      measured_on: "2026-12-20",
      notes: null,
      entries: [{ measurement_type: "thigh", side: "none", value: 60, is_estimate: false, method: null }],
    });
    expect(noSide.success).toBe(false);
  });
});
