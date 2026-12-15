"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { usePreferences } from "@/components/providers/preferences-provider";
import { formatLongDate, todayIn } from "@/lib/domain/dates";
import { useMinuteClock } from "@/hooks/use-minute-clock";

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Today's date and a greeting, in the owner's time zone (§4, §6). */
export function TodayHeading() {
  const { preferences, loaded } = usePreferences();
  const now = useMinuteClock();

  if (!now || !loaded) {
    return (
      <div className="mb-6 space-y-2" aria-busy="true">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-44" />
      </div>
    );
  }

  const tz = preferences.timezone;
  const hour = Number(
    new Intl.DateTimeFormat("en-AU", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(now),
  );
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{greeting(hour)}</h1>
      <p className="mt-0.5 text-sm text-muted-foreground">
        <time dateTime={todayIn(tz, now)}>{formatLongDate(todayIn(tz, now), preferences.locale)}</time>
      </p>
    </header>
  );
}
