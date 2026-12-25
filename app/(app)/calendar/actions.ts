"use server";

import { z } from "zod";
import { calendarCategories, sensitiveCategories } from "@/lib/domain/calendar";
import { isIsoDate } from "@/lib/domain/dates";
import { localInstant } from "@/lib/domain/medication";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type Result = { ok: true; id?: string } | { ok: false; error: string };
const expired: Result = { ok: false, error: "Your session has expired. Sign in again." };
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable();

const eventSchema = z
  .object({
    title: z.string().trim().min(1, "Give the event a name.").max(160),
    category: z.enum(calendarCategories),
    date: z.string().refine(isIsoDate, "Choose a date."),
    startTime: time,
    endTime: time,
    notes: z.string().trim().max(2000).nullable(),
    isSensitive: z.boolean(),
    timezone: z.string().min(1).max(64),
  })
  .refine((v) => !v.endTime || !!v.startTime, "Add a start time before an end time.")
  .refine((v) => !v.endTime || !v.startTime || v.endTime >= v.startTime, "The end time is before the start time.");
export type EventInput = z.input<typeof eventSchema>;

async function session() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

/** Adds or changes an event you created on the calendar (§22). */
export async function saveCalendarEvent(id: string | null, input: EventInput): Promise<Result> {
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the event." };
  if (id !== null && !z.uuid().safeParse(id).success) return { ok: false, error: "That event wasn't found." };
  const v = parsed.data;
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const row = {
    title: v.title,
    category: v.category,
    event_date: v.date,
    all_day: !v.startTime,
    starts_at: v.startTime ? localInstant(v.date, v.startTime, v.timezone).toISOString() : null,
    ends_at: v.startTime && v.endTime ? localInstant(v.date, v.endTime, v.timezone).toISOString() : null,
    notes: v.notes || null,
    // Diary events are always private.
    is_sensitive: v.isSensitive || sensitiveCategories.includes(v.category),
  };
  if (id) {
    const { data, error } = await supabase.from("calendar_events").update(row).eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: "Couldn't save the event. Try again." };
    return { ok: true, id };
  }
  const { data, error } = await supabase.from("calendar_events").insert(row).select("id").single();
  if (error || !data) return { ok: false, error: "Couldn't save the event. Try again." };
  return { ok: true, id: data.id as string };
}

/** Removes an event you created. */
export async function deleteCalendarEvent(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "That event wasn't found." };
  const { supabase, userId } = await session();
  if (!userId) return expired;
  const { data, error } = await supabase
    .from("calendar_events")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't remove the event. Try again." };
  return { ok: true };
}
