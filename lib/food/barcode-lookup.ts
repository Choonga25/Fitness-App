import "server-only";

import { fetchOffProduct } from "@/lib/integrations/openfoodfacts";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { getSupabaseServerClient } from "@/lib/supabase/server";
import { barcodeVariants } from "./barcode";
import { createRateLimiter } from "./rate-limit";
import { saveExternalFoods } from "./search";
import { isFresh } from "./search-helpers";
import { FOOD_COLUMNS, toFoodRow, type FoodRow, type NormalisedFood } from "./types";

type UserClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;

// Open Food Facts allows 15 product reads a minute.
const productLimiter = createRateLimiter(12, 60_000);

export type BarcodeLookup =
  { status: "found"; food: FoodRow } | { status: "not_found" } | { status: "unavailable"; message: string };

/**
 * Finds a product by barcode: your own foods first, then foods already saved
 * from Open Food Facts, then a live Open Food Facts lookup (§7). Results,
 * including "not found", are cached.
 */
export async function lookupBarcode(supabase: UserClient, userId: string, code: string): Promise<BarcodeLookup> {
  const variants = barcodeVariants(code);

  const { data: own } = await supabase
    .from("foods")
    .select(FOOD_COLUMNS)
    .eq("user_id", userId)
    .in("barcode", variants)
    .is("deleted_at", null)
    .eq("is_archived", false)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (own) return { status: "found", food: toFoodRow(own as Record<string, unknown>) };

  const { data: saved } = await supabase
    .from("foods")
    .select(FOOD_COLUMNS)
    .is("user_id", null)
    .in("barcode", variants)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  if (saved) return { status: "found", food: toFoodRow(saved as Record<string, unknown>) };

  const admin = getSupabaseAdminClient();
  const key = `barcode:${code}`;
  const { data: cached } = await admin
    .from("food_search_cache")
    .select("response, fetched_at")
    .eq("source", "open_food_facts")
    .eq("query_key", key)
    .maybeSingle();
  if (cached && isFresh(cached.fetched_at as string) && (cached.response as { notFound?: boolean }).notFound) {
    return { status: "not_found" };
  }

  if (!process.env.FOOD_API_CONTACT) {
    return { status: "unavailable", message: "Open Food Facts isn't set up yet (FOOD_API_CONTACT is missing)." };
  }
  if (!productLimiter.tryTake()) {
    return {
      status: "unavailable",
      message: "Open Food Facts limits how often it can be used. Try again in a minute.",
    };
  }

  let product: NormalisedFood | null;
  try {
    product = await fetchOffProduct(code, AbortSignal.timeout(8000));
  } catch {
    return {
      status: "unavailable",
      message: "Couldn't reach Open Food Facts. Check your connection or type the label in.",
    };
  }

  await admin.from("food_search_cache").upsert(
    {
      source: "open_food_facts",
      query_key: key,
      response: product ? { product } : { notFound: true },
      fetched_at: new Date().toISOString(),
    },
    { onConflict: "source,query_key" },
  );
  if (!product) return { status: "not_found" };
  // Keep the barcode that was scanned so the next scan finds the saved food.
  const [row] = await saveExternalFoods([{ ...product, barcode: product.barcode ?? code }]);
  return row ? { status: "found", food: row } : { status: "not_found" };
}
