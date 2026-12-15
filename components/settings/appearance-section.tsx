"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePreferences } from "@/components/providers/preferences-provider";
import type { Preferences } from "@/lib/preferences/types";
import { cn } from "@/lib/utils";

const options: { value: Preferences["theme"]; label: string; icon: typeof Sun }[] = [
  { value: "system", label: "Automatic", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

/** Automatic light and dark mode with a manual override (§3). */
export function AppearanceSection() {
  const { preferences, update, loaded } = usePreferences();
  return (
    <Card id="appearance" className="shadow-soft scroll-mt-24">
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
        <CardDescription>Automatic follows your device&apos;s light or dark setting.</CardDescription>
      </CardHeader>
      <CardContent>
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
          {options.map(({ value, label, icon: Icon }) => {
            const selected = preferences.theme === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!loaded}
                onClick={() => update({ theme: value })}
                className={cn(
                  "flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border text-sm font-medium transition-colors",
                  "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50",
                  selected ? "border-ring bg-accent" : "hover:bg-accent/60",
                )}
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
