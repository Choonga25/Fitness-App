import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/lib/food/rate-limit";
import { dedupe, isFresh, likePattern, normaliseQuery, rankExternal } from "@/lib/food/search-helpers";

describe("food search helpers", () => {
  it("normalises queries and rejects ones too short or long", () => {
    expect(normaliseQuery("  Greek   YOGHURT ")).toBe("greek yoghurt");
    expect(normaliseQuery("a")).toBeNull();
    expect(normaliseQuery("x".repeat(81))).toBeNull();
  });
  it("escapes wildcards for ILIKE", () => {
    expect(likePattern("100%_pure")).toBe("%100\\%\\_pure%");
  });
  it("treats cache entries older than a week as stale", () => {
    const now = Date.parse("2026-12-19T00:00:00Z");
    expect(isFresh("2026-12-13T00:00:00Z", now)).toBe(true);
    expect(isFresh("2026-12-11T00:00:00Z", now)).toBe(false);
  });
  it("puts Australian products first, then USDA, then the rest, without duplicates", () => {
    const foods: { source: "open_food_facts" | "usda"; source_ref: string; countries: string[] }[] = [
      { source: "open_food_facts", source_ref: "1", countries: ["en:france"] },
      { source: "usda", source_ref: "2", countries: ["en:united-states"] },
      { source: "open_food_facts", source_ref: "3", countries: ["en:australia"] },
      { source: "open_food_facts", source_ref: "3", countries: ["en:australia"] },
    ];
    expect(rankExternal(foods).map((f) => f.source_ref)).toEqual(["3", "2", "1"]);
    expect(dedupe(foods)).toHaveLength(3);
  });
});

describe("rate limiter", () => {
  it("allows up to the limit per window", () => {
    let t = 0;
    const limiter = createRateLimiter(2, 60_000, () => t);
    expect(limiter.tryTake()).toBe(true);
    expect(limiter.tryTake()).toBe(true);
    expect(limiter.tryTake()).toBe(false);
    expect(limiter.tryTake("other")).toBe(true);
    t = 60_001;
    expect(limiter.tryTake()).toBe(true);
  });
});
