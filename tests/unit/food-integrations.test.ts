import { describe, expect, it } from "vitest";
import offSearch from "../fixtures/food/off-search.json";
import usdaSearch from "../fixtures/food/usda-search.json";
import { offSearchUrl, offUserAgent, parseOffProduct, type OffProduct } from "@/lib/integrations/openfoodfacts";
import { classifyPreparation, parseUsdaFood, type UsdaFood } from "@/lib/integrations/usda";

// Fixtures are made-up data in the APIs' shape (tests/fixtures/food/README.md).
const off = (offSearch.products as OffProduct[]).map(parseOffProduct);
const usda = (usdaSearch.foods as UsdaFood[]).map(parseUsdaFood);

describe("Open Food Facts", () => {
  it("maps a product and keeps missing nutrients missing", () => {
    expect(off[0]).toMatchObject({
      source: "open_food_facts",
      source_ref: "9300000000017",
      barcode: "9300000000017",
      name: "Test Greek Yoghurt",
      brand: "Test Dairy Co",
      basis: "per_100g",
      energy_kcal: 97,
      protein_g: 9.1,
      fat_g: 5,
      fibre_g: null,
      sodium_mg: 40,
      serving_size: 170,
      serving_label: "170 g",
      data_quality: "user_entered",
      raw_or_cooked: "as_sold",
    });
    expect(off[0]!.source_url).toBe("https://world.openfoodfacts.org/product/9300000000017");
  });
  it("converts kJ only when kcal isn't given, and spots drinks", () => {
    expect(off[1]!.energy_kcal).toBeCloseTo(43.02, 2);
    expect(off[1]!.basis).toBe("per_100ml");
    expect(off[1]!.protein_g).toBeNull();
  });
  it("doesn't treat short internal codes as barcodes", () => {
    expect(off[2]!.barcode).toBeNull();
  });
  it("drops products with no name, no nutrition or impossible values", () => {
    expect(off.slice(3)).toEqual([null, null, null]);
  });
  it("builds a search request with the Australia filter and a contact User-Agent", () => {
    const url = new URL(offSearchUrl("greek yoghurt", { australiaOnly: true }));
    expect(url.pathname).toBe("/cgi/search.pl");
    expect(url.searchParams.get("search_terms")).toBe("greek yoghurt");
    expect(url.searchParams.get("tag_0")).toBe("australia");
    expect(new URL(offSearchUrl("x", { australiaOnly: false })).searchParams.has("tag_0")).toBe(false);
    expect(offUserAgent("owner@example.test")).toBe("GetJacked/0.1 (owner@example.test)");
    expect(() => offUserAgent("")).toThrow(/FOOD_API_CONTACT/);
  });
});

describe("USDA FoodData Central", () => {
  it("maps nutrients by number, using Atwater energy when kcal isn't listed", () => {
    expect(usda[0]).toMatchObject({
      source: "usda",
      source_ref: "100001",
      data_quality: "verified",
      energy_kcal: 118,
      protein_g: 22.5,
      fat_g: 2.6,
      carbs_g: null,
      sodium_mg: 50,
      raw_or_cooked: "raw",
    });
    expect(usda[1]).toMatchObject({ energy_kcal: 165, protein_g: 31, carbs_g: 0, raw_or_cooked: "cooked" });
  });
  it("drops foods with no energy or macros", () => {
    expect(usda[2]).toBeNull();
  });
  it("tells raw and cooked apart", () => {
    expect(classifyPreparation("Rice, white, long-grain, regular, raw, enriched")).toBe("raw");
    expect(classifyPreparation("Beef, ground, 85% lean, pan-broiled")).toBe("cooked");
    expect(classifyPreparation("Beef, ground, patty, broiled")).toBe("cooked");
    expect(classifyPreparation("Apples, fuji, with skin")).toBe(null);
  });
});
