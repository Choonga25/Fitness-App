import type { ReactNode } from "react";
import type { NavItem } from "@/lib/navigation";
import { categoryStyles } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function PageHeader({
  item,
  title,
  description,
  actions,
}: {
  item?: NavItem;
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  const Icon = item?.icon;
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-3">
        {Icon && (
          <span className={cn("grid size-11 place-items-center rounded-2xl", categoryStyles[item.category].soft)}>
            <Icon className={cn("size-5", categoryStyles[item.category].text)} aria-hidden />
          </span>
        )}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title ?? item?.title}</h1>
          {(description ?? item?.description) && (
            <p className="mt-0.5 text-sm text-muted-foreground">{description ?? item?.description}</p>
          )}
        </div>
      </div>
      {actions}
    </header>
  );
}
