import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { CalendarView } from "@/components/calendar/calendar-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/calendar")!;

export const metadata: Metadata = { title: item.title };

export default function Page() {
  return (
    <>
      <PageHeader item={item} />
      <CalendarView />
    </>
  );
}
