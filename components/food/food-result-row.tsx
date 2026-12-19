"use client";

import { ChevronRight } from "lucide-react";
import { usePreferences } from "@/components/providers/preferences-provider";
import { basisUnit } from "@/lib/food/display";
import type { FoodRow } from "@/lib/food/types";
import { formatEnergy, round } from "@/lib/domain/units";
import { FoodBadges } from "./food-badges";

const g = (v: number | null) => (v === null ? "–" : `${round(v, 1)} g`);

export function FoodResultRow({ food, onOpen }: { food: FoodRow; onOpen: (food: FoodRow) => void }) {
  const { preferences: p } = usePreferences();
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(food)}
        className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        data-testid="food-result"
      >
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block font-medium">{food.name}</span>
          {food.brand && <span className="block text-sm text-muted-foreground">{food.brand}</span>}
          <span className="block text-xs text-muted-foreground tabular-nums">
            Per 100 {basisUnit(food)}:{" "}
            {food.energy_kcal === null ? "energy not listed" : formatEnergy(food.energy_kcal, p.energy_unit)} · P{" "}
            {g(food.protein_g)} · C {g(food.carbs_g)} · F {g(food.fat_g)}
          </span>
          <FoodBadges food={food} />
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  );
}
