"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { IsoDate } from "@/lib/domain/dates";
import type { TrackingType } from "@/lib/domain/exercises";
import type { SetType } from "@/lib/domain/programmes";
import type { LoggedExercise, LoggedSet } from "@/lib/domain/training-analytics";
import type { DraftExercise } from "@/lib/domain/workout";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Raw = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const SET_COLUMNS =
  "id, set_number, set_type, reps, weight_kg, added_weight_kg, assistance_kg, duration_seconds, distance_m, rir, rpe, rest_seconds, is_completed, completed_at, notes, deleted_at";

function toSet(x: Raw): LoggedSet {
  return {
    set_type: x.set_type as SetType,
    reps: num(x.reps),
    weight_kg: num(x.weight_kg),
    added_weight_kg: num(x.added_weight_kg),
    assistance_kg: num(x.assistance_kg),
    duration_seconds: num(x.duration_seconds),
    distance_m: num(x.distance_m),
    is_completed: Boolean(x.is_completed),
  };
}

const live = (rows: unknown) => ((rows ?? []) as Raw[]).filter((r) => !r.deleted_at);
const bySetNumber = (a: Raw, b: Raw) => (a.set_number as number) - (b.set_number as number);

export interface HistorySession {
  id: string;
  name: string;
  session_date: IsoDate;
  started_at: string;
  duration_seconds: number | null;
  notes: string | null;
  exercises: DraftExercise[];
}

function toHistorySession(s: Raw): HistorySession {
  return {
    id: s.id as string,
    name: s.name as string,
    session_date: s.session_date as IsoDate,
    started_at: s.started_at as string,
    duration_seconds: num(s.duration_seconds),
    notes: (s.notes as string | null) ?? null,
    exercises: live(s.workout_exercises)
      .sort((a, b) => (a.sort_order as number) - (b.sort_order as number))
      .map((e) => ({
        id: e.id as string,
        exercise_id: e.exercise_id as string,
        exercise_name: e.exercise_name as string,
        tracking_type: e.tracking_type as TrackingType,
        superset_group: num(e.superset_group),
        notes: (e.notes as string | null) ?? null,
        sets: live(e.workout_sets)
          .sort(bySetNumber)
          .map((x) => ({
            ...toSet(x),
            id: x.id as string,
            rir: num(x.rir),
            rpe: num(x.rpe),
            rest_seconds: num(x.rest_seconds),
            completed_at: (x.completed_at as string | null) ?? null,
            notes: (x.notes as string | null) ?? null,
          })),
      })),
  };
}

const SESSION_COLUMNS = `id, name, session_date, started_at, duration_seconds, notes,
  workout_exercises(id, exercise_id, exercise_name, tracking_type, sort_order, superset_group, notes, deleted_at,
    workout_sets(${SET_COLUMNS}))`;

/** Finished workouts, newest first (§14). */
export function useWorkoutHistory(limit: number, version: number) {
  const [state, setState] = useState<{ key: string; sessions: HistorySession[]; more: boolean } | null>(null);
  const key = `${limit}|${version}`;
  useEffect(() => {
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("workout_sessions")
      .select(SESSION_COLUMNS)
      .eq("status", "completed")
      .is("deleted_at", null)
      .order("started_at", { ascending: false })
      .limit(limit + 1)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) toast.error("Couldn't load your workout history. Check your connection and refresh.");
        const rows = ((data ?? []) as Raw[]).map(toHistorySession);
        setState({ key, sessions: rows.slice(0, limit), more: rows.length > limit });
      });
    return () => {
      cancelled = true;
    };
  }, [key, limit]);
  return state?.key === key ? state : null;
}

/** Finished workouts in a date range, for the weekly summary (§15). */
export function useSessionsBetween(from: IsoDate | null, to: IsoDate | null, version: number) {
  const [state, setState] = useState<{ key: string; sessions: HistorySession[] } | null>(null);
  const key = from && to ? `${from}|${to}|${version}` : null;
  useEffect(() => {
    if (!key || !from || !to) return;
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("workout_sessions")
      .select(SESSION_COLUMNS)
      .eq("status", "completed")
      .is("deleted_at", null)
      .gte("session_date", from)
      .lte("session_date", to)
      .then(({ data }) => {
        if (cancelled) return;
        setState({ key, sessions: ((data ?? []) as Raw[]).map(toHistorySession) });
      });
    return () => {
      cancelled = true;
    };
  }, [key, from, to]);
  return state?.key === key ? state.sessions : null;
}

export function loggedExercises(sessions: readonly HistorySession[]): LoggedExercise[] {
  return sessions.flatMap((s) =>
    s.exercises.map((e) => ({
      session_id: s.id,
      session_date: s.session_date,
      started_at: s.started_at,
      exercise_id: e.exercise_id,
      tracking_type: e.tracking_type,
      sets: e.sets,
    })),
  );
}

export interface ExerciseOption {
  exercise_id: string;
  name: string;
  tracking_type: TrackingType;
}

/** Exercises with at least one finished workout, newest name and tracking type for each. */
export function useLoggedExerciseOptions(version: number) {
  const [options, setOptions] = useState<{ key: number; rows: ExerciseOption[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("workout_exercises")
      .select("exercise_id, exercise_name, tracking_type, workout_sessions!inner(status, started_at, deleted_at)")
      .eq("workout_sessions.status", "completed")
      .is("workout_sessions.deleted_at", null)
      .is("deleted_at", null)
      .limit(5000)
      .then(({ data }) => {
        if (cancelled) return;
        const rows = ((data ?? []) as Raw[]).sort((a, b) =>
          String((b.workout_sessions as Raw).started_at).localeCompare(String((a.workout_sessions as Raw).started_at)),
        );
        const seen = new Map<string, ExerciseOption>();
        for (const r of rows)
          if (!seen.has(r.exercise_id as string))
            seen.set(r.exercise_id as string, {
              exercise_id: r.exercise_id as string,
              name: r.exercise_name as string,
              tracking_type: r.tracking_type as TrackingType,
            });
        setOptions({
          key: version,
          rows: [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "en-AU")),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [version]);
  return options?.key === version ? options.rows : null;
}

export interface StoredRecord {
  record_type: string;
  value: number;
  reps: number | null;
  weight_kg: number | null;
  achieved_at: string;
}

/** Every logged session of one exercise, plus its stored personal records (§15). */
export function useExerciseHistory(exerciseId: string | null) {
  const [state, setState] = useState<{ id: string; rows: LoggedExercise[]; records: StoredRecord[] } | null>(null);
  useEffect(() => {
    if (!exerciseId) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from("workout_exercises")
        .select(
          `exercise_id, tracking_type, workout_session_id, workout_sessions!inner(session_date, started_at, status, deleted_at), workout_sets(${SET_COLUMNS})`,
        )
        .eq("exercise_id", exerciseId)
        .eq("workout_sessions.status", "completed")
        .is("workout_sessions.deleted_at", null)
        .is("deleted_at", null)
        .limit(5000),
      supabase
        .from("personal_records")
        .select("record_type, value, reps, weight_kg, achieved_at, workout_sets(deleted_at)")
        .eq("exercise_id", exerciseId)
        .order("achieved_at", { ascending: false }),
    ]).then(([rows, records]) => {
      if (cancelled) return;
      if (rows.error) toast.error("Couldn't load this exercise's history. Check your connection and refresh.");
      setState({
        id: exerciseId,
        rows: ((rows.data ?? []) as Raw[]).map((r) => ({
          session_id: r.workout_session_id as string,
          session_date: (r.workout_sessions as Raw).session_date as IsoDate,
          started_at: (r.workout_sessions as Raw).started_at as string,
          exercise_id: r.exercise_id as string,
          tracking_type: r.tracking_type as TrackingType,
          sets: live(r.workout_sets).sort(bySetNumber).map(toSet),
        })),
        records: ((records.data ?? []) as Raw[]).map((r) => ({
          record_type: r.record_type as string,
          value: Number(r.value),
          reps: num(r.reps),
          weight_kg: num(r.weight_kg),
          achieved_at: r.achieved_at as string,
        })),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [exerciseId]);
  return state && state.id === exerciseId ? state : null;
}

export interface SetOwner {
  exercise: string;
  exercise_id: string;
  tracking: TrackingType;
}

export interface BeatenRecord {
  exercise: string;
  tracking: TrackingType;
  type: string;
  value: number;
}

/**
 * Records set by the given sets that beat an earlier record, matching what the
 * workout summary announces. A first-ever value for an exercise is stored as a
 * record but isn't shown as beating anything.
 */
export async function recordsBeatenBy(sets: ReadonlyMap<string, SetOwner>): Promise<BeatenRecord[]> {
  if (!sets.size) return [];
  const exerciseIds = [...new Set([...sets.values()].map((s) => s.exercise_id))];
  const { data } = await getSupabaseBrowserClient()
    .from("personal_records")
    .select("workout_set_id, exercise_id, record_type, value, achieved_at")
    .in("exercise_id", exerciseIds)
    .limit(5000);
  const rows = (data ?? []) as {
    workout_set_id: string;
    exercise_id: string;
    record_type: string;
    value: number;
    achieved_at: string;
  }[];
  return rows
    .filter(
      (r) =>
        sets.has(r.workout_set_id) &&
        rows.some(
          (e) => e.exercise_id === r.exercise_id && e.record_type === r.record_type && e.achieved_at < r.achieved_at,
        ),
    )
    .map((r) => ({
      exercise: sets.get(r.workout_set_id)!.exercise,
      tracking: sets.get(r.workout_set_id)!.tracking,
      type: r.record_type,
      value: Number(r.value),
    }))
    .sort((a, b) => a.exercise.localeCompare(b.exercise, "en-AU"));
}
