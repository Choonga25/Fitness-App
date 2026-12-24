"use server";

import { z } from "zod";
import { activityFields, cardioInputSchema } from "@/lib/domain/cardio";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type CardioResult = { ok: true; id: string } | { ok: false; error: string };

const fail = (error: string): CardioResult => ({ ok: false, error });
const expired = "Your session has expired, or that session isn't yours.";

async function signedIn() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

/** Adds or updates a cardio session (§16). Details that don't apply to the activity are cleared. */
export async function saveCardio(raw: unknown): Promise<CardioResult> {
  const parsed = cardioInputSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details entered.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { id, ...v } = parsed.data;
  const fields = activityFields[v.activity_type];
  const row = {
    ...v,
    custom_activity_name: v.activity_type === "custom" ? v.custom_activity_name : null,
    distance_m: fields.includes("distance") ? v.distance_m : null,
    avg_speed_kmh: fields.includes("speed") || fields.includes("distance") ? v.avg_speed_kmh : null,
    incline_percent: fields.includes("incline") ? v.incline_percent : null,
    resistance_level: fields.includes("resistance") ? v.resistance_level : null,
    notes: v.notes || null,
    source: "manual",
  };
  if (id) {
    const { data, error } = await supabase
      .from("cardio_sessions")
      .update(row)
      .eq("id", id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error || !data) return fail(error ? "Couldn't save the session. Try again." : expired);
    return { ok: true, id };
  }
  const { data, error } = await supabase
    .from("cardio_sessions")
    .insert({ ...row, user_id: userId })
    .select("id")
    .single();
  if (error || !data) return fail("Couldn't save the session. Check your connection and try again.");
  return { ok: true, id: data.id as string };
}

/** Removes a session (kept as deleted, not erased). */
export async function removeCardio(id: unknown): Promise<CardioResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return fail("Choose a session.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { error } = await supabase
    .from("cardio_sessions")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .is("deleted_at", null);
  if (error) return fail("Couldn't remove the session. Try again.");
  return { ok: true, id: parsed.data };
}
