import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { DiaryView } from "@/components/medication/diary-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/diary")!;

export const metadata: Metadata = { title: item.title };

export default function Page() {
  return (
    <>
      <PageHeader item={item} />
      <DiaryView />
    </>
  );
}
