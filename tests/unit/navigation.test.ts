import { describe, expect, it } from "vitest";
import { allNavItems, findNavItem, mobilePrimaryHrefs, navGroups, visibleGroups } from "@/lib/navigation";

describe("navigation", () => {
  it("has exactly the 17 main pages from spec §5", () => {
    expect(allNavItems.map((i) => i.title)).toEqual([
      "Dashboard",
      "Calendar",
      "Nutrition",
      "Meal Planner",
      "Recipe Library",
      "Shopping List",
      "Training",
      "Exercise Library",
      "Cardio",
      "Steps",
      "Body Progress",
      "Progress Photos",
      "Injection Diary",
      "Analytics",
      "Goals & Calculators",
      "Coach Reports",
      "Settings",
    ]);
  });
  it("uses unique routes", () => {
    const hrefs = allNavItems.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
  it("groups pages into a few categories", () => {
    expect(navGroups.length).toBeLessThanOrEqual(6);
  });
  it("keeps the mobile bar to destinations that exist", () => {
    for (const href of mobilePrimaryHrefs) expect(findNavItem(href)).toBeDefined();
  });
  it("matches nested routes to their page", () => {
    expect(findNavItem("/training/session/123")?.title).toBe("Training");
  });
  it("marks the injection diary as sensitive and can hide it", () => {
    expect(findNavItem("/diary")?.sensitive).toBe(true);
    const hidden = visibleGroups(["/diary"]).flatMap((g) => g.items);
    expect(hidden.find((i) => i.href === "/diary")).toBeUndefined();
    expect(hidden).toHaveLength(16);
  });
});
