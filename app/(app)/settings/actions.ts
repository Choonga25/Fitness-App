"use server";

import { redirect } from "next/navigation";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { secondFactorRequired } from "@/lib/auth/mfa";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type DeleteAccountState = { error?: string };

const PRIVATE_BUCKETS = ["progress-photos", "reports"] as const;

/**
 * Permanently deletes the signed-in user's account and all their data (§27, §29).
 * Database rows are removed by ON DELETE CASCADE from auth.users; private files
 * are removed from storage first.
 */
export async function deleteAccount(_: DeleteAccountState, formData: FormData): Promise<DeleteAccountState> {
  if (formData.get("confirm") !== "DELETE") {
    return { error: "Type DELETE in capitals to confirm." };
  }

  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { error: "Your session has expired. Sign in again." };

  // Require the second factor if the user has one.
  if (await secondFactorRequired(supabase, data?.claims)) {
    return { error: "Sign in again with your authenticator code first." };
  }

  const admin = getSupabaseAdminClient();
  for (const bucket of PRIVATE_BUCKETS) {
    // Files live under <user_id>/...; remove them in pages.
    for (;;) {
      const { data: files, error } = await admin.storage.from(bucket).list(userId, { limit: 100 });
      if (error) return { error: "Couldn't remove your stored files. Nothing was deleted. Try again." };
      if (!files?.length) break;
      const { error: removeError } = await admin.storage.from(bucket).remove(files.map((f) => `${userId}/${f.name}`));
      if (removeError) return { error: "Couldn't remove your stored files. Nothing else was deleted. Try again." };
    }
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { error: "Couldn't delete your account. Try again." };

  await supabase.auth.signOut();
  redirect("/login?deleted=1");
}
