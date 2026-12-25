import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { PhotosView } from "@/components/photos/photos-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/photos")!;

export const metadata: Metadata = { title: item.title };

export default function Page() {
  return (
    <>
      <PageHeader item={item} />
      <PhotosView />
    </>
  );
}
