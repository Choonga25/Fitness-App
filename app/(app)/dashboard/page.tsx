import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Palette, ShieldCheck } from "lucide-react";
import { PlannedFeature } from "@/components/common/planned-feature";
import { TodayHeading } from "@/components/dashboard/today-heading";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/dashboard")!;

export const metadata: Metadata = { title: item.title };

const setupLinks = [
  {
    href: "/settings#appearance",
    icon: Palette,
    title: "Appearance and regional settings",
    text: "Light or dark mode, units and kilojoules.",
  },
  {
    href: "/settings#security",
    icon: ShieldCheck,
    title: "Turn on two-factor sign-in",
    text: "Add an authenticator app for extra protection.",
  },
];

export default function DashboardPage() {
  return (
    <>
      <TodayHeading />
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="shadow-soft lg:col-span-2">
          <CardHeader>
            <CardTitle>Get set up</CardTitle>
            <CardDescription>A couple of things worth doing first.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {setupLinks.map(({ href, icon: Icon, title, text }) => (
              <Link
                key={href}
                href={href}
                className="flex min-h-14 items-center gap-3 rounded-2xl border px-3 py-2.5 transition-colors hover:bg-accent/60"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-medium">{title}</span>
                  <span className="block text-xs text-muted-foreground">{text}</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            ))}
          </CardContent>
        </Card>
        <div className="lg:col-span-3">
          <PlannedFeature item={item} />
        </div>
      </div>
    </>
  );
}
