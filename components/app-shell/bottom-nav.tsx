"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Ellipsis } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { allNavItems, categoryStyles, findNavItem, mobilePrimaryHrefs } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { useVisibleNav } from "./use-visible-nav";

const primary = mobilePrimaryHrefs.map((href) => allNavItems.find((i) => i.href === href)!);

/** Bottom navigation for phones (§3). "More" opens every other page, grouped. */
export function BottomNav() {
  const pathname = usePathname();
  const active = findNavItem(pathname);
  const groups = useVisibleNav();
  const [open, setOpen] = useState(false);
  const moreActive = !!active && !mobilePrimaryHrefs.includes(active.href as (typeof mobilePrimaryHrefs)[number]);

  return (
    <>
      <nav
        aria-label="Main navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-card/85 backdrop-blur-xl md:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
          {primary.map((item) => {
            const isActive = active?.href === item.href;
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex h-full flex-col items-center justify-center gap-1 text-[0.7rem] font-medium transition-colors",
                    isActive ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  <Icon className={cn("size-[1.35rem]", isActive && categoryStyles[item.category].text)} aria-hidden />
                  {item.title === "Body Progress" ? "Body" : item.title === "Dashboard" ? "Today" : item.title}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={open}
              className={cn(
                "flex h-full w-full flex-col items-center justify-center gap-1 text-[0.7rem] font-medium",
                moreActive ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <Ellipsis className="size-[1.35rem]" aria-hidden />
              More
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-3xl pb-8">
          <SheetHeader>
            <SheetTitle>All pages</SheetTitle>
            <SheetDescription className="sr-only">Every page in the app, grouped by category.</SheetDescription>
          </SheetHeader>
          <div className="space-y-5 px-4">
            {groups.map((group) => (
              <section key={group.title}>
                <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {group.title}
                </h3>
                <ul className="grid grid-cols-2 gap-2">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = active?.href === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setOpen(false)}
                          aria-current={isActive ? "page" : undefined}
                          className={cn(
                            "flex min-h-12 items-center gap-3 rounded-2xl border bg-card px-3 py-2.5 text-sm font-medium",
                            isActive && "border-ring/60",
                          )}
                        >
                          <span
                            className={cn(
                              "grid size-8 shrink-0 place-items-center rounded-xl",
                              categoryStyles[item.category].soft,
                            )}
                          >
                            <Icon className={cn("size-4", categoryStyles[item.category].text)} aria-hidden />
                          </span>
                          {item.title}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
