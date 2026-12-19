import { z } from "zod";
import { addDays, type IsoDate } from "./dates";

/** Dashboard cards in their default order (§6). */
export const dashboardCards = [
  { id: "nutrition", title: "Calories and macros" },
  { id: "quick_actions", title: "Quick actions" },
  { id: "goal", title: "Current goal" },
  { id: "activity", title: "Steps and cardio" },
  { id: "workout", title: "Today's workout" },
  { id: "weekly_training", title: "Weekly training" },
  { id: "body_weight", title: "Body weight" },
  { id: "planned_meals", title: "Today's planned meals" },
  { id: "medication", title: "Medication reminders" },
] as const;

export type DashboardCardId = (typeof dashboardCards)[number]["id"];
export interface LayoutItem {
  id: DashboardCardId;
  hidden: boolean;
}

const cardIds = dashboardCards.map((c) => c.id) as DashboardCardId[];

export const layoutSchema = z.array(z.object({ id: z.string(), hidden: z.boolean() }));

/**
 * The saved layout, cleaned up: unknown and repeated cards are dropped, and
 * cards added since the layout was saved are appended, shown, in their
 * default order.
 */
export function resolveLayout(saved: unknown): LayoutItem[] {
  const parsed = layoutSchema.safeParse(saved);
  const seen = new Set<string>();
  const items: LayoutItem[] = [];
  for (const item of parsed.success ? parsed.data : []) {
    if (!cardIds.includes(item.id as DashboardCardId) || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push({ id: item.id as DashboardCardId, hidden: item.hidden });
  }
  for (const id of cardIds) if (!seen.has(id)) items.push({ id, hidden: false });
  return items;
}

/**
 * Moves a card past the next shown card up (-1) or down (+1), so each press
 * visibly moves it. Hidden cards keep their places. A card already at the
 * end stays where it is.
 */
export function moveCard(layout: readonly LayoutItem[], id: DashboardCardId, direction: -1 | 1): LayoutItem[] {
  const from = layout.findIndex((i) => i.id === id);
  if (from < 0) return [...layout];
  let to = from + direction;
  while (to >= 0 && to < layout.length && layout[to].hidden) to += direction;
  if (to < 0 || to >= layout.length) return [...layout];
  const next = [...layout];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function setCardHidden(layout: readonly LayoutItem[], id: DashboardCardId, hidden: boolean): LayoutItem[] {
  return layout.map((i) => (i.id === id ? { ...i, hidden } : i));
}

export interface Reading {
  date: IsoDate;
  value: number;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * Latest weight, the average of readings in the last seven days (today
 * included), and the change from the seven days before that (§6, §19).
 * Each value is null when there aren't readings to work it out.
 */
export function weightSummary(readings: readonly Reading[], today: IsoDate) {
  const sorted = [...readings].filter((r) => r.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  const latest = sorted.at(-1) ?? null;
  const inRange = (from: IsoDate, to: IsoDate) =>
    sorted.filter((r) => r.date >= from && r.date <= to).map((r) => r.value);
  const avg7 = mean(inRange(addDays(today, -6), today));
  const prev7 = mean(inRange(addDays(today, -13), addDays(today, -7)));
  return {
    latest,
    average7: avg7,
    change7: avg7 !== null && prev7 !== null ? avg7 - prev7 : null,
    count7: inRange(addDays(today, -6), today).length,
  };
}
