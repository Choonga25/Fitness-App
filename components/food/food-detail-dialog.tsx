"use client";

import { useTransition } from "react";
import { ExternalLink, Heart, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { archiveCustomFood, setFavourite } from "@/app/(app)/nutrition/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePreferences } from "@/components/providers/preferences-provider";
import { formatDate } from "@/lib/domain/dates";
import { formatEnergy, round } from "@/lib/domain/units";
import { basisUnit, nutrientFor, nutrientLabels, sourceNotes } from "@/lib/food/display";
import { nutrientKeys, type FoodRow, type NutrientKey } from "@/lib/food/types";
import { FoodBadges } from "./food-badges";

/** Full nutrition, source and actions for one food (§7). */
export function FoodDetailDialog({
  food,
  isFavourite,
  onClose,
  onChanged,
  onEdit,
}: {
  food: FoodRow | null;
  isFavourite: boolean;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (food: FoodRow) => void;
}) {
  const { preferences: p } = usePreferences();
  const [pending, startTransition] = useTransition();
  const own = food?.user_id !== null && food?.user_id !== undefined;

  const value = (key: NutrientKey, amount: number) => {
    if (!food) return "";
    const v = nutrientFor(food, key, amount);
    if (v === null) return "Not listed";
    if (key === "energy_kcal") return formatEnergy(v, p.energy_unit);
    const meta = nutrientLabels[key];
    return `${round(v, meta.decimals).toLocaleString("en-AU")} ${meta.unit}`;
  };

  const toggleFavourite = () =>
    food &&
    startTransition(async () => {
      const res = await setFavourite(food.id, !isFavourite);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(isFavourite ? "Removed from favourites." : "Added to favourites.");
        onChanged();
      }
    });

  const remove = () =>
    food &&
    startTransition(async () => {
      const res = await archiveCustomFood(food.id);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Food removed. Past diary entries keep their values.");
        onClose();
        onChanged();
      }
    });

  return (
    <Dialog open={!!food} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {food && (
          <>
            <DialogHeader>
              <DialogTitle>{food.name}</DialogTitle>
              <DialogDescription>{food.brand ?? "No brand listed"}</DialogDescription>
            </DialogHeader>
            <FoodBadges food={food} />
            <table className="w-full text-sm" aria-label={`Nutrition for ${food.name}`}>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 font-medium">Nutrient</th>
                  <th className="py-2 text-right font-medium">Per 100 {basisUnit(food)}</th>
                  {food.serving_size && (
                    <th className="py-2 text-right font-medium">
                      Per serving
                      <span className="block text-xs font-normal">
                        {food.serving_label ?? `${round(food.serving_size, 1)} ${basisUnit(food)}`}
                      </span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {nutrientKeys.map((key) => (
                  <tr key={key} className="border-b last:border-0">
                    <td className="py-2">{nutrientLabels[key].label}</td>
                    <td className="py-2 text-right tabular-nums">{value(key, 100)}</td>
                    {food.serving_size && (
                      <td className="py-2 text-right tabular-nums">{value(key, food.serving_size)}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted-foreground">
              {sourceNotes[food.source] ??
                "Entered by you. Diary entries keep their own copy, so editing this food doesn't change past days."}
              {food.source_fetched_at &&
                ` Last updated ${formatDate(food.source_fetched_at.slice(0, 10), p.date_format)}.`}{" "}
              Values the source doesn&apos;t give are shown as not listed, never guessed.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-xl"
                onClick={toggleFavourite}
                disabled={pending}
                aria-pressed={isFavourite}
              >
                <Heart className={isFavourite ? "fill-current" : undefined} aria-hidden />
                {isFavourite ? "Favourite" : "Add to favourites"}
              </Button>
              {food.source_url && (
                <Button asChild variant="ghost" className="h-11 rounded-xl">
                  <a href={food.source_url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden /> View source
                  </a>
                </Button>
              )}
              {own && (
                <>
                  <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={() => onEdit(food)}>
                    <Pencil aria-hidden /> Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 rounded-xl text-destructive"
                    onClick={remove}
                    disabled={pending}
                  >
                    <Trash2 aria-hidden /> Remove
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
