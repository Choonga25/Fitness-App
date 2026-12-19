import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { GoalsView } from "@/components/goals/goals-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/goals")!;

export const metadata: Metadata = { title: item.title };

export default function GoalsPage() {
  return (
    <>
      <PageHeader item={item} />
      <GoalsView />
    </>
  );
}
