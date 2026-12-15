"use client";

import { useMemo } from "react";
import { allNavItems, visibleGroups } from "@/lib/navigation";
import { usePreferences } from "@/components/providers/preferences-provider";

/** Navigation groups minus any categories the owner has hidden (§21, §22). */
export function useVisibleNav() {
  const { preferences } = usePreferences();
  return useMemo(() => {
    const hidden = allNavItems.filter((i) => preferences.hidden_categories.includes(i.category)).map((i) => i.href);
    return visibleGroups(hidden);
  }, [preferences.hidden_categories]);
}
