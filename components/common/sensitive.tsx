"use client";

import { useState, type ReactNode } from "react";
import { usePreferences } from "@/components/providers/preferences-provider";

/** Hides a sensitive value behind a placeholder while privacy mode is on, until tapped (§6, §22). */
export function Sensitive({ label, children }: { label: string; children: ReactNode }) {
  const { preferences: p } = usePreferences();
  const [shown, setShown] = useState(false);
  if (!p.privacy_mode || shown) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className="inline-flex min-h-11 items-center rounded-lg bg-muted px-3 text-sm text-muted-foreground"
      aria-label={`${label} hidden by privacy mode. Show`}
      data-testid="sensitive-hidden"
    >
      <span className="blur-[3px] select-none" aria-hidden>
        ●●●●
      </span>
      <span className="ml-2 text-xs">Tap to show</span>
    </button>
  );
}
