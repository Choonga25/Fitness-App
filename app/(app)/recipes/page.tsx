import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { RecipesView } from "@/components/recipes/recipes-view";
import { Skeleton } from "@/components/ui/skeleton";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/recipes")!;

export const metadata: Metadata = { title: item.title };

export default function Page() {
  return (
    <>
      <PageHeader item={item} />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
        <RecipesView />
      </Suspense>
    </>
  );
}
