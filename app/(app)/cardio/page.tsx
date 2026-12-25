import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { CardioView } from "@/components/cardio/cardio-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/cardio")!;

export const metadata: Metadata = { title: item.title };

export default function CardioPage() {
  return (
    <>
      <PageHeader item={item} />
      <CardioView />
    </>
  );
}
