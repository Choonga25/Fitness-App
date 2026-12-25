"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PricesView } from "@/components/prices/prices-view";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ShoppingListsView } from "./shopping-lists-view";

/** Shopping List page: lists made from meal plans, and the grocery prices behind their costs (§11). */
export function ShoppingPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = params.get("tab") === "prices" ? "prices" : "lists";
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => router.replace(v === "prices" ? `${pathname}?tab=prices` : pathname, { scroll: false })}
      className="space-y-4"
    >
      <TabsList className="h-11 w-full sm:w-auto" data-print-hide>
        <TabsTrigger value="lists" className="px-3">
          Lists
        </TabsTrigger>
        <TabsTrigger value="prices" className="px-3">
          Grocery prices
        </TabsTrigger>
      </TabsList>
      <TabsContent value="lists">
        <ShoppingListsView />
      </TabsContent>
      <TabsContent value="prices">
        <PricesView />
      </TabsContent>
    </Tabs>
  );
}
