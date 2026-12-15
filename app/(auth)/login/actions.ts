"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNextPath, signInSchema, totpCodeSchema } from "@/lib/auth/password";
import { secondFactorRequired } from "@/lib/auth/mfa";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type FormState = { error?: string; message?: string };

// The same message for any failure, so the form never reveals whether an
// email address has an account.
const GENERIC_SIGN_IN_ERROR = "That email and password don't match. Check them and try again.";

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await getSupabaseServerClient();
  const { data: signInData, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.status === 429) return { error: "Too many attempts. Wait a few minutes and try again." };
    return { error: GENERIC_SIGN_IN_ERROR };
  }

  const next = safeNextPath(formData.get("next"));
  const { data: claimsData } = await supabase.auth.getClaims(signInData.session?.access_token);
  if (await secondFactorRequired(supabase, claimsData?.claims)) {
    redirect(`/login/mfa?next=${encodeURIComponent(next)}`);
  }
  redirect(next);
}

export async function verifySecondFactor(_: FormState, formData: FormData): Promise<FormState> {
  const code = totpCodeSchema.safeParse(String(formData.get("code") ?? "").trim());
  if (!code.success) return { error: code.error.issues[0].message };

  const supabase = await getSupabaseServerClient();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === "verified");
  if (listError || !factor) return { error: "Your session has expired. Sign in again." };

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.data });
  if (error) {
    if (error.status === 429) return { error: "Too many attempts. Wait a few minutes and try again." };
    return { error: "That code didn't work. Try the newest code from your app." };
  }
  redirect(safeNextPath(formData.get("next")));
}

export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.shape.email.safeParse(formData.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const supabase = await getSupabaseServerClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${origin}/auth/confirm?next=/reset-password`,
  });
  // Same reply whether or not the address has an account.
  return { message: "If that email has an account, a reset link is on its way. It expires in one hour." };
}
