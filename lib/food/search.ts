import "server-only";

import { searchOpenFoodFacts } from "@/lib/integrations/openfoodfacts";
import { searchUsda } from "@/lib/integrations/usda";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { getSupabaseServerClient } from "@/lib/supabase/server";
import { createRateLimiter } from "./rate-limit";
import { isFresh, likePattern, rankExternal } from "./search-helpers";
import { FOOD_COLUMNS, toFoodRow, type FoodRow, type NormalisedFood } from "./types";

type UserClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;
type CacheSource = "open_food_facts" | "usda";

// Stay under Open Food Facts' 10 searches a minute; USDA allows far more.
const offLimiter = createRateLimiter(8, 60_000);
const usdaLimiter = createRateLimiter(30, 60_000);
const TIMEOUT_MS = 8000;

export interface FoodSearchResult {
  yours: FoodRow[];
  database: FoodRow[];
  notices: string[];
}

/**
 * Searches your own foods first, then Open Food Facts (Australian products
 * first) and USDA generic foods, through a shared one-week cache (§7, §30).
 */
export async function searchFoods(supabase: UserClient, userId: string, query: string): Promise<FoodSearchResult> {
  const pattern = likePattern(query);
  const notices: string[] = [];

  const { data: own } = await supabase
    .from("foods")
    .select(FOOD_COLUMNS)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .eq("is_archived", false)
    .or(`name.ilike.${quote(pattern)},brand.ilike.${quote(pattern)}`)
    .order("name")
    .limit(20);

  const [off, usda] = await Promise.all([
    cached("open_food_facts", query, async () => {
      if (!process.env.FOOD_API_CONTACT) {
        notices.push("Open Food Facts isn't set up yet (FOOD_API_CONTACT is missing).");
        return null;
      }
      if (!offLimiter.tryTake()) {
        notices.push("Open Food Facts limits how often it can be searched. Try again in a minute.");
        return null;
      }
      const signal = AbortSignal.timeout(TIMEOUT_MS);
      const au = await searchOpenFoodFacts(query, { australiaOnly: true, signal });
      if (au.length >= 8 || !offLimiter.tryTake()) return au;
      const world = await searchOpenFoodFacts(query, { australiaOnly: false, signal: AbortSignal.timeout(TIMEOUT_MS) });
      return [...au, ...world];
    }).catch(() => {
      notices.push("Couldn't reach Open Food Facts. Showing your foods and anything saved earlier.");
      return [] as NormalisedFood[];
    }),
    cached("usda", query, async () => {
      const key = process.env.USDA_API_KEY;
      if (!key) {
        notices.push("USDA FoodData Central isn't set up yet (USDA_API_KEY is missing).");
        return null;
      }
      if (!usdaLimiter.tryTake()) return null;
      return searchUsda(query, key, AbortSignal.timeout(TIMEOUT_MS));
    }).catch(() => {
      notices.push("Couldn't reach USDA FoodData Central.");
      return [] as NormalisedFood[];
    }),
  ]);

  const external = rankExternal([...off, ...usda]).slice(0, 40);
  let database = await saveExternalFoods(external);
  if (database.length === 0) {
    // Fall back to foods saved from earlier searches.
    const { data } = await supabase
      .from("foods")
      .select(FOOD_COLUMNS)
      .is("user_id", null)
      .is("deleted_at", null)
      .or(`name.ilike.${quote(pattern)},brand.ilike.${quote(pattern)}`)
      .limit(20);
    database = (data ?? []).map((r) => toFoodRow(r as Record<string, unknown>));
  }

  return { yours: (own ?? []).map((r) => toFoodRow(r as Record<string, unknown>)), database, notices };
}

/** PostgREST filter values containing commas or brackets must be quoted. */
function quote(value: string): string {
  return `"${value.replace(/"/g, '\\"')}"`;
}

/** Returns a fresh cached response, or fetches, stores and returns a new one. */
async function cached(
  source: CacheSource,
  query: string,
  fetcher: () => Promise<NormalisedFood[] | null>,
): Promise<NormalisedFood[]> {
  const admin = getSupabaseAdminClient();
  const { data: hit } = await admin
    .from("food_search_cache")
    .select("response, fetched_at")
    .eq("source", source)
    .eq("query_key", query)
    .maybeSingle();
  if (hit && isFresh(hit.fetched_at as string)) return hit.response as NormalisedFood[];

  const fresh = await fetcher();
  if (fresh === null) return (hit?.response as NormalisedFood[] | undefined) ?? [];
  await admin
    .from("food_search_cache")
    .upsert(
      { source, query_key: query, response: fresh, fetched_at: new Date().toISOString() },
      { onConflict: "source,query_key" },
    );
  return fresh;
}

/**
 * Saves API results as built-in foods (user_id null) so diary entries can
 * point at them, refreshing values for foods already saved. Returns the rows
 * in the same order.
 */
export async function saveExternalFoods(foods: NormalisedFood[]): Promise<FoodRow[]> {
  if (foods.length === 0) return [];
  const admin = getSupabaseAdminClient();
  const now = new Date().toISOString();
  const bySource = new Map<string, string[]>();
  for (const f of foods) bySource.set(f.source, [...(bySource.get(f.source) ?? []), f.source_ref!]);

  const existing = new Map<string, string>();
  for (const [source, refs] of bySource) {
    const { data } = await admin
      .from("foods")
      .select("id, source, source_ref")
      .is("user_id", null)
      .eq("source", source)
      .in("source_ref", refs);
    for (const row of data ?? []) existing.set(`${row.source}:${row.source_ref}`, row.id as string);
  }

  const toInsert = foods.filter((f) => !existing.has(`${f.source}:${f.source_ref}`));
  if (toInsert.length) {
    const { data } = await admin
      .from("foods")
      .insert(toInsert.map((f) => ({ ...f, user_id: null, source_fetched_at: now })))
      .select("id, source, source_ref");
    for (const row of data ?? []) existing.set(`${row.source}:${row.source_ref}`, row.id as string);
  }
  const toUpdate = foods.filter((f) => !toInsert.includes(f));
  await Promise.all(
    toUpdate.map((f) =>
      admin
        .from("foods")
        .update({ ...f, source_fetched_at: now })
        .eq("id", existing.get(`${f.source}:${f.source_ref}`)!),
    ),
  );

  const ids = foods.map((f) => existing.get(`${f.source}:${f.source_ref}`)).filter((id): id is string => !!id);
  if (ids.length === 0) return [];
  const { data: rows } = await admin.from("foods").select(FOOD_COLUMNS).in("id", ids);
  const byId = new Map((rows ?? []).map((r) => [r.id as string, toFoodRow(r as Record<string, unknown>)]));
  return ids.map((id) => byId.get(id)).filter((r): r is FoodRow => !!r);
}
