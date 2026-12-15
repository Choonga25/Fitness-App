import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { PlannedFeature } from "@/components/common/planned-feature";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/shopping-list")!;

export const metadata: Metadata = { title: item.title };

export default function Page() {
  return (
    <>
      <PageHeader item={item} />
      <PlannedFeature item={item} />
    </>
  );
}
