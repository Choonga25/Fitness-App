/**
 * Deterministic meal planning engine (PROJECT_SPEC.md §9).
 *
 * The day plan is a small mixed-integer programme solved by HiGHS:
 * choose one recipe per meal slot and a serving size in quarter steps
 * (0.5 to 2.5 servings), to keep calories, protein, carbs and fat inside the
 * owner's tolerance bands and as close to target as possible. This file only
 * builds the model and reads the answer; the solver is passed in, so the same
 * code runs in a browser worker and in unit tests.
 *
 * The totals returned are always recalculated from the chosen recipes, never
 * taken from the solver, and nothing is called "on target" unless it is
 * inside the band.
 */
import type { Difficulty, RecipeCategory } from "./recipes";

export type Nutrient = "kcal" | "protein" | "carbs" | "fat";
export const nutrients: Nutrient[] = ["kcal", "protein", "carbs", "fat"];
export const nutrientLabels: Record<Nutrient, string> = {
  kcal: "Calories",
  protein: "Protein",
  carbs: "Carbs",
  fat: "Fat",
};

export type Priority = "balanced" | "protein" | "calories";
export type SlotType = "breakfast" | "main" | "snack";
export const slotTypeLabels: Record<SlotType, string> = { breakfast: "Breakfast", main: "Main meal", snack: "Snack" };

export interface Targets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface Tolerances {
  /** Calories may be this many percent either side of target. */
  kcalPct: number;
  /** Protein may be up to this many percent over target, never under. */
  proteinOverPct: number;
  /** Carbs and fat may be this many percent either side of target. */
  macroPct: number;
}
export const defaultTolerances: Tolerances = { kcalPct: 5, proteinOverPct: 10, macroPct: 10 };

export interface PlannerRecipe {
  id: string;
  title: string;
  categories: RecipeCategory[];
  difficulty: Difficulty | null;
  totalMinutes: number | null;
  allergens: string[];
  ingredientNames: string[];
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number | null;
  costPerServing: number | null;
}

export interface PlannerSettings {
  mealsPerDay: number;
  allergens: string[];
  disliked: string[];
  preferred: string[];
  preferredProteins: string[];
  available: string[];
  maxDifficulty: Difficulty;
  maxMinutes: number | null;
  excludedRecipeIds: string[];
  priority: Priority;
  tolerances: Tolerances;
  budgetMode: boolean;
}

export interface LockedMeal {
  slot: number;
  recipeId: string;
  servings: number;
}

export interface DayRequest {
  targets: Targets;
  settings: PlannerSettings;
  recipes: PlannerRecipe[];
  /** Changing the seed gives a different plan of the same quality; the same seed gives the same plan. */
  seed: number;
  locked?: LockedMeal[];
  /** Recipes not to put in a slot (used to regenerate one meal). */
  avoid?: { slot: number; recipeId: string }[];
  /** Recipes already used on other days, lightly discouraged (week plans). */
  recentRecipeIds?: string[];
}

export interface PlannedMeal {
  slot: number;
  slotType: SlotType;
  recipeId: string;
  title: string;
  servings: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number | null;
  costAud: number | null;
  locked: boolean;
}

export interface NutrientCheck {
  nutrient: Nutrient;
  target: number;
  actual: number;
  low: number;
  high: number;
  diff: number;
  within: boolean;
}

export type DayPlanResult =
  | {
      ok: true;
      meals: PlannedMeal[];
      totals: Targets & { fibre: number; costAud: number | null; costComplete: boolean };
      checks: NutrientCheck[];
      allWithin: boolean;
      explanations: string[];
      filteredOut: number;
    }
  | { ok: false; error: string };

/** The bit of a HiGHS result the planner reads. */
export interface SolverResult {
  Status: string;
  Columns: Record<string, { Primal?: number }>;
}
export type Solve = (lp: string) => SolverResult;

const MIN_Q = 2; // 0.5 servings
const MAX_Q = 10; // 2.5 servings, main meals
const MAX_Q_SIDE = 8; // 2 servings, breakfasts and snacks
const SHORTLIST = 14;
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Which kind of meal each slot is, by meals per day. */
export function slotTypes(mealsPerDay: number): SlotType[] {
  const n = Math.max(1, Math.min(8, Math.round(mealsPerDay)));
  const fixed: Record<number, SlotType[]> = {
    1: ["main"],
    2: ["breakfast", "main"],
    3: ["breakfast", "main", "main"],
    4: ["breakfast", "main", "snack", "main"],
    5: ["breakfast", "snack", "main", "snack", "main"],
  };
  if (fixed[n]) return fixed[n];
  const out: SlotType[] = ["breakfast", "snack", "main", "snack", "main"];
  while (out.length < n) out.push("snack");
  return out;
}

const BREAKFAST: RecipeCategory[] = ["breakfast", "shake"];
const SNACK: RecipeCategory[] = ["snack", "dessert", "shake"];
const MAIN: RecipeCategory[] = [
  "chicken",
  "beef",
  "turkey",
  "seafood",
  "vegetarian",
  "pasta",
  "rice_bowl",
  "wrap",
  "burger",
  "meal_prep",
];
const fitsSlot = (r: PlannerRecipe, t: SlotType) =>
  r.categories.some((c) => (t === "breakfast" ? BREAKFAST : t === "snack" ? SNACK : MAIN).includes(c));

const difficultyRank: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };
const words = (xs: string[]) => xs.map((x) => x.trim().toLowerCase()).filter(Boolean);
const mentions = (r: PlannerRecipe, ws: string[]) =>
  ws.some((w) => r.title.toLowerCase().includes(w) || r.ingredientNames.some((n) => n.toLowerCase().includes(w)));

/** Recipes the planner may use: allergies, exclusions and dislikes are hard rules. */
export function allowedRecipes(recipes: PlannerRecipe[], s: PlannerSettings): PlannerRecipe[] {
  const disliked = words(s.disliked);
  return recipes.filter(
    (r) =>
      r.kcal > 0 &&
      !r.allergens.some((a) => s.allergens.includes(a)) &&
      !s.excludedRecipeIds.includes(r.id) &&
      !mentions(r, disliked) &&
      difficultyRank[r.difficulty ?? "easy"] <= difficultyRank[s.maxDifficulty] &&
      (s.maxMinutes === null || r.totalMinutes === null || r.totalMinutes <= s.maxMinutes),
  );
}

/** Acceptable range for each nutrient. */
export function bands(t: Targets, tol: Tolerances): Record<Nutrient, [number, number]> {
  return {
    kcal: [t.kcal * (1 - tol.kcalPct / 100), t.kcal * (1 + tol.kcalPct / 100)],
    protein: [t.protein, t.protein * (1 + tol.proteinOverPct / 100)],
    carbs: [t.carbs * (1 - tol.macroPct / 100), t.carbs * (1 + tol.macroPct / 100)],
    fat: [t.fat * (1 - tol.macroPct / 100), t.fat * (1 + tol.macroPct / 100)],
  };
}

function weights(p: Priority): Record<Nutrient, number> {
  if (p === "protein") return { kcal: 2, protein: 6, carbs: 1, fat: 1 };
  if (p === "calories") return { kcal: 6, protein: 2, carbs: 1, fat: 1 };
  return { kcal: 2, protein: 2, carbs: 1, fat: 1 };
}

/** A small fixed number in [0, 1) from the seed and an id, for tie-breaking. */
export function jitter(seed: number, id: string): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fmt = (n: number) => {
  const v = Math.round(n * 1e6) / 1e6;
  return v === 0 ? "0" : String(v);
};
const term = (coef: number, name: string) => `${coef < 0 ? "-" : "+"} ${fmt(Math.abs(coef))} ${name}`;

interface Model {
  lp: string;
  candidates: { slot: number; type: SlotType; recipes: PlannerRecipe[] }[];
}

/** Builds the CPLEX LP text for one day. */
export function buildDayModel(
  req: DayRequest,
  allowed: PlannerRecipe[],
  { allowRepeats = false, shortlist = SHORTLIST }: { allowRepeats?: boolean; shortlist?: number } = {},
): Model {
  const types = slotTypes(req.settings.mealsPerDay);
  const locked = new Map((req.locked ?? []).map((l) => [l.slot, l]));
  const byId = new Map(req.recipes.map((r) => [r.id, r]));
  const preferred = words(req.settings.preferred);
  const available = words(req.settings.available);
  const recent = new Set(req.recentRecipeIds ?? []);
  const isPreferred = (r: PlannerRecipe) =>
    mentions(r, preferred) ||
    mentions(r, available) ||
    r.categories.some((cat) => req.settings.preferredProteins.includes(cat));

  const candidates = types.map((type, i) => {
    const slot = i + 1;
    const lock = locked.get(slot);
    if (lock) {
      const r = byId.get(lock.recipeId);
      return { slot, type, recipes: r ? [r] : [] };
    }
    const avoid = new Set((req.avoid ?? []).filter((a) => a.slot === slot).map((a) => a.recipeId));
    const pool = allowed.filter((r) => !avoid.has(r.id));
    const fitting = pool.filter((r) => fitsSlot(r, type));
    // A seeded shortlist per slot keeps the model small (fast on a phone) and
    // gives variety between seeds; preferred recipes are always kept.
    const ranked = (fitting.length ? fitting : pool)
      .map((r) => ({ r, score: jitter(req.seed, `pick:${slot}:${r.id}`) + (isPreferred(r) ? 1 : 0) }))
      .sort((a, b) => b.score - a.score || a.r.id.localeCompare(b.r.id))
      .slice(0, shortlist)
      .map((x) => x.r);
    return { slot, type, recipes: ranked };
  });

  const w = weights(req.settings.priority);
  const band = bands(req.targets, req.settings.tolerances);
  const obj: string[] = [];
  const rows: string[] = [];
  const bounds: string[] = [];
  const generals: string[] = [];
  const binaries: string[] = [];
  const nutrientTerms: Record<Nutrient, string[]> = { kcal: [], protein: [], carbs: [], fat: [] };
  const uses = new Map<string, string[]>();

  for (const c of candidates) {
    const ys: string[] = [];
    const qs: string[] = [];
    const maxQ = c.type === "main" ? MAX_Q : MAX_Q_SIDE;
    c.recipes.forEach((r) => {
      const ri = req.recipes.indexOf(r);
      const y = `y_${c.slot}_${ri}`;
      const q = `q_${c.slot}_${ri}`;
      ys.push(y);
      qs.push(q);
      binaries.push(y);
      generals.push(q);
      const lock = locked.get(c.slot);
      if (lock) {
        const fixedQ = Math.max(1, Math.round(lock.servings * 4));
        bounds.push(`${fixedQ} <= ${q} <= ${fixedQ}`, `1 <= ${y} <= 1`);
      } else {
        bounds.push(`0 <= ${q} <= ${maxQ}`);
        rows.push(`lo_${c.slot}_${ri}: ${q} - ${MIN_Q} ${y} >= 0`, `hi_${c.slot}_${ri}: ${q} - ${maxQ} ${y} <= 0`);
        // Soft preferences: small rewards, never enough to break a target band.
        let bonus = 0.01 * jitter(req.seed, `${c.slot}:${r.id}`);
        if (mentions(r, preferred)) bonus += 0.02;
        if (mentions(r, available)) bonus += 0.02;
        if (r.categories.some((cat) => req.settings.preferredProteins.includes(cat))) bonus += 0.02;
        if (recent.has(r.id)) bonus -= 0.03;
        obj.push(term(-bonus, y));
        if (req.settings.budgetMode && r.costPerServing !== null) obj.push(term(0.03 * (r.costPerServing / 4), q));
      }
      for (const n of nutrients) {
        const v = n === "kcal" ? r.kcal : r[n];
        if (v) nutrientTerms[n].push(term(v / 4, q));
      }
      uses.set(r.id, [...(uses.get(r.id) ?? []), y]);
    });
    if (ys.length) rows.push(`slot_${c.slot}: ${ys.join(" + ")} = 1`);
    // Prefer portions near one serving: a light cost per quarter serving away from 1.
    if (qs.length && !locked.has(c.slot)) {
      rows.push(
        `sdu_${c.slot}: ${qs.join(" + ")} - sdev_${c.slot} <= 4`,
        `sdd_${c.slot}: ${qs.join(" + ")} + sdev_${c.slot} >= 4`,
      );
      obj.push(term(0.01, `sdev_${c.slot}`));
    }
  }
  // Each recipe once a day, when there are enough recipes to go round.
  let k = 0;
  if (!allowRepeats && uses.size >= candidates.length)
    for (const [, ys] of uses) if (ys.length > 1) rows.push(`once_${k++}: ${ys.join(" + ")} <= 1`);

  for (const n of nutrients) {
    const t = req.targets[n];
    if (!(t > 0) || !nutrientTerms[n].length) continue;
    const [lo, hi] = band[n];
    const sum = nutrientTerms[n].join(" ");
    rows.push(`blo_${n}: ${sum} + under_${n} >= ${fmt(lo)}`);
    rows.push(`bhi_${n}: ${sum} - over_${n} <= ${fmt(hi)}`);
    obj.push(term((100 * w[n]) / t, `under_${n}`), term((100 * w[n]) / t, `over_${n}`));
  }

  const lp = [
    "Minimize",
    ` obj: ${obj.length ? obj.join(" ") : "0 dummy"}`,
    "Subject To",
    ...rows.map((r) => ` ${r}`),
    "Bounds",
    ...bounds.map((b) => ` ${b}`),
    "Generals",
    ` ${generals.join(" ")}`,
    "Binaries",
    ` ${binaries.join(" ")}`,
    "End",
  ].join("\n");
  return { lp, candidates };
}

/** Plans one day. Returns the closest plan found, with honest totals and explanations. */
export function planDay(req: DayRequest, solve: Solve): DayPlanResult {
  const t = req.targets;
  if (!(t.kcal > 0)) return { ok: false, error: "Set your daily calorie and macro targets on the Goals page first." };
  const allowed = allowedRecipes(req.recipes, req.settings);
  if (!allowed.length && !(req.locked ?? []).length)
    return {
      ok: false,
      error:
        "No recipes match your settings. Allergies, disliked ingredients, difficulty, cooking time or excluded recipes rule them all out.",
    };
  const attempt = (shortlist: number): DayPlanResult => {
    let model = buildDayModel(req, allowed, { shortlist });
    const empty = model.candidates.find((c) => !c.recipes.length);
    if (empty) return { ok: false, error: `No recipe is left for meal ${empty.slot} after your settings.` };
    let result: SolverResult;
    try {
      result = solve(model.lp);
      // If recipes can't go round without repeats, allow a repeat rather than fail.
      if (result.Status === "Infeasible") {
        model = buildDayModel(req, allowed, { shortlist, allowRepeats: true });
        result = solve(model.lp);
      }
    } catch {
      return { ok: false, error: "The planner couldn't finish. Try again." };
    }
    if (!["Optimal", "Time limit reached", "Solution limit reached", "Interrupted by user"].includes(result.Status))
      return { ok: false, error: "The planner couldn't find a plan with these settings." };
    const meals = readMeals(req, model, result);
    if (!meals) return { ok: false, error: "The planner couldn't find a plan with these settings." };
    return {
      ok: true,
      ...summarise(meals, t, req.settings.tolerances),
      filteredOut: req.recipes.length - allowed.length,
    };
  };
  const quick = attempt(SHORTLIST);
  // The shortlist keeps things fast; if it misses a target, try every allowed recipe.
  if (quick.ok && !quick.allWithin && allowed.length > SHORTLIST) {
    const full = attempt(Number.POSITIVE_INFINITY);
    if (full.ok && score(full) < score(quick)) return full;
  }
  return quick;
}

/** How far a plan is outside its bands, as a fraction of each target. */
function score(p: Extract<DayPlanResult, { ok: true }>) {
  return p.checks.reduce(
    (s, c) => s + (c.within ? 0 : Math.min(Math.abs(c.actual - c.low), Math.abs(c.actual - c.high)) / c.target),
    0,
  );
}

function readMeals(req: DayRequest, model: Model, result: SolverResult): PlannedMeal[] | null {
  const locked = new Set((req.locked ?? []).map((l) => l.slot));
  const meals: PlannedMeal[] = [];
  for (const c of model.candidates) {
    let pick: { r: PlannerRecipe; q: number } | null = null;
    for (const r of c.recipes) {
      const ri = req.recipes.indexOf(r);
      if ((result.Columns[`y_${c.slot}_${ri}`]?.Primal ?? 0) > 0.5)
        pick = { r, q: Math.round(result.Columns[`q_${c.slot}_${ri}`]?.Primal ?? MIN_Q) };
    }
    if (!pick) return null;
    const servings = pick.q / 4;
    const r = pick.r;
    meals.push({
      slot: c.slot,
      slotType: c.type,
      recipeId: r.id,
      title: r.title,
      servings,
      kcal: r1(r.kcal * servings),
      protein: r1(r.protein * servings),
      carbs: r1(r.carbs * servings),
      fat: r1(r.fat * servings),
      fibre: r.fibre === null ? null : r1(r.fibre * servings),
      costAud: r.costPerServing === null ? null : r2(r.costPerServing * servings),
      locked: locked.has(c.slot),
    });
  }
  return meals;
}

/** Totals, checks against the bands and plain-English explanations for a set of meals. */
export function summarise(meals: PlannedMeal[], t: Targets, tol: Tolerances) {
  const sum = (f: (m: PlannedMeal) => number) => r1(meals.reduce((s, m) => s + f(m), 0));
  const totals = {
    kcal: sum((m) => m.kcal),
    protein: sum((m) => m.protein),
    carbs: sum((m) => m.carbs),
    fat: sum((m) => m.fat),
    fibre: sum((m) => m.fibre ?? 0),
    costAud: meals.some((m) => m.costAud !== null) ? r2(meals.reduce((s, m) => s + (m.costAud ?? 0), 0)) : null,
    costComplete: meals.every((m) => m.costAud !== null),
  };
  const band = bands(t, tol);
  const checks: NutrientCheck[] = nutrients
    .filter((n) => t[n] > 0)
    .map((n) => {
      const [low, high] = band[n];
      const actual = totals[n];
      // Allow for the rounding of displayed totals.
      const within = actual >= low - 0.05 && actual <= high + 0.05;
      return { nutrient: n, target: t[n], actual, low: r1(low), high: r1(high), diff: r1(actual - t[n]), within };
    });
  return { meals, totals, checks, allWithin: checks.every((c) => c.within), explanations: explain(checks, t) };
}

function explain(checks: NutrientCheck[], t: Targets): string[] {
  const out: string[] = [];
  const macroKcal = t.protein * 4 + t.carbs * 4 + t.fat * 9;
  if (t.kcal > 0 && macroKcal > 0 && Math.abs(macroKcal - t.kcal) / t.kcal > 0.08)
    out.push(
      `Your macro targets add up to about ${Math.round(macroKcal)} kcal (protein and carbs 4 kcal per gram, fat 9), but your calorie target is ${Math.round(
        t.kcal,
      )} kcal, so both can't be hit at once. Adjust them on the Goals page.`,
    );
  for (const c of checks) {
    if (c.within) continue;
    const unit = c.nutrient === "kcal" ? "kcal" : "g";
    const name = nutrientLabels[c.nutrient].toLowerCase();
    const amount = `${Math.abs(Math.round(c.diff))} ${unit}`;
    out.push(
      c.diff < 0
        ? `This is the closest plan the allowed recipes allow: ${name} is ${amount} under target (${Math.round(c.actual)} of ${Math.round(c.target)} ${unit}).`
        : `This is the closest plan the allowed recipes allow: ${name} is ${amount} over target (${Math.round(c.actual)} of ${Math.round(c.target)} ${unit}).`,
    );
  }
  if (checks.some((c) => !c.within))
    out.push(
      "To get closer, try another meal per day, fewer excluded recipes or dislikes, a longer cooking time, or a different priority.",
    );
  return out;
}

/** Highs options used for every day plan: quiet, quick and reproducible. */
export const solverOptions = {
  output_flag: false,
  // Once every band is met, the remaining objective is tiny tie-breaking, so a
  // small absolute gap is enough and keeps a day well under a second or two.
  time_limit: 1.5,
  mip_rel_gap: 0.01,
  mip_abs_gap: 0.03,
  random_seed: 1,
  threads: 1,
} as const;

// Week plans (§9) -------------------------------------------------------------

export type PlanMode = "variety" | "meal_prep" | "mixed";
export const planModeLabels: Record<PlanMode, string> = {
  variety: "Variety",
  meal_prep: "Meal prep",
  mixed: "Mixed",
};

export interface WeekRequest {
  base: Omit<DayRequest, "seed" | "locked" | "avoid" | "recentRecipeIds">;
  dates: string[];
  mode: PlanMode;
  /** Slots that repeat every day in mixed mode (all slots repeat in meal prep mode). */
  repeatSlots: number[];
  seed: number;
  /** Meals you locked, by date. */
  locked?: Record<string, LockedMeal[]>;
  /** Recipes not to put in a slot on a date (regenerating one meal). */
  avoid?: { date: string; slot: number; recipeId: string }[];
}

export type DayOk = Extract<DayPlanResult, { ok: true }>;
export type WeekPlanResult = { ok: true; days: { date: string; plan: DayOk }[] } | { ok: false; error: string };

/** Slots that repeat across days for a mode. */
export function repeatedSlots(mode: PlanMode, mealsPerDay: number, repeatSlots: number[]): number[] {
  if (mode === "meal_prep") return slotTypes(mealsPerDay).map((_, i) => i + 1);
  if (mode === "mixed") return repeatSlots.filter((s) => s >= 1 && s <= mealsPerDay);
  return [];
}

/**
 * Plans several days. Variety mode discourages recipes already used earlier
 * in the plan; meal prep repeats the first day; mixed repeats only the
 * chosen slots (for example breakfast and lunch) and varies the rest.
 */
export function planWeek(req: WeekRequest, solve: Solve): WeekPlanResult {
  if (!req.dates.length) return { ok: false, error: "Choose the days to plan." };
  const repeat = new Set(repeatedSlots(req.mode, req.base.settings.mealsPerDay, req.repeatSlots));
  const days: { date: string; plan: DayOk }[] = [];
  let first: DayOk | null = null;
  const used: string[] = [];
  for (const [i, date] of req.dates.entries()) {
    const own = req.locked?.[date] ?? [];
    const ownSlots = new Set(own.map((l) => l.slot));
    const carried: LockedMeal[] = first
      ? first.meals
          .filter((m) => repeat.has(m.slot) && !ownSlots.has(m.slot))
          .map((m) => ({ slot: m.slot, recipeId: m.recipeId, servings: m.servings }))
      : [];
    // A meal avoided in a repeated slot is avoided on the first day, where it's chosen.
    const avoid = (req.avoid ?? [])
      .filter((a) => a.date === date || (i === 0 && repeat.has(a.slot)))
      .map((a) => ({ slot: a.slot, recipeId: a.recipeId }));
    const result = planDay(
      {
        ...req.base,
        seed: req.seed * 101 + i,
        locked: [...own, ...carried],
        avoid,
        recentRecipeIds: req.mode === "meal_prep" ? [] : used,
      },
      solve,
    );
    if (!result.ok) return { ok: false, error: req.dates.length > 1 ? `${date}: ${result.error}` : result.error };
    const meals = result.meals.map((m) => ({ ...m, locked: ownSlots.has(m.slot) }));
    const plan = { ...result, meals };
    if (!first) first = plan;
    for (const m of meals) if (!repeat.has(m.slot)) used.push(m.recipeId);
    days.push({ date, plan });
  }
  return { ok: true, days };
}

/** Average daily totals and the count of days with every target in range. */
export function weekSummary(days: { plan: Pick<DayOk, "totals" | "allWithin"> }[]) {
  const n = days.length || 1;
  const avg = (f: (d: (typeof days)[number]) => number) => r1(days.reduce((s, d) => s + f(d), 0) / n);
  const costKnown = days.every((d) => d.plan.totals.costAud !== null);
  const totalCost = r2(days.reduce((s, d) => s + (d.plan.totals.costAud ?? 0), 0));
  return {
    kcal: avg((d) => d.plan.totals.kcal),
    protein: avg((d) => d.plan.totals.protein),
    carbs: avg((d) => d.plan.totals.carbs),
    fat: avg((d) => d.plan.totals.fat),
    daysInRange: days.filter((d) => d.plan.allWithin).length,
    totalCostAud: totalCost,
    dailyCostAud: r2(totalCost / n),
    costComplete: costKnown && days.every((d) => d.plan.totals.costComplete),
  };
}
