/**
 * Progress photos (PROJECT_SPEC.md §20). Photos are shrunk and re-saved on
 * the device before upload, which removes GPS and all other metadata, and
 * are kept in a private bucket under the owner's own folder.
 */
import { z } from "zod";
import { daysBetween, isIsoDate, type IsoDate } from "./dates";

export const photoCategories = ["front", "side", "back", "custom"] as const;
export type PhotoCategory = (typeof photoCategories)[number];
export const photoCategoryLabels: Record<PhotoCategory, string> = {
  front: "Front",
  side: "Side",
  back: "Back",
  custom: "Custom",
};

/** Longest side of a stored photo, and of its thumbnail. */
export const PHOTO_MAX_PX = 2048;
export const THUMB_MAX_PX = 480;
export const PHOTO_QUALITY = 0.82;
/** Supabase Free includes 1 GB of file storage. */
export const STORAGE_LIMIT_BYTES = 1024 ** 3;

/** Size that fits within `max` on the longest side, never enlarging. */
export function fittedSize(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export const thumbPath = (storagePath: string) => storagePath.replace(/\.(jpe?g|webp|png)$/i, "-thumb.jpg");

export interface Photo {
  id: string;
  storage_path: string;
  category: PhotoCategory;
  custom_category: string | null;
  taken_on: IsoDate;
  notes: string | null;
  body_weight_kg: number | null;
  body_fat_percent: number | null;
  width_px: number | null;
  height_px: number | null;
  size_bytes: number | null;
}

export const categoryName = (p: Pick<Photo, "category" | "custom_category">) =>
  p.category === "custom" && p.custom_category ? p.custom_category : photoCategoryLabels[p.category];

/** A key that groups photos of the same view, custom categories by name. */
export const viewKey = (p: Pick<Photo, "category" | "custom_category">) =>
  p.category === "custom" ? `custom:${(p.custom_category ?? "").trim().toLowerCase()}` : p.category;

/** The reading on the photo's date, else the nearest within `withinDays`, else null. */
export function readingNear(
  readings: readonly { date: IsoDate; value: number }[],
  date: IsoDate,
  withinDays = 3,
): number | null {
  let best: { gap: number; value: number } | null = null;
  for (const r of readings) {
    const gap = Math.abs(daysBetween(r.date, date));
    if (gap <= withinDays && (!best || gap < best.gap)) best = { gap, value: r.value };
  }
  return best?.value ?? null;
}

/** Photos grouped by date, newest first. */
export function timeline(photos: readonly Photo[]): { date: IsoDate; photos: Photo[] }[] {
  const groups = new Map<IsoDate, Photo[]>();
  for (const p of [...photos].sort(
    (a, b) =>
      b.taken_on.localeCompare(a.taken_on) || photoCategories.indexOf(a.category) - photoCategories.indexOf(b.category),
  ))
    groups.set(p.taken_on, [...(groups.get(p.taken_on) ?? []), p]);
  return [...groups].map(([date, photos]) => ({ date, photos }));
}

/** Default before-and-after pair for a view: its oldest and newest photos. */
export function defaultComparison(photos: readonly Photo[], key: string): { before: Photo; after: Photo } | null {
  const same = photos.filter((p) => viewKey(p) === key).sort((a, b) => a.taken_on.localeCompare(b.taken_on));
  return same.length >= 2 ? { before: same[0], after: same[same.length - 1] } : null;
}

const safe = (s: string) =>
  s
    .replace(/[^a-z0-9-]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "photo";

/** File name inside the export ZIP, e.g. "2026-12-20_front_1a2b3c4d.jpg". */
export const exportName = (p: Photo) => `${p.taken_on}_${safe(categoryName(p))}_${p.id.slice(0, 8)}.jpg`;

const csvCell = (v: string | number | null) => {
  const s = v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** A CSV listing each exported photo with its date, view, notes, weight and body fat. */
export function exportCsv(photos: readonly Photo[]): string {
  const rows = [["file", "date", "view", "body_weight_kg", "body_fat_percent", "notes"]];
  for (const p of [...photos].sort((a, b) => a.taken_on.localeCompare(b.taken_on)))
    rows.push([
      exportName(p),
      p.taken_on,
      categoryName(p),
      p.body_weight_kg as never,
      p.body_fat_percent as never,
      p.notes as never,
    ]);
  return rows.map((r) => r.map((c) => csvCell(c as string | number | null)).join(",")).join("\n") + "\n";
}

export const photoInputSchema = z
  .object({
    id: z.uuid(),
    storage_path: z.string().min(1).max(300),
    category: z.enum(photoCategories),
    custom_category: z.string().trim().max(40).nullable(),
    taken_on: z.string().refine(isIsoDate, "Enter a valid date."),
    notes: z.string().trim().max(500).nullable(),
    body_weight_kg: z.number().positive().max(400).nullable(),
    body_fat_percent: z.number().min(0).max(75).nullable(),
    width_px: z.number().int().positive().max(10000),
    height_px: z.number().int().positive().max(10000),
    size_bytes: z
      .number()
      .int()
      .positive()
      .max(10 * 1024 * 1024),
  })
  .refine((v) => v.category !== "custom" || !!v.custom_category, {
    message: "Name the custom category.",
    path: ["custom_category"],
  });
export type PhotoInput = z.infer<typeof photoInputSchema>;

export const photoUpdateSchema = z
  .object({
    id: z.uuid(),
    category: z.enum(photoCategories),
    custom_category: z.string().trim().max(40).nullable(),
    taken_on: z.string().refine(isIsoDate, "Enter a valid date."),
    notes: z.string().trim().max(500).nullable(),
    body_weight_kg: z.number().positive().max(400).nullable(),
    body_fat_percent: z.number().min(0).max(75).nullable(),
  })
  .refine((v) => v.category !== "custom" || !!v.custom_category, {
    message: "Name the custom category.",
    path: ["custom_category"],
  });
