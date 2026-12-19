/**
 * Exercise library rules (PROJECT_SPEC.md §13): labels, searching and
 * filtering, and which exercises show in the owner's library.
 */
import { z } from "zod";

export const equipmentTypes = [
  "barbell",
  "dumbbell",
  "cable",
  "machine",
  "smith_machine",
  "bodyweight",
  "resistance_band",
  "kettlebell",
  "other",
] as const;
export type Equipment = (typeof equipmentTypes)[number];

export const equipmentLabels: Record<Equipment, string> = {
  barbell: "Barbell",
  dumbbell: "Dumbbell",
  cable: "Cable",
  machine: "Machine",
  smith_machine: "Smith machine",
  bodyweight: "Bodyweight",
  resistance_band: "Resistance band",
  kettlebell: "Kettlebell",
  other: "Other equipment",
};

export const trackingTypes = [
  "weight_reps",
  "bodyweight_reps",
  "weighted_bodyweight",
  "assisted_bodyweight",
  "duration",
  "distance_duration",
] as const;
export type TrackingType = (typeof trackingTypes)[number];

export const trackingTypeLabels: Record<TrackingType, { label: string; help: string }> = {
  weight_reps: { label: "Weight and reps", help: "For example 80 kg × 8." },
  bodyweight_reps: { label: "Bodyweight reps", help: "Reps only, such as push-ups." },
  weighted_bodyweight: { label: "Weighted bodyweight", help: "Added weight and reps, such as a belt dip." },
  assisted_bodyweight: { label: "Assisted bodyweight", help: "Assistance weight and reps. Less assistance is better." },
  duration: { label: "Time", help: "How long you held or did it, such as a plank." },
  distance_duration: { label: "Distance and time", help: "Such as a sled push." },
};

export interface MuscleGroup {
  id: string;
  slug: string;
  name: string;
  body_region: "upper" | "lower" | "core";
  diagram_region_ids: string[];
  sort_order: number;
}

export interface ExerciseRow {
  id: string;
  user_id: string | null;
  based_on_id: string | null;
  name: string;
  aliases: string[];
  equipment: Equipment;
  tracking_type: TrackingType;
  is_unilateral: boolean;
  instructions: string | null;
  is_archived: boolean;
  /** Muscle group ids. */
  primary: string[];
  secondary: string[];
}

/**
 * The owner's library: built-in exercises, except those they've replaced with
 * their own version, plus their own exercises. Archived ones are left out.
 */
export function libraryExercises(rows: readonly ExerciseRow[]): ExerciseRow[] {
  const replaced = new Set(rows.filter((r) => r.user_id && r.based_on_id && !r.is_archived).map((r) => r.based_on_id));
  return rows
    .filter((r) => !r.is_archived && !(r.user_id === null && replaced.has(r.id)))
    .sort((a, b) => a.name.localeCompare(b.name, "en-AU"));
}

const normalise = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export interface ExerciseFilter {
  query?: string;
  muscleId?: string | null;
  /** primary: only exercises that work the muscle as a primary mover. */
  muscleRole?: "primary" | "any";
  equipment?: Equipment | null;
}

/** Search by every word of the query across names and aliases, then filter by muscle and equipment. */
export function filterExercises(rows: readonly ExerciseRow[], filter: ExerciseFilter): ExerciseRow[] {
  const words = normalise(filter.query ?? "")
    .split(" ")
    .filter(Boolean);
  return rows.filter((r) => {
    if (filter.equipment && r.equipment !== filter.equipment) return false;
    if (filter.muscleId) {
      const hit =
        r.primary.includes(filter.muscleId) ||
        (filter.muscleRole !== "primary" && r.secondary.includes(filter.muscleId));
      if (!hit) return false;
    }
    if (words.length === 0) return true;
    const haystack = normalise([r.name, ...r.aliases].join(" "));
    return words.every((w) => haystack.includes(w));
  });
}

export const exerciseInputSchema = z
  .object({
    name: z.string().trim().min(1, "Give the exercise a name.").max(120, "Keep the name under 120 characters."),
    equipment: z.enum(equipmentTypes),
    tracking_type: z.enum(trackingTypes),
    is_unilateral: z.boolean(),
    primary: z.array(z.uuid()).min(1, "Choose at least one primary muscle.").max(6),
    secondary: z.array(z.uuid()).max(8),
    instructions: z
      .string()
      .trim()
      .max(2000, "Keep the notes under 2,000 characters.")
      .transform((s) => s || null)
      .nullable(),
  })
  .refine((v) => !v.secondary.some((id) => v.primary.includes(id)), {
    message: "A muscle can be primary or secondary, not both.",
    path: ["secondary"],
  });
export type ExerciseInput = z.input<typeof exerciseInputSchema>;
