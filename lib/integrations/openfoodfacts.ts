/**
 * Open Food Facts (https://world.openfoodfacts.org), a community database of
 * packaged foods under the Open Database Licence. Their API requires a
 * User-Agent with an app name and contact email, allows 10 searches a minute
 * and doesn't allow search-as-you-type, so searches run on submit through
 * our server and are cached (§7, §30).
 */
import { appConfig } from "@/config/app.config";
import { kjToKcal } from "@/lib/domain/units";
import type { NormalisedFood } from "@/lib/food/types";

export const OFF_BASE_URL = "https://world.openfoodfacts.org";

export const OFF_FIELDS = [
  "code",
  "product_name",
  "product_name_en",
  "generic_name",
  "brands",
  "countries_tags",
  "quantity",
  "product_quantity_unit",
  "serving_size",
  "serving_quantity",
  "serving_quantity_unit",
  "nutrition_data_per",
  "nutriments",
].join(",");

export interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  countries_tags?: string[];
  quantity?: string;
  product_quantity_unit?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutrition_data_per?: string;
  nutriments?: Record<string, number | string | undefined>;
}

export function offUserAgent(contact = appConfig.foodApiContact): string {
  if (!contact) throw new Error("FOOD_API_CONTACT isn't set. Open Food Facts requires a contact email.");
  return `${appConfig.name}/0.1 (${contact})`;
}

export function offSearchUrl(query: string, opts: { australiaOnly: boolean; pageSize?: number }): string {
  const params = new URLSearchParams({
    search_terms: query,
    search_simple: "1",
    action: "process",
    json: "1",
    page_size: String(opts.pageSize ?? 24),
    fields: OFF_FIELDS,
  });
  if (opts.australiaOnly) {
    params.set("tagtype_0", "countries");
    params.set("tag_contains_0", "contains");
    params.set("tag_0", "australia");
  }
  return `${OFF_BASE_URL}/cgi/search.pl?${params}`;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const round = (v: number | null, d = 2) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

/**
 * Converts an Open Food Facts product into the app's shape. Returns null when
 * the product has no name or no nutrition values per 100 g/ml at all. Values
 * the product doesn't list stay null.
 */
export function parseOffProduct(p: OffProduct): NormalisedFood | null {
  const name = (p.product_name || p.product_name_en || p.generic_name || "").trim();
  if (!name || !p.code) return null;
  const n = p.nutriments ?? {};

  // kcal as given; otherwise converted from kJ, which is an exact unit conversion.
  const kcal = num(n["energy-kcal_100g"]);
  const kj = num(n["energy-kj_100g"]) ?? (n["energy_unit"] === "kJ" ? num(n["energy_100g"]) : null);
  const energy = kcal ?? (kj !== null ? kjToKcal(kj) : null);
  const sodiumG = num(n["sodium_100g"]);

  const food: NormalisedFood = {
    source: "open_food_facts",
    source_ref: p.code,
    source_url: `${OFF_BASE_URL}/product/${encodeURIComponent(p.code)}`,
    // Community-entered from labels: shown as "Open Food Facts (community)", not as verified.
    data_quality: "user_entered",
    barcode: /^[0-9]{6,14}$/.test(p.code) ? p.code : null,
    name: name.slice(0, 200),
    brand: p.brands?.split(",")[0]?.trim() || null,
    countries: (p.countries_tags ?? []).slice(0, 20),
    basis: isLiquid(p) ? "per_100ml" : "per_100g",
    energy_kcal: round(energy),
    protein_g: round(num(n["proteins_100g"])),
    carbs_g: round(num(n["carbohydrates_100g"])),
    fat_g: round(num(n["fat_100g"])),
    fibre_g: round(num(n["fiber_100g"])),
    sugar_g: round(num(n["sugars_100g"])),
    sodium_mg: sodiumG === null ? null : round(sodiumG * 1000),
    serving_size: num(p.serving_quantity) && num(p.serving_quantity)! > 0 ? num(p.serving_quantity) : null,
    serving_label: p.serving_size?.trim().slice(0, 80) || null,
    raw_or_cooked: "as_sold",
  };

  const hasAny = [food.energy_kcal, food.protein_g, food.carbs_g, food.fat_g].some((v) => v !== null);
  if (!hasAny) return null;
  // Per-100 g values outside physical limits mean bad data; drop the product rather than guess.
  if ([food.protein_g, food.carbs_g, food.fat_g, food.fibre_g, food.sugar_g].some((v) => v !== null && v > 100)) {
    return null;
  }
  if (food.energy_kcal !== null && food.energy_kcal > 950) return null;
  return food;
}

function isLiquid(p: OffProduct): boolean {
  if (p.product_quantity_unit) return p.product_quantity_unit.toLowerCase() === "ml";
  return /\d\s*(ml|l|cl)\b/i.test(p.quantity ?? "");
}

export const isAustralian = (f: Pick<NormalisedFood, "countries">) => f.countries.includes("en:australia");

/** Searches Open Food Facts. Throws on network or HTTP errors. */
export async function searchOpenFoodFacts(
  query: string,
  opts: { australiaOnly: boolean; signal?: AbortSignal },
): Promise<NormalisedFood[]> {
  const res = await fetch(offSearchUrl(query, opts), {
    headers: { "User-Agent": offUserAgent(), Accept: "application/json" },
    signal: opts.signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Open Food Facts search failed (${res.status})`);
  const body = (await res.json()) as { products?: OffProduct[] };
  return (body.products ?? []).map(parseOffProduct).filter((f): f is NormalisedFood => f !== null);
}

export function offProductUrl(barcode: string): string {
  return `${OFF_BASE_URL}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}`;
}

/**
 * Looks up one product by barcode (15 product reads a minute allowed).
 * Returns null when Open Food Facts doesn't have it or it has no usable
 * nutrition. Throws on network or server errors.
 */
export async function fetchOffProduct(barcode: string, signal?: AbortSignal): Promise<NormalisedFood | null> {
  const res = await fetch(offProductUrl(barcode), {
    headers: { "User-Agent": offUserAgent(), Accept: "application/json" },
    signal,
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts product lookup failed (${res.status})`);
  const body = (await res.json()) as { status?: number; product?: OffProduct };
  if (body.status !== 1 || !body.product) return null;
  return parseOffProduct({ ...body.product, code: body.product.code ?? barcode });
}
