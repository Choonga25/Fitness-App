import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { PricesView } from "@/components/prices/prices-view";
import { Card, CardContent } from "@/components/ui/card";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/shopping-list")!;

export const metadata: Metadata = { title: item.title };

export default function Page() {
  return (
    <>
      <PageHeader item={item} />
      <Card className="mb-4">
        <CardContent className="py-4 text-sm text-muted-foreground">
          Shopping lists built from your meal plans arrive in a later Phase 5 update. For now, keep your grocery prices
          up to date here. They drive the cost estimates on recipes.
        </CardContent>
      </Card>
      <PricesView />
    </>
  );
}
