"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { categoryStyles, findNavItem } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { useLocalStorageFlag } from "@/hooks/use-local-storage-flag";
import { Brand } from "./brand";
import { useVisibleNav } from "./use-visible-nav";

const STORAGE_KEY = "sidebar-collapsed";

/** Collapsible sidebar for tablets and desktops (§3). */
export function AppSidebar() {
  const pathname = usePathname();
  const groups = useVisibleNav();
  const active = findNavItem(pathname);
  const [collapsed, setCollapsed] = useLocalStorageFlag(STORAGE_KEY);
  const toggle = () => setCollapsed(!collapsed);

  return (
    <TooltipProvider delayDuration={200}>
      <aside
        aria-label="Main navigation"
        data-collapsed={collapsed}
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-card/60 backdrop-blur-xl transition-[width] duration-200 ease-out md:flex",
          collapsed ? "w-[4.5rem]" : "w-64",
        )}
      >
        <div className={cn("flex h-16 items-center px-4", collapsed ? "justify-center" : "justify-between")}>
          {!collapsed && (
            <Link href="/dashboard" className="rounded-lg focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <Brand />
            </Link>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-6">
          {groups.map((group) => (
            <div key={group.title} className="mt-4 first:mt-1">
              <p
                className={cn(
                  "mb-1 px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase",
                  collapsed && "sr-only",
                )}
              >
                {group.title}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = active?.href === item.href;
                  const Icon = item.icon;
                  const link = (
                    <Link
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "group flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                        "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                        isActive
                          ? "bg-accent text-foreground"
                          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                        collapsed && "justify-center px-0",
                      )}
                    >
                      <Icon
                        className={cn("size-[1.15rem] shrink-0", isActive && categoryStyles[item.category].text)}
                        aria-hidden
                      />
                      <span className={cn(collapsed && "sr-only")}>{item.title}</span>
                    </Link>
                  );
                  return (
                    <li key={item.href}>
                      {collapsed ? (
                        <Tooltip>
                          <TooltipTrigger asChild>{link}</TooltipTrigger>
                          <TooltipContent side="right">{item.title}</TooltipContent>
                        </Tooltip>
                      ) : (
                        link
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </TooltipProvider>
  );
}
