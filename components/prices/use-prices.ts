"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { choosePrice, type PriceOption } from "@/lib/domain/costs";
import {
  PRODUCT_COLUMNS,
  TYPICAL_SLUG,
  priceOptionsByFood,
  toProduct,
  type ProductRow,
  type Supermarket,
} from "@/lib/prices/data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface PriceData {
  userId: string;
  supermarkets: Supermarket[];
  /** Real stores you can record prices for (Coles, Woolworths, Aldi and any of your own). */
  stores: Supermarket[];
  products: ProductRow[];
  preferred: string[];
  options: Map<string, PriceOption[]>;
  chosen: Map<string, PriceOption | null>;
}

/** Grocery products, their price history and your preferred supermarkets (§11). */
export function usePrices() {
  const [data, setData] = useState<PriceData | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    (async () => {
      const [claims, markets, products, prefs] = await Promise.all([
        supabase.auth.getClaims(),
        supabase.from("supermarkets").select("id, name, slug, search_url_template, sort_order").order("sort_order"),
        supabase.from("grocery_products").select(PRODUCT_COLUMNS).limit(5000),
        supabase.from("meal_plan_preferences").select("preferred_supermarket_ids").maybeSingle(),
      ]);
      if (cancelled) return;
      if (markets.error || products.error)
        toast.error("Couldn't load grocery prices. Check your connection and refresh.");
      const userId = (claims.data?.claims?.sub as string | undefined) ?? "";
      const supermarkets = (markets.data ?? []) as Supermarket[];
      const rows = ((products.data ?? []) as Record<string, unknown>[]).map(toProduct);
      const preferred = (prefs.data?.preferred_supermarket_ids as string[] | undefined) ?? [];
      const options = priceOptionsByFood(rows, new Map(supermarkets.map((s) => [s.id, s])), userId);
      const chosen = new Map([...options].map(([foodId, list]) => [foodId, choosePrice(list, preferred)]));
      setData({
        userId,
        supermarkets,
        stores: supermarkets.filter((s) => s.slug !== TYPICAL_SLUG),
        products: rows,
        preferred,
        options,
        chosen,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [version]);

  /** The price used for a food: your own first, then preferred stores, then starter estimates. */
  const priceFor = (foodId: string): PriceOption | null => data?.chosen.get(foodId) ?? null;

  return { data, reload, priceFor };
}
