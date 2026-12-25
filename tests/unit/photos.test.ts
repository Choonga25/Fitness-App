import { describe, expect, it } from "vitest";
import {
  defaultComparison,
  exportCsv,
  exportName,
  fittedSize,
  photoInputSchema,
  readingNear,
  thumbPath,
  timeline,
  viewKey,
  type Photo,
} from "@/lib/domain/photos";

const photo = (over: Partial<Photo>): Photo => ({
  id: "1a2b3c4d-0000-4000-8000-000000000000",
  storage_path: "u/1.jpg",
  category: "front",
  custom_category: null,
  taken_on: "2026-12-01",
  notes: null,
  body_weight_kg: null,
  body_fat_percent: null,
  width_px: 1536,
  height_px: 2048,
  size_bytes: 400000,
  ...over,
});

describe("progress photos", () => {
  it("fits photos within the size limit without enlarging", () => {
    expect(fittedSize(4032, 3024, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fittedSize(3024, 4032, 2048)).toEqual({ width: 1536, height: 2048 });
    expect(fittedSize(800, 600, 2048)).toEqual({ width: 800, height: 600 });
    expect(thumbPath("user/abc.jpg")).toBe("user/abc-thumb.jpg");
  });

  it("attaches the weigh-in from the photo's day or the nearest few days", () => {
    const readings = [
      { date: "2026-11-20", value: 90 },
      { date: "2026-11-29", value: 88.4 },
      { date: "2026-12-01", value: 88 },
    ];
    expect(readingNear(readings, "2026-12-01")).toBe(88);
    expect(readingNear(readings, "2026-11-30")).toBe(88.4);
    expect(readingNear(readings, "2026-11-25")).toBeNull();
  });

  it("groups a timeline by date and picks the oldest and newest of a view to compare", () => {
    const photos = [
      photo({ id: "a", taken_on: "2026-10-01" }),
      photo({ id: "b", taken_on: "2026-12-01", category: "back" }),
      photo({ id: "c", taken_on: "2026-12-01" }),
      photo({ id: "d", taken_on: "2026-11-01", category: "custom", custom_category: "Flexed" }),
    ];
    expect(timeline(photos).map((g) => [g.date, g.photos.map((p) => p.id)])).toEqual([
      ["2026-12-01", ["c", "b"]],
      ["2026-11-01", ["d"]],
      ["2026-10-01", ["a"]],
    ]);
    expect(defaultComparison(photos, "front")).toMatchObject({ before: { id: "a" }, after: { id: "c" } });
    expect(defaultComparison(photos, "back")).toBeNull();
    expect(viewKey(photos[3])).toBe("custom:flexed");
  });

  it("names exported files and lists them in a CSV", () => {
    const p = photo({
      category: "custom",
      custom_category: "Flexed / arms",
      notes: 'Cut, week "8"',
      body_weight_kg: 87.5,
    });
    expect(exportName(p)).toBe("2026-12-01_flexed-arms_1a2b3c4d.jpg");
    expect(exportCsv([p])).toBe(
      'file,date,view,body_weight_kg,body_fat_percent,notes\n2026-12-01_flexed-arms_1a2b3c4d.jpg,2026-12-01,Flexed / arms,87.5,,"Cut, week ""8"""\n',
    );
  });

  it("needs a name for custom categories", () => {
    const base = {
      id: "1a2b3c4d-0000-4000-8000-000000000000",
      storage_path: "u/1.jpg",
      category: "custom",
      custom_category: null,
      taken_on: "2026-12-01",
      notes: null,
      body_weight_kg: null,
      body_fat_percent: null,
      width_px: 100,
      height_px: 100,
      size_bytes: 1000,
    };
    expect(photoInputSchema.safeParse(base).success).toBe(false);
    expect(photoInputSchema.safeParse({ ...base, custom_category: "Flexed" }).success).toBe(true);
  });
});
