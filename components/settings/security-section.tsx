"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { passwordSchema, totpCodeSchema } from "@/lib/auth/password";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Factor = { id: string; friendly_name?: string; status: string; created_at: string };
type Enrolment = { factorId: string; qrCode: string; secret: string };

/** Two-factor authentication with an authenticator app, and password change (§27). */
export function SecuritySection() {
  const supabase = getSupabaseBrowserClient();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFactors = useCallback(
    () =>
      supabase.auth.mfa.listFactors().then(({ data, error }) => {
        if (error) {
          setError("Couldn't check two-factor status.");
          setFactors([]);
          return;
        }
        setFactors((data?.totp ?? []) as Factor[]);
      }),
    [supabase],
  );

  useEffect(() => {
    let active = true;
    supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Couldn't check two-factor status.");
      setFactors((data?.totp ?? []) as Factor[]);
    });
    return () => {
      active = false;
    };
  }, [supabase]);

  const verified = factors?.filter((f) => f.status === "verified") ?? [];

  async function startEnrolment() {
    setBusy(true);
    setError(null);
    // Remove any earlier unfinished enrolment first.
    for (const f of factors ?? []) {
      if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
    setBusy(false);
    if (error || !data) {
      setError(error?.message ?? "Couldn't start two-factor setup.");
      return;
    }
    setEnrolment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
  }

  async function confirmEnrolment(e: React.FormEvent) {
    e.preventDefault();
    if (!enrolment) return;
    const parsed = totpCodeSchema.safeParse(code.trim());
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrolment.factorId, code: parsed.data });
    setBusy(false);
    if (error) {
      setError("That code didn't work. Check the time on your phone and try the newest code.");
      return;
    }
    setEnrolment(null);
    setCode("");
    setError(null);
    toast.success("Two-factor sign-in is on.");
    loadFactors();
  }

  async function cancelEnrolment() {
    if (enrolment) await supabase.auth.mfa.unenroll({ factorId: enrolment.factorId });
    setEnrolment(null);
    setCode("");
    setError(null);
    loadFactors();
  }

  async function removeFactor(factorId: string) {
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    setBusy(false);
    if (error) {
      toast.error("Couldn't turn off two-factor sign-in. Sign in again with your code and retry.");
      return;
    }
    await supabase.auth.refreshSession();
    toast.success("Two-factor sign-in is off.");
    loadFactors();
  }

  return (
    <Card id="security" className="shadow-soft scroll-mt-24">
      <CardHeader>
        <CardTitle>Security</CardTitle>
        <CardDescription>
          Your password is handled by the sign-in provider and never stored by this app.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section aria-labelledby="mfa-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 id="mfa-heading" className="text-sm font-medium">
              Two-factor sign-in
            </h3>
            {factors === null ? (
              <Skeleton className="h-5 w-12" />
            ) : verified.length > 0 ? (
              <Badge className="bg-success text-white">On</Badge>
            ) : (
              <Badge variant="secondary">Off</Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Asks for a 6-digit code from an authenticator app (such as Google Authenticator, Microsoft Authenticator or
            1Password) each time you sign in.
          </p>

          {factors !== null && verified.length === 0 && !enrolment && (
            <Button onClick={startEnrolment} disabled={busy}>
              <ShieldCheck /> Set up two-factor sign-in
            </Button>
          )}

          {enrolment && (
            <form onSubmit={confirmEnrolment} className="space-y-4 rounded-2xl border p-4">
              <p className="text-sm">1. Scan this QR code with your authenticator app.</p>
              {/* QR code is an SVG data URL returned by Supabase Auth. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={enrolment.qrCode}
                alt="QR code for your authenticator app"
                className="size-44 rounded-xl bg-white p-2"
              />
              <p className="text-xs text-muted-foreground">
                Can&apos;t scan it? Enter this key instead:{" "}
                <code className="font-mono break-all">{enrolment.secret}</code>
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="totp-code">2. Enter the 6-digit code it shows</Label>
                <Input
                  id="totp-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="max-w-40 text-center tracking-[0.3em]"
                />
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button type="submit" disabled={busy}>
                  Turn on
                </Button>
                <Button type="button" variant="ghost" onClick={cancelEnrolment} disabled={busy}>
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {verified.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3">
              <span className="text-sm">{f.friendly_name ?? "Authenticator app"}</span>
              <Button variant="outline" size="sm" onClick={() => removeFactor(f.id)} disabled={busy}>
                Turn off
              </Button>
            </div>
          ))}
          {!enrolment && error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </section>

        <ChangePassword />
      </CardContent>
    </Card>
  );
}

function ChangePassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    const { error } = await getSupabaseBrowserClient().auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(error.message);
    setPassword("");
    setConfirm("");
    setError(null);
    toast.success("Password changed.");
  }

  return (
    <form onSubmit={submit} aria-labelledby="password-heading" className="space-y-3 border-t pt-5">
      <h3 id="password-heading" className="text-sm font-medium">
        Change password
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="new-password">New password</Label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm-password">Confirm new password</Label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">At least 12 characters, with upper case, lower case and a number.</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" variant="outline" disabled={busy || !password}>
        Change password
      </Button>
    </form>
  );
}
