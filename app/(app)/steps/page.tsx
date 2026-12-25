import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { StepsView } from "@/components/steps/steps-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/steps")!;

export const metadata: Metadata = { title: item.title };

export default function StepsPage() {
  return (
    <>
      <PageHeader item={item} />
      <StepsView />
    </>
  );
}
