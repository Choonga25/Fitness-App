"use server";

import { z } from "zod";
import { isIsoDate } from "@/lib/domain/dates";
import { EXERCISE_COLUMNS, toExerciseRow } from "@/lib/domain/exercises";
import {
  exerciseFinder,
  presets,
  programmeSettingsSchema,
  programmeStart,
  splitTypes,
  templateInputSchema,
} from "@/lib/domain/programmes";
import { recordTypes } from "@/lib/domain/records";
import { workoutDraftSchema } from "@/lib/domain/workout";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type TrainingResult = { ok: true; id: string } | { ok: false; error: string };

const fail = (error: string): TrainingResult => ({ ok: false, error });
const expired = "Your session has expired, or that item isn't yours.";

async function signedIn() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

const newProgrammeSchema = z.object({
  name: z.string().trim().min(1, "Give the programme a name.").max(120),
  split_type: z.enum(splitTypes),
  suggested: z.boolean(),
  activate: z.boolean(),
});

/**
 * Creates a programme from a split preset (§12). The owner chooses whether
 * the workouts start with suggested exercises or empty.
 */
export async function createProgramme(raw: unknown): Promise<TrainingResult> {
  const parsed = newProgrammeSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details entered.");
  const v = parsed.data;
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);

  let rows: ReturnType<typeof toExerciseRow>[] = [];
  if (v.suggested) {
    const names = [...new Set(presets[v.split_type].days.flatMap((d) => d.exercises))];
    const { data: builtIns, error } = await supabase
      .from("exercises")
      .select(EXERCISE_COLUMNS)
      .is("user_id", null)
      .in("name", names);
    if (error) return fail("Couldn't load the suggested exercises. Try again.");
    const ids = (builtIns ?? []).map((r) => r.id as string);
    const { data: copies } = await supabase
      .from("exercises")
      .select(EXERCISE_COLUMNS)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .in("based_on_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    rows = [...(builtIns ?? []), ...(copies ?? [])].map((r) => toExerciseRow(r as Record<string, unknown>));
  }
  const start = programmeStart(v.split_type, v.suggested, exerciseFinder(rows));

  const { data, error } = await supabase.rpc("create_programme", {
    p_name: v.name,
    p_split_type: v.split_type,
    p_days: start.days,
    p_week: start.week,
    p_activate: v.activate,
  });
  if (error) return fail(error.code === "42501" ? expired : "Couldn't create the programme. Try again.");
  return { ok: true, id: data as string };
}

/** Changes a programme's name and rest timer settings, including turning the rest timer off (N/A). */
export async function updateProgramme(id: string, raw: unknown): Promise<TrainingResult> {
  const parsed = programmeSettingsSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details entered.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { data, error } = await supabase
    .from("training_programmes")
    .update(parsed.data)
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) return fail("Couldn't save the programme. Try again.");
  return { ok: true, id };
}

export async function activateProgramme(id: string): Promise<TrainingResult> {
  const { supabase } = await signedIn();
  const { error } = await supabase.rpc("activate_programme", { p_id: id });
  if (error) return fail(error.code === "42501" ? expired : "Couldn't make that programme active. Try again.");
  return { ok: true, id };
}

export async function duplicateProgramme(id: string, name: string): Promise<TrainingResult> {
  const clean = name.trim().slice(0, 120);
  if (!clean) return fail("Give the copy a name.");
  const { supabase } = await signedIn();
  const { data, error } = await supabase.rpc("duplicate_programme", { p_id: id, p_name: clean });
  if (error) return fail(error.code === "42501" ? expired : "Couldn't copy the programme. Try again.");
  return { ok: true, id: data as string };
}

/** Removes a programme. Logged workouts keep their own copies, so history is unchanged. */
export async function removeProgramme(id: string): Promise<TrainingResult> {
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { data, error } = await supabase
    .from("training_programmes")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) return fail("Couldn't remove the programme. Try again.");
  return { ok: true, id };
}

/** Saves a workout with its exercises, order, sets, rest and supersets. */
export async function saveTemplate(
  programmeId: string,
  raw: unknown,
  templateId: string | null = null,
): Promise<TrainingResult> {
  const parsed = templateInputSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details entered.");
  const v = parsed.data;
  const { supabase } = await signedIn();
  const { data, error } = await supabase.rpc("save_workout_template", {
    p_programme_id: programmeId,
    p_name: v.name,
    p_notes: v.notes,
    p_rest_timer_enabled: v.rest_timer_enabled,
    p_exercises: v.exercises,
    p_template_id: templateId,
  });
  if (error) return fail(error.code === "42501" ? expired : "Couldn't save the workout. Try again.");
  return { ok: true, id: data as string };
}

export async function duplicateTemplate(id: string): Promise<TrainingResult> {
  const { supabase } = await signedIn();
  const { data, error } = await supabase.rpc("duplicate_workout_template", { p_id: id });
  if (error) return fail(error.code === "42501" ? expired : "Couldn't copy the workout. Try again.");
  return { ok: true, id: data as string };
}

/** Removes a workout. Days in the weekly pattern that used it become rest days. */
export async function removeTemplate(id: string): Promise<TrainingResult> {
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { data, error } = await supabase
    .from("workout_templates")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) return fail("Couldn't remove the workout. Try again.");
  await supabase
    .from("programme_schedule")
    .update({ workout_template_id: null, is_rest_day: true })
    .eq("workout_template_id", id);
  return { ok: true, id };
}

const patternSchema = z.object({
  weekday: z.number().int().min(1).max(7),
  templateId: z.uuid().nullable(),
});

/** Sets which workout a weekday gets in the programme's weekly pattern (null = rest day). */
export async function setPatternDay(programmeId: string, raw: unknown): Promise<TrainingResult> {
  const parsed = patternSchema.safeParse(raw);
  if (!parsed.success) return fail("Check the day chosen.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { data, error } = await supabase
    .from("programme_schedule")
    .upsert(
      {
        programme_id: programmeId,
        weekday: parsed.data.weekday,
        workout_template_id: parsed.data.templateId,
        is_rest_day: parsed.data.templateId === null,
      },
      { onConflict: "programme_id,weekday" },
    )
    .select("id")
    .single();
  if (error || !data) return fail("Couldn't change that day. Try again.");
  return { ok: true, id: data.id as string };
}

const weekDaySchema = z.object({
  date: z.string().refine(isIsoDate, "Check the date."),
  templateId: z.uuid().nullable(),
  rest: z.boolean(),
  movedFrom: z.string().refine(isIsoDate).nullable(),
});

/**
 * Changes days of one week only (move, rest day, another workout). The
 * programme's weekly pattern is unchanged.
 */
export async function setWeekDays(programmeId: string | null, raw: unknown): Promise<TrainingResult> {
  const parsed = z.array(weekDaySchema).min(1).max(7).safeParse(raw);
  if (!parsed.success) return fail("Check the days chosen.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { error } = await supabase.from("scheduled_workouts").upsert(
    parsed.data.map((d) => ({
      user_id: userId,
      scheduled_date: d.date,
      programme_id: programmeId,
      workout_template_id: d.rest ? null : d.templateId,
      is_rest_day: d.rest || d.templateId === null,
      moved_from_date: d.movedFrom,
      status: "planned",
      deleted_at: null,
    })),
    { onConflict: "user_id,scheduled_date" },
  );
  if (error) return fail("Couldn't change the week. Try again.");
  return { ok: true, id: parsed.data[0].date };
}

/** Puts a day back to what the programme's weekly pattern says. */
export async function resetWeekDay(date: string): Promise<TrainingResult> {
  if (!isIsoDate(date)) return fail("Check the date.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { error } = await supabase
    .from("scheduled_workouts")
    .delete()
    .eq("user_id", userId)
    .eq("scheduled_date", date)
    .eq("status", "planned");
  if (error) return fail("Couldn't reset that day. Try again.");
  return { ok: true, id: date };
}

/**
 * Saves the workout being logged, from the device's draft. Called every few
 * seconds while training and once more when it's finished (§14).
 */
export async function saveWorkout(raw: unknown, finish: { endedAt: string } | null = null): Promise<TrainingResult> {
  const parsed = workoutDraftSchema.safeParse(raw);
  if (!parsed.success) return fail("Some of the workout details aren't valid. Check the numbers entered.");
  const { supabase } = await signedIn();
  const { data, error } = await supabase.rpc("save_workout_session", {
    p_draft: parsed.data,
    p_status: finish ? "completed" : "in_progress",
    p_ended_at: finish?.endedAt ?? null,
  });
  if (error) return fail(error.code === "42501" ? expired : "Couldn't save the workout to your account yet.");
  return { ok: true, id: data as string };
}

/** Throws away an unfinished workout. It's kept as abandoned, not deleted, so nothing is lost by mistake. */
export async function discardWorkout(id: string): Promise<TrainingResult> {
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { error } = await supabase
    .from("workout_sessions")
    .update({ status: "abandoned", deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("status", "in_progress");
  if (error) return fail("Couldn't discard the workout. Try again.");
  return { ok: true, id };
}

const recordSchema = z.object({
  exercise_id: z.uuid(),
  workout_set_id: z.uuid(),
  record_type: z.enum(recordTypes),
  value: z.number().min(0).max(100000),
  reps: z.number().int().min(0).max(1000).nullable(),
  weight_kg: z.number().min(0).max(1000).nullable(),
  achieved_at: z.string(),
});

/** Stores the personal records a finished workout set (§14). */
export async function savePersonalRecords(raw: unknown): Promise<TrainingResult> {
  const parsed = z.array(recordSchema).max(500).safeParse(raw);
  if (!parsed.success) return fail("Couldn't save the personal records.");
  if (parsed.data.length === 0) return { ok: true, id: "" };
  const { supabase } = await signedIn();
  const { error } = await supabase
    .from("personal_records")
    .upsert(parsed.data, { onConflict: "workout_set_id,record_type" });
  if (error) return fail("Couldn't save the personal records.");
  return { ok: true, id: "" };
}

/**
 * Removes a finished workout from history, with the personal records it set
 * (§14). It's kept as deleted rather than erased, and a planned day it
 * completed goes back to planned.
 */
export async function removeWorkout(id: string): Promise<TrainingResult> {
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { data, error } = await supabase
    .from("workout_sessions")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id, scheduled_workout_id, workout_exercises(workout_sets(id))")
    .maybeSingle();
  if (error || !data) return fail("Couldn't remove the workout. Try again.");
  const setIds = ((data.workout_exercises ?? []) as { workout_sets: { id: string }[] }[]).flatMap((e) =>
    e.workout_sets.map((s) => s.id),
  );
  if (setIds.length) await supabase.from("personal_records").delete().in("workout_set_id", setIds);
  // The planned day it completed goes back to planned.
  if (data.scheduled_workout_id)
    await supabase
      .from("scheduled_workouts")
      .update({ status: "planned" })
      .eq("id", data.scheduled_workout_id)
      .eq("status", "completed");
  return { ok: true, id };
}
