"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseRecoveryHash } from "@/lib/auth/errors";
import { passwordSchema } from "@/lib/auth/password";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FormSkeleton } from "./form-skeleton";

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const started = useRef(false);

  // Sign in with the session in the emailed link, then reload so the proxy can
  // ask for a two-factor code if one is needed.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const link = parseRecoveryHash(window.location.hash);
    // Take the tokens out of the address bar and history straight away.
    if (link) window.history.replaceState(null, "", window.location.pathname);

    async function open() {
      if (link === "invalid") return window.location.replace("/login?link-expired");
      const auth = getSupabaseBrowserClient().auth;
      if (link) {
        const { error } = await auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken });
        return window.location.replace(error ? "/login?link-expired" : "/reset-password");
      }
      const { data } = await auth.getSession();
      if (!data.session) return window.location.replace("/login");
      setReady(true);
    }
    void open();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    await supabase.auth.signOut();
    router.replace("/login?password-changed");
  }

  if (!ready) return <FormSkeleton fields={2} />;

  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle className="text-xl">Choose a new password</CardTitle>
        <CardDescription>At least 12 characters, with upper case, lower case and a number.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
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
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            Save new password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
