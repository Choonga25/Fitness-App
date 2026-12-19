import type { NormalisedFood } from "./types";

/** Cached API responses are reused for a week. */
export const SEARCH_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Lower-case, trimmed, single-spaced. Returns null if too short or long to search. */
export function normaliseQuery(raw: string): string | null {
  const q = raw.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  if (q.length < 2 || q.length > 80) return null;
  return q;
}

/** Escapes % and _ for a Postgres ILIKE pattern. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function isFresh(fetchedAt: string, now = Date.now()): boolean {
  return now - Date.parse(fetchedAt) < SEARCH_CACHE_TTL_MS;
}

const key = (f: Pick<NormalisedFood, "source" | "source_ref">) => `${f.source}:${f.source_ref}`;

export function dedupe<T extends Pick<NormalisedFood, "source" | "source_ref">>(foods: readonly T[]): T[] {
  const seen = new Set<string>();
  return foods.filter((f) => {
    if (!f.source_ref) return true;
    const k = key(f);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Orders database results: Australian products first (§7), then generic
 * USDA foods, then everything else, keeping each source's own relevance order.
 */
export function rankExternal<T extends Pick<NormalisedFood, "source" | "countries" | "source_ref">>(
  foods: readonly T[],
): T[] {
  const group = (f: T) => (f.countries.includes("en:australia") ? 0 : f.source === "usda" ? 1 : 2);
  return dedupe(foods)
    .map((f, i) => ({ f, i }))
    .sort((a, b) => group(a.f) - group(b.f) || a.i - b.i)
    .map(({ f }) => f);
}
