"use server";

import { z } from "zod";
import { isIsoDate } from "@/lib/domain/dates";
import { stepEntrySchema } from "@/lib/domain/steps";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type StepsResult = { ok: true } | { ok: false; error: string };

const fail = (error: string): StepsResult => ({ ok: false, error });
const expired = "Your session has expired. Sign in again.";

async function signedIn() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

/**
 * Sets a day's steps by hand (§17). The manual count becomes the one that
 * counts for that day, so it's never added to an imported count (§18).
 */
export async function saveSteps(raw: unknown): Promise<StepsResult> {
  const parsed = stepEntrySchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the number entered.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { step_date, steps } = parsed.data;
  const { error } = await supabase.from("daily_steps").upsert(
    {
      user_id: userId,
      step_date,
      steps,
      source: "manual",
      source_device: "",
      is_preferred: true,
      deleted_at: null,
    },
    { onConflict: "user_id,step_date,source,source_device" },
  );
  if (error) return fail("Couldn't save your steps. Check your connection and try again.");
  await supabase
    .from("daily_steps")
    .update({ is_preferred: false })
    .eq("step_date", step_date)
    .neq("source", "manual")
    .is("deleted_at", null);
  return { ok: true };
}

/** Removes a day's manual count (kept as deleted, not erased). */
export async function removeSteps(raw: unknown): Promise<StepsResult> {
  const parsed = z.string().refine(isIsoDate).safeParse(raw);
  if (!parsed.success) return fail("Choose a day.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { error } = await supabase
    .from("daily_steps")
    .update({ deleted_at: new Date().toISOString(), is_preferred: false })
    .eq("step_date", parsed.data)
    .eq("source", "manual")
    .is("deleted_at", null);
  if (error) return fail("Couldn't remove the steps. Try again.");
  return { ok: true };
}
