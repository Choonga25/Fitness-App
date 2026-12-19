import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { diagramRegionIds } from "@/components/exercises/muscle-diagram";

describe("muscle diagram", () => {
  it("draws every region the muscle groups refer to", () => {
    // The muscle groups and their region ids are seeded in this migration.
    const sql = readFileSync("supabase/migrations/20261215000700_reference_data.sql", "utf8");
    const regions = [...sql.matchAll(/array\[([^\]]+)\]/g)].flatMap((m) =>
      m[1].split(",").map((s) => s.trim().replace(/'/g, "")),
    );
    expect(regions.length).toBeGreaterThan(30);
    for (const id of regions) expect(diagramRegionIds).toContain(id);
  });
});
