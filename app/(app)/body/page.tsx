import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { BodyView } from "@/components/body/body-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/body")!;

export const metadata: Metadata = { title: item.title };

export default function BodyPage() {
  return (
    <>
      <PageHeader item={item} />
      <BodyView />
    </>
  );
}
