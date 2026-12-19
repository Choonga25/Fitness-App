import { Badge } from "@/components/ui/badge";
import { qualityLabel, sourceLabels } from "@/lib/food/display";
import type { FoodRow } from "@/lib/food/types";

/** Shows where a food's values came from and how reliable they are (§7). */
export function FoodBadges({
  food,
}: {
  food: Pick<FoodRow, "source" | "data_quality" | "countries" | "raw_or_cooked">;
}) {
  const quality = qualityLabel(food);
  return (
    <span className="flex flex-wrap gap-1">
      <Badge variant="outline">{sourceLabels[food.source]}</Badge>
      <Badge variant={quality === "Verified" ? "default" : "secondary"}>{quality}</Badge>
      {food.countries.includes("en:australia") && <Badge variant="outline">Sold in Australia</Badge>}
      {food.raw_or_cooked === "raw" && <Badge variant="outline">Raw weight</Badge>}
      {food.raw_or_cooked === "cooked" && <Badge variant="outline">Cooked weight</Badge>}
    </span>
  );
}
