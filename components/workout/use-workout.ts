"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { discardWorkout, saveWorkout } from "@/app/(app)/training/actions";
import type { SetType } from "@/lib/domain/programmes";
import { bestsFrom, type Bests } from "@/lib/domain/records";
import type { DraftExercise, PreviousSet, WorkoutDraft } from "@/lib/domain/workout";
import { loadDraft, markSynced, removeDraft, saveDraft } from "@/lib/offline/workout-drafts";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const SYNC_DELAY_MS = 3000;

export type SyncState = "saved" | "saving" | "on-device";

async function currentUserId(): Promise<string | null> {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  return data.session?.user.id ?? null;
}

type Raw = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Turns an unfinished workout saved on the server back into a draft (resume on another device). */
function draftFromServer(s: Raw): WorkoutDraft {
  const snapshot = (s.template_snapshot ?? {}) as Raw;
  const exerciseRest = (snapshot.exercise_rest ?? {}) as Record<string, number | null>;
  return {
    rest_timer: (snapshot.rest_timer as WorkoutDraft["rest_timer"]) ?? undefined,
    rest_until: (snapshot.rest_until as string | null) ?? null,
    rest_total: num(snapshot.rest_total),
    id: s.id as string,
    name: s.name as string,
    session_date: s.session_date as string,
    programme_id: (s.programme_id as string | null) ?? null,
    workout_template_id: (s.workout_template_id as string | null) ?? null,
    started_at: s.started_at as string,
    notes: (s.notes as string | null) ?? null,
    updated_at: s.updated_at as string,
    exercises: ((s.workout_exercises ?? []) as Raw[])
      .filter((e) => !e.deleted_at)
      .sort((a, b) => (a.sort_order as number) - (b.sort_order as number))
      .map((e): DraftExercise => ({
        id: e.id as string,
        exercise_id: e.exercise_id as string,
        exercise_name: e.exercise_name as string,
        rest_seconds: num(exerciseRest[e.id as string]),
        tracking_type: e.tracking_type as DraftExercise["tracking_type"],
        superset_group: num(e.superset_group),
        notes: (e.notes as string | null) ?? null,
        sets: ((e.workout_sets ?? []) as Raw[])
          .filter((x) => !x.deleted_at)
          .sort((a, b) => (a.set_number as number) - (b.set_number as number))
          .map((x) => ({
            id: x.id as string,
            set_type: x.set_type as SetType,
            reps: num(x.reps),
            weight_kg: num(x.weight_kg),
            added_weight_kg: num(x.added_weight_kg),
            assistance_kg: num(x.assistance_kg),
            duration_seconds: num(x.duration_seconds),
            distance_m: num(x.distance_m),
            rir: num(x.rir),
            rpe: num(x.rpe),
            rest_seconds: num(x.rest_seconds),
            is_completed: Boolean(x.is_completed),
            completed_at: (x.completed_at as string | null) ?? null,
            notes: (x.notes as string | null) ?? null,
          })),
      })),
  };
}

const SET_COLUMNS =
  "id, set_number, set_type, reps, weight_kg, added_weight_kg, assistance_kg, duration_seconds, distance_m, rir, rpe, rest_seconds, is_completed, completed_at, notes, deleted_at";

async function latestServerDraft(): Promise<WorkoutDraft | null> {
  const { data } = await getSupabaseBrowserClient()
    .from("workout_sessions")
    .select(
      `id, name, session_date, programme_id, workout_template_id, started_at, notes, updated_at, template_snapshot,
       workout_exercises(id, exercise_id, exercise_name, tracking_type, sort_order, superset_group, notes, deleted_at,
         workout_sets(${SET_COLUMNS}))`,
    )
    .eq("status", "in_progress")
    .is("deleted_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? draftFromServer(data as Raw) : null;
}

/** Finds an unfinished workout: the one on this device, or one saved from another device if that's newer. */
export async function findUnfinishedWorkout(): Promise<WorkoutDraft | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const [stored, server] = await Promise.all([loadDraft(userId), latestServerDraft().catch(() => null)]);
  if (stored && (!server || stored.draft.updated_at >= server.updated_at)) return stored.draft;
  return server;
}

/** Saves a new workout on the device; the logger page picks it up. */
export async function beginWorkout(draft: WorkoutDraft): Promise<boolean> {
  const userId = await currentUserId();
  if (!userId) return false;
  await saveDraft({ id: draft.id, user_id: userId, draft, synced_at: null });
  return true;
}

/**
 * The workout being logged. Every change is written to the device straight
 * away and sent to the account a few seconds later, so closing the tab or
 * losing signal never loses a set (§14).
 */
export function useWorkout() {
  const [state, setState] = useState<{ loading: boolean; draft: WorkoutDraft | null; userId: string | null }>({
    loading: true,
    draft: null,
    userId: null,
  });
  const [sync, setSync] = useState<SyncState>("saved");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<WorkoutDraft | null>(null);

  const push = useCallback(async () => {
    const draft = latest.current;
    if (!draft) return;
    setSync("saving");
    const res = await saveWorkout(draft).catch(() => ({ ok: false as const, error: "offline" }));
    if (res.ok) {
      await markSynced(draft.id, draft.updated_at);
      if (latest.current?.updated_at === draft.updated_at) setSync("saved");
    } else {
      setSync("on-device");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const userId = await currentUserId();
      const draft = userId ? await findUnfinishedWorkout() : null;
      if (cancelled) return;
      if (draft && userId) await saveDraft({ id: draft.id, user_id: userId, draft, synced_at: null });
      latest.current = draft;
      setState({ loading: false, draft, userId });
      if (draft) void push();
    })();
    const online = () => void push();
    window.addEventListener("online", online);
    return () => {
      cancelled = true;
      window.removeEventListener("online", online);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [push]);

  const update = useCallback(
    (change: (draft: WorkoutDraft) => WorkoutDraft) => {
      setState((s) => {
        if (!s.draft || !s.userId) return s;
        const next = { ...change(s.draft), updated_at: new Date().toISOString() };
        latest.current = next;
        void saveDraft({ id: next.id, user_id: s.userId, draft: next, synced_at: null });
        return { ...s, draft: next };
      });
      setSync("on-device");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void push(), SYNC_DELAY_MS);
    },
    [push],
  );

  /** Saves the finished workout, leaving out sets that weren't ticked. */
  const finish = useCallback(async (end: Date) => {
    const draft = latest.current;
    if (!draft) return { ok: false as const, error: "There's no workout to finish." };
    if (timer.current) clearTimeout(timer.current);
    const done: WorkoutDraft = {
      ...draft,
      exercises: draft.exercises
        .map((e) => ({ ...e, sets: e.sets.filter((s) => s.is_completed) }))
        .filter((e) => e.sets.length > 0),
    };
    const res = await saveWorkout(done, { endedAt: end.toISOString() }).catch(() => ({
      ok: false as const,
      error: "You're offline. The workout is saved on this device; finish again when you have signal.",
    }));
    if (res.ok) {
      await removeDraft(draft.id);
      latest.current = null;
      setState((st) => ({ ...st, draft: null }));
      setSync("saved");
    }
    return res.ok ? { ok: true as const, draft: done } : res;
  }, []);

  const discard = useCallback(async () => {
    const draft = latest.current;
    if (!draft) return;
    if (timer.current) clearTimeout(timer.current);
    await discardWorkout(draft.id).catch(() => null);
    await removeDraft(draft.id);
    latest.current = null;
    setState((s) => ({ ...s, draft: null }));
  }, []);

  return { ...state, sync, update, finish, discard };
}

/**
 * The previous comparable session for each exercise: the sets of the most
 * recent finished workout that included it (§14).
 */
export function usePreviousSets(exerciseIds: readonly string[], currentSessionId: string | null) {
  const [previous, setPrevious] = useState<Map<string, PreviousSet[]>>(new Map());
  const key = [...new Set(exerciseIds)].sort().join(",");

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("workout_exercises")
      .select(
        "exercise_id, workout_session_id, workout_sessions!inner(status, started_at, deleted_at), workout_sets(set_number, set_type, reps, weight_kg, added_weight_kg, assistance_kg, duration_seconds, distance_m, is_completed, deleted_at)",
      )
      .in("exercise_id", key.split(","))
      .eq("workout_sessions.status", "completed")
      .is("workout_sessions.deleted_at", null)
      .is("deleted_at", null)
      .limit(500)
      .then(({ data }) => {
        if (cancelled || !data) return;
        const rows = (data as Raw[])
          .filter((r) => r.workout_session_id !== currentSessionId)
          .sort((a, b) =>
            String((b.workout_sessions as Raw).started_at).localeCompare(
              String((a.workout_sessions as Raw).started_at),
            ),
          );
        const map = new Map<string, PreviousSet[]>();
        for (const r of rows) {
          const id = r.exercise_id as string;
          if (map.has(id)) continue;
          map.set(
            id,
            ((r.workout_sets ?? []) as Raw[])
              .filter((s) => !s.deleted_at && s.is_completed)
              .sort((a, b) => (a.set_number as number) - (b.set_number as number))
              .map((s) => ({
                set_type: s.set_type as SetType,
                reps: num(s.reps),
                weight_kg: num(s.weight_kg),
                added_weight_kg: num(s.added_weight_kg),
                assistance_kg: num(s.assistance_kg),
                duration_seconds: num(s.duration_seconds),
                distance_m: num(s.distance_m),
              })),
          );
        }
        setPrevious(map);
      });
    return () => {
      cancelled = true;
    };
  }, [key, currentSessionId]);

  return previous;
}

/** Earlier personal records for each exercise, to spot new ones while training (§14). */
export function useBests(exerciseIds: readonly string[]) {
  const [bests, setBests] = useState<Map<string, Bests>>(new Map());
  const key = [...new Set(exerciseIds)].sort().join(",");
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("personal_records")
      .select("exercise_id, record_type, value")
      .in("exercise_id", key.split(","))
      .limit(2000)
      .then(({ data }) => {
        if (cancelled || !data) return;
        const grouped = new Map<string, { record_type: string; value: number }[]>();
        for (const r of data as { exercise_id: string; record_type: string; value: number }[])
          grouped.set(r.exercise_id, [...(grouped.get(r.exercise_id) ?? []), r]);
        setBests(new Map([...grouped].map(([id, rows]) => [id, bestsFrom(rows)])));
      });
    return () => {
      cancelled = true;
    };
  }, [key]);
  return bests;
}
