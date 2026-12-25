"use server";

import { z } from "zod";
import { isIsoDate } from "@/lib/domain/dates";
import { medicationStatuses, reviewReasons } from "@/lib/domain/medication";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type DiaryResult = { ok: true; id?: string } | { ok: false; error: string };

const expired = { ok: false as const, error: "Your session has expired. Sign in again." };

async function session() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

const name = z.string().trim().min(1, "Enter the medication name.").max(120);
const mg = z.number().min(0).max(100000).nullable();
const ml = z.number().min(0).max(1000).nullable();
const conc = z.number().positive().max(100000).nullable();
const notes = z.string().trim().max(2000).nullable();
const instant = z.iso.datetime({ offset: true });

const scheduleSchema = z
  .object({
    medicationName: name,
    concentrationMgPerMl: conc,
    plannedDoseMg: mg,
    plannedVolumeMl: ml,
    intervalDays: z.number().int().min(1).max(365).nullable(),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7).nullable(),
    timeOfDay: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    startDate: z.string().refine(isIsoDate, "Choose a start date."),
    endDate: z.string().refine(isIsoDate).nullable(),
    reminderEnabled: z.boolean().default(false),
    reminderMinutesBefore: z.number().int().min(0).max(10080).nullable().default(null),
    notes,
  })
  .refine((v) => v.intervalDays !== null || (v.weekdays?.length ?? 0) > 0, "Choose how often it repeats.")
  .refine((v) => !v.endDate || v.endDate >= v.startDate, "The end date is before the start date.");
export type ScheduleInput = z.input<typeof scheduleSchema>;

/** Adds or updates a schedule you entered from your clinician (§21). */
export async function saveSchedule(id: string | null, input: ScheduleInput): Promise<DiaryResult> {
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the schedule." };
  if (id !== null && !z.uuid().safeParse(id).success) return { ok: false, error: "That schedule wasn't found." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const row = {
    medication_name: v.medicationName,
    concentration_mg_per_ml: v.concentrationMgPerMl,
    planned_dose_mg: v.plannedDoseMg,
    planned_volume_ml: v.plannedVolumeMl,
    interval_days: v.intervalDays,
    weekdays: v.intervalDays ? null : [...new Set(v.weekdays)].sort(),
    time_of_day: v.timeOfDay,
    start_date: v.startDate,
    end_date: v.endDate,
    reminder_enabled: v.reminderEnabled,
    reminder_minutes_before: v.reminderEnabled ? (v.reminderMinutesBefore ?? 0) : null,
    notes: v.notes || null,
  };
  if (id) {
    const { data, error } = await supabase.from("medication_schedules").update(row).eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: "Couldn't save the schedule. Try again." };
    return { ok: true, id };
  }
  const { data, error } = await supabase.from("medication_schedules").insert(row).select("id").single();
  if (error || !data) return { ok: false, error: "Couldn't save the schedule. Try again." };
  return { ok: true, id: data.id as string };
}

/** Pauses or resumes a schedule. Past records are kept. */
export async function setScheduleActive(id: string, active: boolean): Promise<DiaryResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "That schedule wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("medication_schedules")
    .update({ is_active: active })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't update the schedule." };
  return { ok: true };
}

/** Removes a schedule. Records already made from it are kept. */
export async function deleteSchedule(id: string): Promise<DiaryResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "That schedule wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("medication_schedules")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't remove the schedule." };
  return { ok: true };
}

const entrySchema = z
  .object({
    scheduleId: z.uuid().nullable(),
    medicationName: name,
    status: z.enum(medicationStatuses),
    scheduledAt: instant.nullable(),
    actualAt: instant.nullable(),
    rescheduledTo: instant.nullable(),
    doseMg: mg,
    volumeMl: ml,
    concentrationMgPerMl: conc,
    injectionSite: z.string().trim().max(80).nullable(),
    notes,
  })
  .refine((v) => v.status !== "completed" || v.actualAt, "Enter when it was taken.")
  .refine((v) => v.status !== "rescheduled" || v.rescheduledTo, "Choose the new date and time.")
  .refine((v) => v.scheduledAt || v.actualAt, "Enter a date and time.");
export type EntryInput = z.input<typeof entrySchema>;

/**
 * Saves a diary record (§21). Records are checked against the schedule and
 * flagged for review when the numbers don't agree; nothing is changed for you.
 * Rescheduling keeps the original record and adds a new scheduled one.
 */
export async function saveEntry(id: string | null, input: EntryInput): Promise<DiaryResult> {
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the record." };
  if (id !== null && !z.uuid().safeParse(id).success) return { ok: false, error: "That record wasn't found." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;

  let schedule = null;
  if (v.scheduleId) {
    const { data } = await supabase
      .from("medication_schedules")
      .select("planned_dose_mg, planned_volume_ml, concentration_mg_per_ml")
      .eq("id", v.scheduleId)
      .maybeSingle();
    if (!data) return { ok: false, error: "That schedule wasn't found." };
    const num = (x: unknown) => (x === null || x === undefined ? null : Number(x));
    schedule = {
      plannedDoseMg: num(data.planned_dose_mg),
      plannedVolumeMl: num(data.planned_volume_ml),
      concentrationMgPerMl: num(data.concentration_mg_per_ml),
    };
  }
  const reasons = reviewReasons(v, schedule);
  const completed = v.status === "completed";
  const row = {
    schedule_id: v.scheduleId,
    medication_name: v.medicationName,
    status: v.status,
    scheduled_at: v.scheduledAt,
    actual_at: completed ? v.actualAt : null,
    rescheduled_to: v.status === "rescheduled" ? v.rescheduledTo : null,
    // Amounts are only recorded for what was actually taken, or planned on a scheduled record.
    dose_mg: completed || v.status === "scheduled" ? v.doseMg : null,
    volume_ml: completed || v.status === "scheduled" ? v.volumeMl : null,
    concentration_mg_per_ml: completed || v.status === "scheduled" ? v.concentrationMgPerMl : null,
    injection_site: completed ? v.injectionSite || null : null,
    needs_review: reasons.length > 0,
    review_reason: reasons.length ? reasons.join(" ") : null,
    notes: v.notes || null,
  };

  let savedId = id;
  if (id) {
    const { data, error } = await supabase.from("medication_entries").update(row).eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: "Couldn't save the record. Try again." };
  } else {
    const { data, error } = await supabase.from("medication_entries").insert(row).select("id").single();
    if (error || !data) return { ok: false, error: "Couldn't save the record. Try again." };
    savedId = data.id as string;
  }

  if (v.status === "rescheduled" && v.rescheduledTo) {
    const { data: existing } = await supabase
      .from("medication_entries")
      .select("id")
      .eq("status", "scheduled")
      .eq("scheduled_at", v.rescheduledTo)
      .eq("medication_name", v.medicationName)
      .is("deleted_at", null)
      .limit(1);
    if (!existing?.length) {
      const { error } = await supabase.from("medication_entries").insert({
        schedule_id: v.scheduleId,
        medication_name: v.medicationName,
        status: "scheduled",
        scheduled_at: v.rescheduledTo,
        dose_mg: v.doseMg,
        volume_ml: v.volumeMl,
        concentration_mg_per_ml: v.concentrationMgPerMl,
      });
      if (error) return { ok: false, error: "Saved, but couldn't add the new date. Add it as a new entry." };
    }
  }
  return { ok: true, id: savedId! };
}

/** Removes a record. */
export async function deleteEntry(id: string): Promise<DiaryResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "That record wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("medication_entries")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't remove the record." };
  return { ok: true };
}
