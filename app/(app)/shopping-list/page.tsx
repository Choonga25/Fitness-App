import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ShoppingPage } from "@/components/shopping/shopping-page";
import { Skeleton } from "@/components/ui/skeleton";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/shopping-list")!;

export const metadata: Metadata = { title: item.title };

export default function Page() {
  return (
    <>
      <div data-print-hide>
        <PageHeader item={item} />
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
        <ShoppingPage />
      </Suspense>
    </>
  );
}
