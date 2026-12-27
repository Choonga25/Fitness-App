"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authServiceUnavailable, SERVICE_UNAVAILABLE, signInErrorMessage } from "@/lib/auth/errors";
import { safeNextPath, signInSchema, totpCodeSchema } from "@/lib/auth/password";
import { secondFactorRequired } from "@/lib/auth/mfa";
import { getSupabaseRecoveryClient } from "@/lib/supabase/recovery";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type FormState = { error?: string; message?: string };

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await getSupabaseServerClient();
  const { data: signInData, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: signInErrorMessage(error) };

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
  const { error } = await getSupabaseRecoveryClient().auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${origin}/auth/confirm?next=/reset-password`,
  });
  if (error && authServiceUnavailable(error)) return { error: SERVICE_UNAVAILABLE };
  // Same reply whether or not the address has an account. Rate limits count per
  // account, so they are covered by the wording instead of a separate error.
  return {
    message:
      "If that email has an account, a reset link is on its way. It expires in one hour. If nothing arrives in a few minutes, check your spam folder. Only a few emails can be sent each hour, so wait an hour before asking again.",
  };
}
