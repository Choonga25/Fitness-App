"use client";

import Link from "next/link";
import { Settings } from "lucide-react";
import { Brand } from "./brand";

/** Compact top bar on phones. */
export function MobileHeader() {
  return (
    <header data-print-hide className="pt-safe sticky top-0 z-30 border-b bg-background/80 backdrop-blur-xl md:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link href="/dashboard" aria-label="Go to dashboard">
          <Brand />
        </Link>
        <Link
          href="/settings"
          aria-label="Settings"
          className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-accent"
        >
          <Settings className="size-5" aria-hidden />
        </Link>
      </div>
    </header>
  );
}
