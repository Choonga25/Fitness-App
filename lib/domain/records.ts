/**
 * Personal records (PROJECT_SPEC.md §14, §15). Warm-up sets never count.
 * The estimated one-rep max uses the Epley formula and is labelled as an
 * estimate; sets over 12 reps aren't used for it because the estimate gets
 * unreliable.
 */
import type { TrackingType } from "./exercises";
import type { DraftSet } from "./workout";

export const recordTypes = [
  "max_weight",
  "best_e1rm",
  "max_reps",
  "best_set_volume",
  "longest_duration",
  "least_assistance",
] as const;
export type RecordType = (typeof recordTypes)[number];

export const recordLabels: Record<RecordType, string> = {
  max_weight: "Heaviest weight",
  best_e1rm: "Best estimated 1-rep max",
  max_reps: "Most reps",
  best_set_volume: "Best set volume",
  longest_duration: "Longest time",
  least_assistance: "Least assistance",
};

/** Lower is better only for assistance. */
export const lowerIsBetter = (t: RecordType) => t === "least_assistance";

/** Epley estimate of a one-rep max, rounded to 0.1 kg. null above 12 reps or without a weight. */
export function estimatedOneRepMax(weightKg: number | null, reps: number | null): number | null {
  if (!weightKg || !reps || reps < 1 || reps > 12) return null;
  const e = reps === 1 ? weightKg : weightKg * (1 + reps / 30);
  return Math.round(e * 10) / 10;
}

export interface RecordValue {
  type: RecordType;
  value: number;
  reps: number | null;
  weight_kg: number | null;
}

/** The values a completed set could set a record with, by how the exercise is tracked. */
export function setRecordValues(set: DraftSet, tracking: TrackingType): RecordValue[] {
  if (!set.is_completed || set.set_type === "warmup") return [];
  const out: RecordValue[] = [];
  const add = (type: RecordType, value: number | null, weight: number | null = null) => {
    if (value !== null && value > 0)
      out.push({ type, value: Math.round(value * 100) / 100, reps: set.reps, weight_kg: weight });
  };
  switch (tracking) {
    case "weight_reps":
      if (set.reps) {
        add("max_weight", set.weight_kg, set.weight_kg);
        add("best_e1rm", estimatedOneRepMax(set.weight_kg, set.reps), set.weight_kg);
        add("best_set_volume", set.weight_kg === null ? null : set.weight_kg * set.reps, set.weight_kg);
      }
      break;
    case "weighted_bodyweight":
      if (set.reps) add("max_weight", set.added_weight_kg, set.added_weight_kg);
      add("max_reps", set.reps);
      break;
    case "bodyweight_reps":
      add("max_reps", set.reps);
      break;
    case "assisted_bodyweight":
      add("max_reps", set.reps);
      // Any rep with less help counts; zero assistance would be a bodyweight rep.
      if (set.reps && set.assistance_kg !== null && set.assistance_kg > 0)
        out.push({ type: "least_assistance", value: set.assistance_kg, reps: set.reps, weight_kg: set.assistance_kg });
      break;
    case "duration":
    case "distance_duration":
      add("longest_duration", set.duration_seconds);
      break;
  }
  return out;
}

export type Bests = Partial<Record<RecordType, number>>;

const beats = (type: RecordType, value: number, best: number | undefined) =>
  best === undefined || (lowerIsBetter(type) ? value < best : value > best);

/** Best value of each type from stored records for one exercise. */
export function bestsFrom(rows: readonly { record_type: string; value: number }[]): Bests {
  const out: Bests = {};
  for (const r of rows) {
    const t = r.record_type as RecordType;
    if (!recordTypes.includes(t)) continue;
    if (beats(t, Number(r.value), out[t])) out[t] = Number(r.value);
  }
  return out;
}

export interface NewRecord extends RecordValue {
  set_id: string;
  /** False when there was nothing to beat (first time), so it isn't announced. */
  beatPrevious: boolean;
}

/**
 * The records one exercise sets in a workout: only its best set of each type
 * counts, and only if it beats the earlier best.
 */
export function workoutRecords(sets: readonly DraftSet[], tracking: TrackingType, bests: Bests): NewRecord[] {
  const top = new Map<RecordType, NewRecord>();
  for (const set of sets) {
    for (const v of setRecordValues(set, tracking)) {
      const current = top.get(v.type);
      if (current && !beats(v.type, v.value, current.value)) continue;
      if (!beats(v.type, v.value, bests[v.type])) continue;
      top.set(v.type, { ...v, set_id: set.id, beatPrevious: bests[v.type] !== undefined });
    }
  }
  return [...top.values()];
}

/** Records a just-ticked set beats, given earlier bests and anything already beaten in this workout. */
export function recordsBeatenBySet(
  set: DraftSet,
  tracking: TrackingType,
  bests: Bests,
  earlier: readonly DraftSet[],
): RecordValue[] {
  const sessionBests = { ...bests };
  for (const s of earlier) {
    if (s.id === set.id) continue;
    for (const v of setRecordValues(s, tracking))
      if (beats(v.type, v.value, sessionBests[v.type])) sessionBests[v.type] = v.value;
  }
  return setRecordValues(set, tracking).filter(
    (v) => bests[v.type] !== undefined && beats(v.type, v.value, sessionBests[v.type]),
  );
}
