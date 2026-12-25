"use server";

import { z } from "zod";
import { photoInputSchema, photoUpdateSchema, thumbPath } from "@/lib/domain/photos";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type PhotoResult = { ok: true } | { ok: false; error: string };

const fail = (error: string): PhotoResult => ({ ok: false, error });
const expired = "Your session has expired, or that photo isn't yours.";
const BUCKET = "progress-photos";

async function signedIn() {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

/**
 * Records a photo the device has already uploaded to the owner's folder in
 * private storage (§20). The file must be in the owner's own folder.
 */
export async function addPhoto(raw: unknown): Promise<PhotoResult> {
  const parsed = photoInputSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details entered.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const v = parsed.data;
  if (v.storage_path !== `${userId}/${v.id}.jpg`) return fail("That upload isn't in your folder.");
  const { error } = await supabase.from("progress_photos").insert({
    ...v,
    user_id: userId,
    custom_category: v.category === "custom" ? v.custom_category : null,
    notes: v.notes || null,
    mime_type: "image/jpeg",
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([v.storage_path, thumbPath(v.storage_path)]);
    return fail("Couldn't save the photo. Check your connection and try again.");
  }
  return { ok: true };
}

/** Changes a photo's view, date, note, weight or body fat. */
export async function updatePhoto(raw: unknown): Promise<PhotoResult> {
  const parsed = photoUpdateSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details entered.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { id, ...v } = parsed.data;
  const { data, error } = await supabase
    .from("progress_photos")
    .update({ ...v, custom_category: v.category === "custom" ? v.custom_category : null, notes: v.notes || null })
    .eq("id", id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) return fail(error ? "Couldn't save the change. Try again." : expired);
  return { ok: true };
}

/**
 * Deletes photos for good: the stored files (photo and thumbnail) and the
 * records (§20 photo deletion).
 */
export async function deletePhotos(ids: unknown): Promise<PhotoResult> {
  const parsed = z.array(z.uuid()).min(1).max(100).safeParse(ids);
  if (!parsed.success) return fail("Choose a photo.");
  const { supabase, userId } = await signedIn();
  if (!userId) return fail(expired);
  const { data: rows, error } = await supabase.from("progress_photos").select("id, storage_path").in("id", parsed.data);
  if (error || !rows?.length) return fail(expired);
  const paths = rows.flatMap((r) => [r.storage_path as string, thumbPath(r.storage_path as string)]);
  const removed = await supabase.storage.from(BUCKET).remove(paths);
  if (removed.error) return fail("Couldn't delete the photo files. Try again.");
  const { error: delError } = await supabase
    .from("progress_photos")
    .delete()
    .in(
      "id",
      rows.map((r) => r.id as string),
    );
  if (delError) return fail("Couldn't delete the photo. Try again.");
  return { ok: true };
}
