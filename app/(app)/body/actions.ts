"use server";

import { z } from "zod";
import { isSided, measurementBatchSchema, unitFor } from "@/lib/domain/body";
import { isIsoDate } from "@/lib/domain/dates";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type BodyResult = { ok: true } | { ok: false; error: string };

const fail = (error: string): BodyResult => ({ ok: false, error });
const expired = "Your session has expired, or that item isn't yours.";

async function signedIn() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

/**
 * Saves a weigh-in or a set of measurements taken on one day (§19). Values
 * arrive already converted to kg, cm or percent.
 */
export async function saveMeasurements(raw: unknown): Promise<BodyResult> {
  const parsed = measurementBatchSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the values entered.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const v = parsed.data;
  const { error } = await supabase.from("body_measurements").insert(
    v.entries.map((e) => ({
      user_id: userId,
      measured_on: v.measured_on,
      measured_at: new Date().toISOString(),
      measurement_type: e.measurement_type,
      side: e.side,
      value: Math.round(e.value * 100) / 100,
      unit: unitFor(e.measurement_type),
      is_estimate: e.measurement_type === "body_fat_percent" ? e.is_estimate : false,
      method: e.measurement_type === "body_fat_percent" ? e.method : null,
      notes: v.notes || null,
    })),
  );
  if (error) return fail("Couldn't save. Check your connection and try again.");
  return { ok: true };
}

const updateSchema = z.object({
  id: z.uuid(),
  measured_on: z.string().refine(isIsoDate, "Enter a valid date."),
  value: z.number().positive().max(1000),
  notes: z.string().trim().max(500).nullable(),
});

/** Corrects one reading's date, value or note. */
export async function updateMeasurement(raw: unknown): Promise<BodyResult> {
  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the values entered.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const v = parsed.data;
  const { data: row } = await supabase
    .from("body_measurements")
    .select("measurement_type, side")
    .eq("id", v.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!row) return fail(expired);
  const check = measurementBatchSchema.safeParse({
    measured_on: v.measured_on,
    notes: v.notes,
    entries: [
      {
        measurement_type: row.measurement_type,
        side: isSided(row.measurement_type) ? row.side : "none",
        value: v.value,
        is_estimate: false,
        method: null,
      },
    ],
  });
  if (!check.success) return fail(check.error.issues[0]?.message ?? "Check the values entered.");
  const { error } = await supabase
    .from("body_measurements")
    .update({ measured_on: v.measured_on, value: Math.round(v.value * 100) / 100, notes: v.notes || null })
    .eq("id", v.id);
  if (error) return fail("Couldn't save the change. Try again.");
  return { ok: true };
}

/** Removes readings (kept as deleted, not erased). */
export async function removeMeasurements(ids: unknown): Promise<BodyResult> {
  const parsed = z.array(z.uuid()).min(1).max(50).safeParse(ids);
  if (!parsed.success) return fail("Nothing to remove.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { error } = await supabase
    .from("body_measurements")
    .update({ deleted_at: new Date().toISOString() })
    .in("id", parsed.data)
    .is("deleted_at", null);
  if (error) return fail("Couldn't remove it. Try again.");
  return { ok: true };
}
