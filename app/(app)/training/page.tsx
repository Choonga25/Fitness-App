import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { TrainingView } from "@/components/training/training-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/training")!;

export const metadata: Metadata = { title: item.title };

export default function TrainingPage() {
  return (
    <>
      <PageHeader item={item} />
      <TrainingView />
    </>
  );
}
