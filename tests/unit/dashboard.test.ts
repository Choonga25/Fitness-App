import { describe, expect, it } from "vitest";
import { dashboardCards, moveCard, resolveLayout, setCardHidden, weightSummary } from "@/lib/domain/dashboard";

describe("dashboard layout", () => {
  it("starts with every card shown in the default order", () => {
    expect(resolveLayout([]).map((i) => i.id)).toEqual(dashboardCards.map((c) => c.id));
    expect(resolveLayout(null).every((i) => !i.hidden)).toBe(true);
  });

  it("keeps the saved order, drops unknown and repeated cards, and appends new ones", () => {
    const layout = resolveLayout([
      { id: "body_weight", hidden: true },
      { id: "nope", hidden: false },
      { id: "nutrition", hidden: false },
      { id: "body_weight", hidden: false },
    ]);
    expect(layout.slice(0, 3)).toEqual([
      { id: "body_weight", hidden: true },
      { id: "nutrition", hidden: false },
      { id: "quick_actions", hidden: false },
    ]);
    expect(layout).toHaveLength(dashboardCards.length);
  });

  it("moves and hides cards", () => {
    const start = resolveLayout([]);
    expect(
      moveCard(start, "quick_actions", -1)
        .slice(0, 2)
        .map((i) => i.id),
    ).toEqual(["quick_actions", "nutrition"]);
    expect(moveCard(start, "nutrition", -1)).toEqual(start);
    expect(moveCard(start, "medication", 1)).toEqual(start);
    expect(setCardHidden(start, "goal", true).find((i) => i.id === "goal")?.hidden).toBe(true);
  });

  it("moves past hidden cards so each move is visible", () => {
    const layout = setCardHidden(resolveLayout([]), "quick_actions", true);
    // nutrition, [quick_actions hidden], goal, ...
    const moved = moveCard(layout, "goal", -1).map((i) => i.id);
    expect(moved.slice(0, 3)).toEqual(["goal", "nutrition", "quick_actions"]);
    const down = moveCard(layout, "nutrition", 1).map((i) => i.id);
    expect(down.slice(0, 3)).toEqual(["quick_actions", "goal", "nutrition"]);
  });
});

describe("weightSummary", () => {
  const today = "2026-12-19";

  it("returns nulls without readings", () => {
    expect(weightSummary([], today)).toEqual({ latest: null, average7: null, change7: null, count7: 0 });
  });

  it("averages the last seven days and compares with the seven before", () => {
    const s = weightSummary(
      [
        { date: "2026-12-06", value: 90 }, // 13 days ago: previous week
        { date: "2026-12-12", value: 88 }, // 7 days ago: previous week
        { date: "2026-12-13", value: 87 }, // 6 days ago: this week
        { date: "2026-12-19", value: 86 },
        { date: "2026-12-20", value: 1 }, // future, ignored
      ],
      today,
    );
    expect(s.latest).toEqual({ date: "2026-12-19", value: 86 });
    expect(s.average7).toBe(86.5);
    expect(s.change7).toBe(-2.5);
    expect(s.count7).toBe(2);
  });

  it("has no change when the earlier week has no readings", () => {
    expect(weightSummary([{ date: today, value: 80 }], today).change7).toBeNull();
  });
});
