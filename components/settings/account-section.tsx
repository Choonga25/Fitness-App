"use client";

import { useActionState, useState } from "react";
import { LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePreferences } from "@/components/providers/preferences-provider";
import { deleteAccount, type DeleteAccountState } from "@/app/(app)/settings/actions";

export function AccountSection() {
  const { email } = usePreferences();
  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(deleteAccount, {});
  const [confirm, setConfirm] = useState("");

  return (
    <Card id="account" className="shadow-soft scroll-mt-24">
      <CardHeader>
        <CardTitle>Account</CardTitle>
        <CardDescription>{email ? <>Signed in as {email}</> : "Signed in"}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="outline">
            <LogOut /> Sign out
          </Button>
        </form>

        <Dialog>
          <DialogTrigger asChild>
            <Button variant="ghost" className="text-destructive hover:text-destructive">
              <Trash2 /> Delete account
            </Button>
          </DialogTrigger>
          <DialogContent>
            <form action={action} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Delete your account?</DialogTitle>
                <DialogDescription>
                  This permanently deletes your account and every record, photo and report. It can&apos;t be undone.
                  Download a backup first if you want to keep anything.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-delete">Type DELETE to confirm</Label>
                <Input
                  id="confirm-delete"
                  name="confirm"
                  autoComplete="off"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </div>
              {state.error && (
                <p role="alert" className="text-sm text-destructive">
                  {state.error}
                </p>
              )}
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline">
                    Cancel
                  </Button>
                </DialogClose>
                <Button type="submit" variant="destructive" disabled={pending || confirm !== "DELETE"}>
                  {pending ? "Deleting..." : "Delete everything"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
