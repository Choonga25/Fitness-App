import { Construction } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { plannedFeatures } from "@/lib/roadmap";
import type { NavItem } from "@/lib/navigation";
import { categoryStyles } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * Honest "coming soon" panel for pages whose features are scheduled for a
 * later phase. It has no buttons, so nothing pretends to work.
 */
export function PlannedFeature({ item }: { item: NavItem }) {
  const plan = plannedFeatures[item.href];
  if (!plan) return null;
  return (
    <Card className="shadow-soft">
      <CardHeader className="flex flex-row items-start gap-3">
        <span
          className={cn("grid size-10 shrink-0 place-items-center rounded-2xl", categoryStyles[item.category].soft)}
        >
          <Construction className={cn("size-5", categoryStyles[item.category].text)} aria-hidden />
        </span>
        <div className="space-y-1">
          <CardTitle>Arriving in Phase {item.phase}</CardTitle>
          <CardDescription>
            Nothing to record here yet. This page is planned in the master specification ({plan.spec}) and will include:
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2.5 text-sm">
          {plan.features.map((f) => (
            <li key={f} className="flex gap-2.5">
              <span
                className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", categoryStyles[item.category].bg)}
                aria-hidden
              />
              {f}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
