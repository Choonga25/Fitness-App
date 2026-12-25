"use client";

import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAud, packLabel, recipeCost, type CostLine, type PriceOption } from "@/lib/domain/costs";

/**
 * Estimated cost of a recipe (§11): per serving and for the servings shown,
 * from the ingredients used, plus what buying whole packs would cost.
 */
export function RecipeCostCard({
  lines,
  servings,
  priceFor,
  loading,
}: {
  lines: CostLine[];
  servings: number;
  priceFor: (foodId: string) => PriceOption | null;
  loading: boolean;
}) {
  if (loading) return <Skeleton className="h-40 w-full rounded-2xl" />;
  const cost = recipeCost(lines, servings, priceFor);
  const priced = cost.lines.filter((l) => l.usedAud !== null);
  return (
    <Card data-testid="recipe-cost">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Estimated cost
        </CardTitle>
        <CardDescription>
          From the prices on your{" "}
          <Link href="/shopping-list?tab=prices" className="underline underline-offset-2">
            Shopping List
          </Link>{" "}
          page. Estimates only, not live supermarket prices.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {priced.length === 0 ? (
          <p className="text-muted-foreground">No prices for these ingredients yet.</p>
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-muted/60 p-2">
                <dt className="text-xs text-muted-foreground">Per serving</dt>
                <dd className="font-semibold tabular-nums" data-testid="cost-per-serving">
                  {formatAud(cost.perServingAud)}
                </dd>
              </div>
              <div className="rounded-xl bg-muted/60 p-2">
                <dt className="text-xs text-muted-foreground">
                  {servings} {servings === 1 ? "serving" : "servings"}
                </dt>
                <dd className="font-semibold tabular-nums" data-testid="cost-total">
                  {formatAud(cost.usedAud)}
                </dd>
              </div>
              <div className="rounded-xl bg-muted/60 p-2">
                <dt className="text-xs text-muted-foreground">Whole packs</dt>
                <dd className="font-semibold tabular-nums" data-testid="cost-packs">
                  {formatAud(cost.packsAud)}
                </dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              Per serving and total count only what the recipe uses. Whole packs is what you&apos;d pay at the checkout
              if you had none of the ingredients at home.
            </p>
            {cost.starterCount > 0 && (
              <p className="text-xs text-muted-foreground" data-testid="cost-starter">
                {cost.starterCount} of {priced.length} prices are starter estimates that haven&apos;t been checked.
              </p>
            )}
            {cost.missing.length > 0 && (
              <p className="text-xs text-muted-foreground" data-testid="cost-missing">
                Not included (no price): {cost.missing.join(", ")}.
              </p>
            )}
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center font-medium">Cost per ingredient</summary>
              <ul className="divide-y" data-testid="cost-lines">
                {cost.lines.map((l, i) => {
                  const pack = cost.packs.find((p) => p.foodId === l.foodId);
                  return (
                    <li key={`${l.foodId}-${i}`} className="flex justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="block">{l.name}</span>
                        {l.price && pack && (
                          <span className="block text-xs text-muted-foreground">
                            {pack.packs} × {packLabel(l.price.packSize, l.price.packUnit)} at{" "}
                            {formatAud(l.price.priceAud)}
                            {l.price.mine ? ` (${l.price.supermarketName})` : " (starter estimate)"}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {l.usedAud === null ? "No price" : formatAud(l.usedAud)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
