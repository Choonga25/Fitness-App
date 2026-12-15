"use client";

import { useActionState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifySecondFactor, type FormState } from "@/app/(auth)/login/actions";
import { SubmitButton } from "./submit-button";

export function MfaForm({ next }: { next?: string }) {
  const [state, action] = useActionState<FormState, FormData>(verifySecondFactor, {});
  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle className="text-xl">Enter your code</CardTitle>
        <CardDescription>Open your authenticator app and enter the 6-digit code.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <input type="hidden" name="next" value={next ?? ""} />
          <div className="space-y-1.5">
            <Label htmlFor="code">Authentication code</Label>
            <Input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              className="text-center text-lg tracking-[0.4em]"
            />
          </div>
          {state.error && (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          )}
          <SubmitButton pendingText="Checking...">Continue</SubmitButton>
        </form>
        <form action="/auth/signout" method="post" className="mt-3 text-center">
          <button type="submit" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
            Use a different account
          </button>
        </form>
      </CardContent>
    </Card>
  );
}
