"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { IsoDate } from "@/lib/domain/dates";
import type { PatternDay, ScheduledDay, SetType, SplitType, TemplateSet } from "@/lib/domain/programmes";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface TemplateExercise {
  id: string;
  exercise_id: string;
  superset_group: number | null;
  rest_seconds: number | null;
  notes: string | null;
  sets: TemplateSet[];
}

export interface Template {
  id: string;
  name: string;
  notes: string | null;
  rest_timer_enabled: boolean | null;
  exercises: TemplateExercise[];
}

export interface Programme {
  id: string;
  name: string;
  split_type: SplitType;
  is_active: boolean;
  rest_timer_enabled: boolean;
  default_rest_seconds: number;
  warmup_rest_seconds: number;
  templates: Template[];
  pattern: PatternDay[];
}

const PROGRAMME_COLUMNS = `id, name, split_type, is_active, rest_timer_enabled, default_rest_seconds, warmup_rest_seconds, created_at,
  workout_templates(id, name, notes, sort_order, rest_timer_enabled, deleted_at,
    workout_template_exercises(id, exercise_id, sort_order, superset_group, rest_seconds, notes,
      workout_template_sets(set_number, set_type, target_reps_min, target_reps_max, target_weight_kg, target_rir, target_duration_seconds))),
  programme_schedule(weekday, workout_template_id, is_rest_day)`;

type Raw = Record<string, unknown>;
const bySort = (a: Raw, b: Raw) => (a.sort_order as number) - (b.sort_order as number);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function toProgramme(raw: Raw): Programme {
  const templates = ((raw.workout_templates ?? []) as Raw[])
    .filter((t) => !t.deleted_at)
    .sort(bySort)
    .map((t) => ({
      id: t.id as string,
      name: t.name as string,
      notes: (t.notes as string | null) ?? null,
      rest_timer_enabled: (t.rest_timer_enabled as boolean | null) ?? null,
      exercises: ((t.workout_template_exercises ?? []) as Raw[]).sort(bySort).map((e) => ({
        id: e.id as string,
        exercise_id: e.exercise_id as string,
        superset_group: num(e.superset_group),
        rest_seconds: num(e.rest_seconds),
        notes: (e.notes as string | null) ?? null,
        sets: ((e.workout_template_sets ?? []) as Raw[])
          .sort((a, b) => (a.set_number as number) - (b.set_number as number))
          .map((s) => ({
            set_type: s.set_type as SetType,
            target_reps_min: num(s.target_reps_min),
            target_reps_max: num(s.target_reps_max),
            target_weight_kg: num(s.target_weight_kg),
            target_rir: num(s.target_rir),
            target_duration_seconds: num(s.target_duration_seconds),
          })),
      })),
    }));
  const ids = new Set(templates.map((t) => t.id));
  return {
    id: raw.id as string,
    name: raw.name as string,
    split_type: raw.split_type as SplitType,
    is_active: Boolean(raw.is_active),
    rest_timer_enabled: Boolean(raw.rest_timer_enabled),
    default_rest_seconds: Number(raw.default_rest_seconds),
    warmup_rest_seconds: Number(raw.warmup_rest_seconds),
    templates,
    // A pattern day whose workout was removed counts as a rest day.
    pattern: ((raw.programme_schedule ?? []) as Raw[]).map((d) => {
      const id = d.workout_template_id as string | null;
      const live = id !== null && ids.has(id);
      return {
        weekday: d.weekday as number,
        workout_template_id: live ? id : null,
        is_rest_day: !live || Boolean(d.is_rest_day),
      };
    }),
  };
}

/** Loads the owner's programmes with their workouts and weekly patterns. */
export function useProgrammes() {
  const [programmes, setProgrammes] = useState<Programme[] | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("training_programmes")
      .select(PROGRAMME_COLUMNS)
      .is("deleted_at", null)
      .order("created_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) toast.error("Couldn't load your programmes. Check your connection and refresh.");
        setProgrammes(((data ?? []) as Raw[]).map(toProgramme));
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  return { programmes, reload };
}

/** Loads the days of one week that were changed by hand. */
export function useScheduledWeek(dates: readonly IsoDate[] | null, version: number) {
  const [scheduled, setScheduled] = useState<{ key: string; rows: ScheduledDay[] } | null>(null);
  const key = dates ? `${dates[0]}|${version}` : null;

  useEffect(() => {
    if (!dates || !key) return;
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("scheduled_workouts")
      .select("id, scheduled_date, workout_template_id, is_rest_day, status, moved_from_date")
      .is("deleted_at", null)
      .gte("scheduled_date", dates[0])
      .lte("scheduled_date", dates[dates.length - 1])
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) toast.error("Couldn't load this week. Check your connection and refresh.");
        setScheduled({ key, rows: (data ?? []) as ScheduledDay[] });
      });
    return () => {
      cancelled = true;
    };
    // dates is derived from key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return scheduled && scheduled.key === key ? scheduled.rows : null;
}
