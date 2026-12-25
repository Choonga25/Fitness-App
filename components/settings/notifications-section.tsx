"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  removePushSubscription,
  saveNotificationSettings,
  savePushSubscription,
  sendTestNotification,
} from "@/app/(app)/settings/notification-actions";
import { appConfig } from "@/config/app.config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { defaultReminderText } from "@/lib/domain/reminders";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { SettingRow } from "./field";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

interface Prefs {
  in_app_enabled: boolean;
  medication_reminders_enabled: boolean;
  reminder_text: string | null;
}

type Support = "checking" | "ok" | "needs-home-screen" | "unsupported" | "not-configured";

function base64UrlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function detectSupport(): Support {
  if (!VAPID_PUBLIC_KEY) return "not-configured";
  const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (ok) return "ok";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches;
  return ios && !standalone ? "needs-home-screen" : "unsupported";
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration("/sw.js");
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Reminder settings: in-app reminders, phone notifications and their wording (§21). */
export function NotificationsSection() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [support, setSupport] = useState<Support>("checking");
  const [subscribed, setSubscribed] = useState(false);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const fallback = defaultReminderText(appConfig.name);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await getSupabaseBrowserClient()
        .from("notification_preferences")
        .select("in_app_enabled, medication_reminders_enabled, reminder_text")
        .maybeSingle();
      const s = detectSupport();
      const sub = s === "ok" ? await currentSubscription() : null;
      if (cancelled) return;
      const p: Prefs = {
        in_app_enabled: data?.in_app_enabled ?? true,
        medication_reminders_enabled: data?.medication_reminders_enabled ?? false,
        reminder_text: (data?.reminder_text as string | null) ?? null,
      };
      setPrefs(p);
      setText(p.reminder_text ?? "");
      setSupport(s);
      setSubscribed(!!sub);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const save = (change: Partial<Prefs>, done?: string) =>
    start(async () => {
      const result = await saveNotificationSettings(change);
      if (!result.ok) return void toast.error(result.error);
      setPrefs((p) => (p ? { ...p, ...change } : p));
      if (done) toast.success(done);
    });

  const turnOnPhone = () =>
    start(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted")
          return void toast.error("Notifications are blocked. Allow them for this site in your browser settings.");
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY),
          }));
        const json = sub.toJSON();
        const result = await savePushSubscription({
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh ?? "",
          auth: json.keys?.auth ?? "",
          userAgent: navigator.userAgent.slice(0, 300),
        });
        if (!result.ok) return void toast.error(result.error);
        setSubscribed(true);
        toast.success("Phone notifications are on for this device.");
      } catch {
        toast.error("This browser couldn't turn on notifications.");
      }
    });

  const turnOffPhone = () =>
    start(async () => {
      const sub = await currentSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setSubscribed(false);
      toast.success("Phone notifications are off for this device.");
    });

  const test = () =>
    start(async () => {
      const result = await sendTestNotification();
      if (!result.ok) return void toast.error(result.error);
      toast.success("Test sent. It can take a minute to arrive.");
    });

  return (
    <Card id="notifications" className="shadow-soft scroll-mt-24" data-testid="notifications-section">
      <CardHeader>
        <CardTitle>Reminders</CardTitle>
        <CardDescription>
          Reminders for the schedules in your diary. Turn a reminder on for each schedule in the diary.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        <SettingRow id="medication_reminders" label="Diary reminders" help="Off by default.">
          <Switch
            id="medication_reminders"
            checked={prefs?.medication_reminders_enabled ?? false}
            disabled={!prefs || pending}
            onCheckedChange={(v) => save({ medication_reminders_enabled: v })}
          />
        </SettingRow>
        <SettingRow id="in_app" label="Show reminders in the app" help="A small message while the app is open.">
          <Switch
            id="in_app"
            checked={prefs?.in_app_enabled ?? true}
            disabled={!prefs || pending}
            onCheckedChange={(v) => save({ in_app_enabled: v })}
          />
        </SettingRow>
        <SettingRow
          id="phone_notifications"
          label="Phone notifications on this device"
          help={
            support === "needs-home-screen"
              ? `On iPhone and iPad, add ${appConfig.name} to your Home Screen first (Share, then Add to Home Screen) and open it from there. Needs iOS 16.4 or later.`
              : support === "unsupported"
                ? "This browser doesn't support notifications. Use the calendar file in the diary instead."
                : support === "not-configured"
                  ? "Phone notifications aren't set up on the server yet (docs/SETUP.md step 7)."
                  : "Sent even when the app is closed. Turn on for each phone or computer."
          }
        >
          <Switch
            id="phone_notifications"
            checked={subscribed}
            disabled={support !== "ok" || pending}
            onCheckedChange={(v) => (v ? turnOnPhone() : turnOffPhone())}
          />
        </SettingRow>
        {subscribed && (
          <div className="py-3">
            <Button variant="outline" className="h-11" disabled={pending} onClick={test}>
              Send a test notification
            </Button>
          </div>
        )}
        <form
          className="space-y-1.5 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            save({ reminder_text: text.trim() || null }, "Wording saved.");
          }}
        >
          <label htmlFor="reminder_text" className="text-sm font-medium">
            Reminder wording
          </label>
          <p className="text-xs text-muted-foreground">
            Shown on your lock screen and in calendar files. Leave blank for &ldquo;{fallback}&rdquo;. Avoid naming the
            medication if others might see your phone.
          </p>
          <div className="flex gap-2">
            <Input
              id="reminder_text"
              className="h-11"
              maxLength={80}
              placeholder={fallback}
              value={text}
              disabled={!prefs}
              onChange={(e) => setText(e.target.value)}
            />
            <Button type="submit" variant="outline" className="h-11" disabled={!prefs || pending}>
              Save
            </Button>
          </div>
        </form>
        <p className="pt-3 text-xs text-muted-foreground">
          Phone notifications are checked every 5 minutes, so one can arrive up to 5 minutes late. Phones in
          battery-saving or focus modes can delay or hide them. The calendar file in the diary works on any device.
        </p>
      </CardContent>
    </Card>
  );
}
