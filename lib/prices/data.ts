import type { PackUnit, PriceOption } from "@/lib/domain/costs";

export interface Supermarket {
  id: string;
  name: string;
  slug: string;
  search_url_template: string | null;
  sort_order: number;
}

/** The shared store that holds starter estimates. It isn't a real supermarket. */
export const TYPICAL_SLUG = "typical";

export const PRODUCT_COLUMNS =
  "id, user_id, food_id, supermarket_id, product_name, pack_size, pack_unit, shopping_category, foods(name, density_g_per_ml, each_g), grocery_prices(id, price_aud, source, is_estimate, recorded_on, created_at)";

export interface PriceHistoryRow {
  id: string;
  price_aud: number;
  source: string;
  is_estimate: boolean;
  recorded_on: string;
  created_at: string;
}

export interface ProductRow {
  id: string;
  user_id: string | null;
  food_id: string | null;
  supermarket_id: string;
  product_name: string;
  pack_size: number;
  pack_unit: PackUnit;
  shopping_category: string;
  food: { name: string; density_g_per_ml: number | null; each_g: number | null } | null;
  history: PriceHistoryRow[];
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function toProduct(r: Record<string, unknown>): ProductRow {
  const history = ((r.grocery_prices as Record<string, unknown>[] | null) ?? [])
    .map((p) => ({
      id: p.id as string,
      price_aud: Number(p.price_aud),
      source: p.source as string,
      is_estimate: !!p.is_estimate,
      recorded_on: p.recorded_on as string,
      created_at: p.created_at as string,
    }))
    .sort((a, b) => b.recorded_on.localeCompare(a.recorded_on) || b.created_at.localeCompare(a.created_at));
  return {
    id: r.id as string,
    user_id: (r.user_id as string | null) ?? null,
    food_id: (r.food_id as string | null) ?? null,
    supermarket_id: r.supermarket_id as string,
    product_name: r.product_name as string,
    pack_size: Number(r.pack_size),
    pack_unit: r.pack_unit as PackUnit,
    shopping_category: r.shopping_category as string,
    food: r.foods
      ? {
          name: (r.foods as Record<string, unknown>).name as string,
          density_g_per_ml: num((r.foods as Record<string, unknown>).density_g_per_ml),
          each_g: num((r.foods as Record<string, unknown>).each_g),
        }
      : null,
    history,
  };
}

/** Each product's latest price as a comparable option, grouped by food. */
export function priceOptionsByFood(
  products: ProductRow[],
  supermarkets: Map<string, Supermarket>,
  userId: string,
): Map<string, PriceOption[]> {
  const out = new Map<string, PriceOption[]>();
  for (const p of products) {
    const latest = p.history[0];
    if (!p.food_id || !latest) continue;
    const option: PriceOption = {
      productId: p.id,
      foodId: p.food_id,
      supermarketId: p.supermarket_id,
      supermarketName: supermarkets.get(p.supermarket_id)?.name ?? "Supermarket",
      productName: p.product_name,
      packSize: p.pack_size,
      packUnit: p.pack_unit,
      priceAud: latest.price_aud,
      source: latest.source,
      isEstimate: latest.is_estimate,
      recordedOn: latest.recorded_on,
      mine: p.user_id === userId,
    };
    out.set(p.food_id, [...(out.get(p.food_id) ?? []), option]);
  }
  return out;
}

/** A supermarket's public search page for a product, or null. No prices are fetched (§11). */
export function searchUrl(s: Supermarket | undefined, query: string): string | null {
  if (!s?.search_url_template) return null;
  return s.search_url_template.replace("{query}", encodeURIComponent(query));
}
