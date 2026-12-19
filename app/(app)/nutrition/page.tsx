import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { NutritionView } from "@/components/food/nutrition-view";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/nutrition")!;

export const metadata: Metadata = { title: item.title };

export default function NutritionPage() {
  return (
    <>
      <PageHeader item={item} />
      <NutritionView />
    </>
  );
}
