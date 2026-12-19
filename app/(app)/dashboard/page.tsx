import type { Metadata } from "next";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { TodayHeading } from "@/components/dashboard/today-heading";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/dashboard")!;

export const metadata: Metadata = { title: item.title };

export default function DashboardPage() {
  return (
    <>
      <TodayHeading />
      <DashboardView />
    </>
  );
}
