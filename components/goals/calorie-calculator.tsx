"use client";

import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, Info, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { saveNutritionTargets } from "@/app/(app)/goals/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/settings/field";
import { usePreferences } from "@/components/providers/preferences-provider";
import { todayIn, formatDate } from "@/lib/domain/dates";
import {
  activeTargetOn,
  activityLevels,
  ageOn,
  calculate,
  calculatorInputSchema,
  caloriesFromMacros,
  goalSettings,
  macroDefaults,
  safetyFlags,
  safetyMessages,
  suggestedActivityLevel,
  suggestionFor,
  targetFields,
  type CalculatorInput,
  type FitnessGoal,
  type TargetField,
  type Targets,
} from "@/lib/domain/energy";
import { cmToIn, inToCm, kcalToKj, kgToLb, kjToKcal, lbToKg, round } from "@/lib/domain/units";
import type { NutritionTargetRow } from "@/lib/nutrition/targets";
import { cn } from "@/lib/utils";
import type { GoalsData } from "./use-goals-data";
import { NumberField } from "./number-field";

type FormState = Record<
  | "age"
  | "sex"
  | "height"
  | "weight"
  | "bodyFat"
  | "activityLevel"
  | "trainingDays"
  | "goal"
  | "adjustment"
  | "proteinPerKg"
  | "fatPercent"
  | "bmrMethod",
  string
>;

const fieldColumn: Record<
  TargetField,
  keyof Pick<NutritionTargetRow, "calories_kcal" | "protein_g" | "carbs_g" | "fat_g">
> = { caloriesKcal: "calories_kcal", proteinG: "protein_g", carbsG: "carbs_g", fatG: "fat_g" };

const overrideNames: Record<string, string> = {
  caloriesKcal: "calories",
  proteinG: "protein",
  carbsG: "carbohydrates",
  fatG: "fat",
};

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
const str = (n: number | null | undefined, decimals = 1) =>
  n == null || Number.isNaN(n) ? "" : String(round(n, decimals));

function initialForm(data: GoalsData, today: string, weightUnit: string, lengthUnit: string): FormState {
  const last = data.targets.find((t) => t.calculation_inputs)?.calculation_inputs;
  const heightCm = data.profile.height_cm ?? last?.heightCm ?? null;
  const weightKg = data.latestWeightKg ?? last?.weightKg ?? null;
  const age = data.profile.date_of_birth ? ageOn(data.profile.date_of_birth, today) : (last?.age ?? null);
  // The current fitness goal (§25) comes first, then the last calculation.
  const activeGoal = data.goals.find((g) => g.goal_type === "fitness_goal" && g.status === "active")?.fitness_goal;
  const goal: FitnessGoal = activeGoal ?? last?.goal ?? "maintenance";
  const adjustment = last && last.goal === goal ? last.adjustmentPercent : goalSettings[goal].defaultAdjustmentPercent;
  return {
    age: age == null ? "" : String(age),
    sex: data.profile.sex_for_calculation ?? last?.sex ?? "",
    height: str(heightCm == null ? null : lengthUnit === "in" ? cmToIn(heightCm) : heightCm),
    weight: str(weightKg == null ? null : weightUnit === "lb" ? kgToLb(weightKg) : weightKg),
    bodyFat: str(data.latestBodyFatPercent ?? last?.bodyFatPercent ?? null),
    activityLevel: last?.activityLevel ?? "moderate",
    trainingDays: String(last?.trainingDaysPerWeek ?? 4),
    goal,
    adjustment: String(adjustment),
    proteinPerKg: String(last?.proteinGPerKg ?? macroDefaults.proteinGPerKg),
    fatPercent: String(last?.fatPercentOfCalories ?? macroDefaults.fatPercentOfCalories),
    bmrMethod: last?.bmrMethod ?? "mifflin_st_jeor",
  };
}

/**
 * The BMR and TDEE calculator and the form for dated calorie and macro
 * targets (§8, §25). Suggested targets follow the calculator until a value is
 * changed by hand; changed values are kept and recorded as manual overrides.
 */
export function CalorieCalculator({ data, onSaved }: { data: GoalsData; onSaved: () => void }) {
  const { preferences: p } = usePreferences();
  const today = todayIn(p.timezone);
  const energyUnit = p.energy_unit === "kj" ? "kJ" : "kcal";
  const toDisplayEnergy = (kcal: number) => (p.energy_unit === "kj" ? round(kcalToKj(kcal) / 10) * 10 : kcal);
  const fromDisplayEnergy = (v: number) => Math.round(p.energy_unit === "kj" ? kjToKcal(v) : v);

  const current = activeTargetOn(data.targets, today);
  const [form, setForm] = useState<FormState>(() => initialForm(data, today, p.weight_unit, p.length_unit));
  const [edited, setEdited] = useState<Partial<Record<TargetField, string>>>(() => {
    if (!current) return {};
    const kept: Partial<Record<TargetField, string>> = {};
    const fields = current.calculation_inputs ? current.manual_overrides : targetFields;
    for (const f of fields as TargetField[]) {
      if (!targetFields.includes(f)) continue;
      const value = Number(current[fieldColumn[f]]);
      kept[f] = String(f === "caloriesKcal" ? toDisplayEnergy(value) : value);
    }
    return kept;
  });
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [notes, setNotes] = useState("");
  const [pending, startTransition] = useTransition();

  const set = (key: keyof FormState) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const candidate = useMemo(() => {
    const heightRaw = num(form.height);
    const weightRaw = num(form.weight);
    const bodyFat = num(form.bodyFat);
    return {
      age: num(form.age),
      sex: form.sex,
      heightCm: p.length_unit === "in" ? round(inToCm(heightRaw), 1) : heightRaw,
      weightKg: p.weight_unit === "lb" ? round(lbToKg(weightRaw), 2) : weightRaw,
      bodyFatPercent: Number.isNaN(bodyFat) ? null : bodyFat,
      activityLevel: form.activityLevel,
      trainingDaysPerWeek: num(form.trainingDays),
      goal: form.goal,
      adjustmentPercent: num(form.adjustment),
      proteinGPerKg: num(form.proteinPerKg),
      fatPercentOfCalories: num(form.fatPercent),
      bmrMethod: form.bmrMethod,
    };
  }, [form, p.length_unit, p.weight_unit]);

  const parsed = calculatorInputSchema.safeParse(candidate);
  const input: CalculatorInput | null = parsed.success ? parsed.data : null;
  const errors: Partial<Record<string, string>> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      const raw = (candidate as Record<string, unknown>)[key];
      // Only complain about fields that have something typed in them.
      if (typeof raw === "number" && !Number.isNaN(raw)) errors[key] ??= issue.message;
    }
  }
  const result = input ? calculate(input) : null;

  // Macros follow the calorie target, including one typed in by hand.
  const editedCalories = num(edited.caloriesKcal ?? "");
  const suggestion =
    input && result
      ? suggestionFor(
          input,
          result,
          Number.isNaN(editedCalories) ? result.suggested.caloriesKcal : fromDisplayEnergy(editedCalories),
        )
      : null;
  const suggestedDisplay = (f: TargetField) =>
    suggestion ? String(f === "caloriesKcal" ? toDisplayEnergy(suggestion[f]) : suggestion[f]) : "";
  const targetValue = (f: TargetField) => edited[f] ?? suggestedDisplay(f);
  const chosen: Targets | null = (() => {
    const values = targetFields.map((f) => num(targetValue(f)));
    if (values.some((v) => Number.isNaN(v) || v < 0)) return null;
    const [cal, protein, carbs, fat] = values;
    return {
      caloriesKcal: fromDisplayEnergy(cal),
      proteinG: round(protein, 1),
      carbsG: round(carbs, 1),
      fatG: round(fat, 1),
    };
  })();

  const flags = chosen
    ? safetyFlags(chosen, {
        sex: input?.sex ?? (form.sex === "male" || form.sex === "female" ? form.sex : null),
        bmr: result?.bmr,
        tdee: result?.tdee,
        weightKg: input?.weightKg,
      })
    : [];
  const macroKcal = chosen ? caloriesFromMacros(chosen) : null;
  const replacing = data.targets.some((t) => t.effective_from === effectiveFrom);

  const onGoalChange = (goal: string) =>
    setForm((f) => ({
      ...f,
      goal,
      adjustment: String(goalSettings[goal as FitnessGoal].defaultAdjustmentPercent),
    }));

  const save = () => {
    if (!chosen) {
      toast.error("Enter calories, protein, carbohydrates and fat first.");
      return;
    }
    startTransition(async () => {
      const res = await saveNutritionTargets({
        effectiveFrom,
        targets: chosen,
        calculator: input,
        notes: notes.trim() || undefined,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        effectiveFrom <= today
          ? "Targets saved."
          : `Targets saved. They start on ${formatDate(effectiveFrom, p.date_format)}.`,
      );
      setNotes("");
      onSaved();
    });
  };

  const weightUnit = p.weight_unit;
  const heightUnit = p.length_unit;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <Card className="shadow-soft">
        <CardHeader>
          <CardTitle>Calorie calculator</CardTitle>
          <CardDescription>
            Works out your basal metabolic rate (BMR) and daily energy use. Saving targets doesn&apos;t log a body
            weight.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="calc-age"
            label="Age"
            value={form.age}
            onChange={set("age")}
            unit="years"
            step="1"
            error={errors.age}
          />
          <div className="space-y-1.5">
            <label htmlFor="calc-sex" className="text-sm font-medium">
              Sex used for the calculation
            </label>
            <SelectFull
              id="calc-sex"
              value={form.sex}
              onChange={set("sex")}
              options={[
                { value: "", label: "Choose…" },
                { value: "male", label: "Male" },
                { value: "female", label: "Female" },
              ]}
            />
          </div>
          <NumberField
            id="calc-height"
            label="Height"
            value={form.height}
            onChange={set("height")}
            unit={heightUnit}
            error={errors.heightCm}
          />
          <NumberField
            id="calc-weight"
            label="Body weight"
            value={form.weight}
            onChange={set("weight")}
            unit={weightUnit}
            error={errors.weightKg}
            help={data.latestWeightKg != null ? "Filled in from your latest weigh-in." : undefined}
          />
          <NumberField
            id="calc-bodyfat"
            label="Body fat (optional)"
            value={form.bodyFat}
            onChange={set("bodyFat")}
            unit="%"
            error={errors.bodyFatPercent}
            help="An estimate is fine. Needed for the Katch-McArdle equation."
          />
          <div className="space-y-1.5">
            <label htmlFor="calc-method" className="text-sm font-medium">
              BMR equation
            </label>
            <SelectFull
              id="calc-method"
              value={form.bmrMethod}
              onChange={set("bmrMethod")}
              options={[
                { value: "mifflin_st_jeor", label: "Mifflin-St Jeor (default)" },
                { value: "katch_mcardle", label: "Katch-McArdle (uses body fat)" },
              ]}
            />
            {form.bmrMethod === "katch_mcardle" && candidate.bodyFatPercent === null && (
              <p className="text-xs text-muted-foreground">Add a body fat estimate to use Katch-McArdle.</p>
            )}
          </div>
          <NumberField
            id="calc-training"
            label="Training days a week"
            value={form.trainingDays}
            onChange={set("trainingDays")}
            step="1"
            unit="days"
            error={errors.trainingDaysPerWeek}
          />
          <div className="space-y-1.5">
            <label htmlFor="calc-activity" className="text-sm font-medium">
              Activity level
            </label>
            <SelectFull
              id="calc-activity"
              value={form.activityLevel}
              onChange={set("activityLevel")}
              options={activityLevels.map((a) => ({ value: a.id, label: `${a.label} (×${a.multiplier})` }))}
            />
            <p className="text-xs text-muted-foreground">
              {activityLevels.find((a) => a.id === form.activityLevel)?.help}.
              {!Number.isNaN(num(form.trainingDays)) &&
                suggestedActivityLevel(num(form.trainingDays)) !== form.activityLevel &&
                ` Your training days suggest “${activityLevels.find((a) => a.id === suggestedActivityLevel(num(form.trainingDays)))?.label}”.`}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="calc-goal" className="text-sm font-medium">
              Current goal
            </label>
            <SelectFull
              id="calc-goal"
              value={form.goal}
              onChange={onGoalChange}
              options={Object.entries(goalSettings).map(([value, g]) => ({ value, label: g.label }))}
            />
          </div>
          <NumberField
            id="calc-adjustment"
            label="Deficit (−) or surplus (+)"
            value={form.adjustment}
            onChange={set("adjustment")}
            unit="%"
            step="1"
            error={errors.adjustmentPercent}
            help="Percentage of maintenance calories."
          />
          <NumberField
            id="calc-protein"
            label="Protein per kg of body weight"
            value={form.proteinPerKg}
            onChange={set("proteinPerKg")}
            unit="g/kg"
            step="0.1"
            error={errors.proteinGPerKg}
          />
          <NumberField
            id="calc-fat"
            label="Fat share of calories"
            value={form.fatPercent}
            onChange={set("fatPercent")}
            unit="%"
            step="1"
            error={errors.fatPercentOfCalories}
            help={`Never less than ${macroDefaults.minFatGPerKg} g per kg. Carbohydrates fill the rest.`}
          />
        </CardContent>
      </Card>

      <div className="space-y-5">
        <Card className="shadow-soft" aria-live="polite">
          <CardHeader>
            <CardTitle>Estimated needs</CardTitle>
            <CardDescription>
              These are estimates from population equations. Your real needs can differ by 10% or more, so adjust based
              on how your weight trends over a few weeks.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {result ? (
              <dl className="grid grid-cols-2 gap-3">
                <Stat label="BMR" value={`${toDisplayEnergy(result.bmr).toLocaleString("en-AU")} ${energyUnit}`} />
                <Stat
                  label="Daily energy use (TDEE)"
                  value={`${toDisplayEnergy(result.tdee).toLocaleString("en-AU")} ${energyUnit}`}
                />
                <Stat
                  label="Maintenance"
                  value={`${toDisplayEnergy(result.maintenance).toLocaleString("en-AU")} ${energyUnit}`}
                />
                <Stat
                  label="Suggested intake"
                  value={`${toDisplayEnergy(result.suggested.caloriesKcal).toLocaleString("en-AU")} ${energyUnit}`}
                />
                <p className="col-span-2 text-sm text-muted-foreground" data-testid="projection">
                  {result.projectedWeeklyChangeKg === 0
                    ? "Estimated to keep your weight about the same."
                    : `Estimated weight change: about ${result.projectedWeeklyChangeKg > 0 ? "+" : "−"}${round(
                        Math.abs(
                          weightUnit === "lb" ? kgToLb(result.projectedWeeklyChangeKg) : result.projectedWeeklyChangeKg,
                        ),
                        2,
                      )} ${weightUnit} a week. Early weeks often differ because of water and food weight.`}{" "}
                  Uses {result.method === "katch_mcardle" ? "Katch-McArdle" : "Mifflin-St Jeor"}.
                </p>
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">
                Fill in age, sex, height and body weight to see your estimates.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-soft">
          <CardHeader>
            <CardTitle>Daily targets</CardTitle>
            <CardDescription>
              Change any value by hand. Targets never change by themselves, including after exercise, medication or
              weigh-ins.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {targetFields.map((f) => (
                <NumberField
                  key={f}
                  id={`target-${f}`}
                  label={
                    {
                      caloriesKcal: "Daily calories",
                      proteinG: "Daily protein",
                      carbsG: "Daily carbohydrates",
                      fatG: "Daily fat",
                    }[f]
                  }
                  unit={f === "caloriesKcal" ? energyUnit : "g"}
                  value={targetValue(f)}
                  step={f === "caloriesKcal" ? "10" : "1"}
                  onChange={(v) => setEdited((e) => ({ ...e, [f]: v }))}
                  help={
                    edited[f] !== undefined && result && edited[f] !== suggestedDisplay(f)
                      ? `Set by you. Suggested ${suggestedDisplay(f)}.`
                      : result
                        ? "Suggested"
                        : undefined
                  }
                />
              ))}
            </div>
            {Object.keys(edited).length > 0 && result && (
              <Button type="button" variant="outline" size="sm" onClick={() => setEdited({})}>
                <RotateCcw aria-hidden /> Use suggested values
              </Button>
            )}
            {chosen && macroKcal !== null && Math.abs(macroKcal - chosen.caloriesKcal) > 50 && (
              <p className="flex gap-2 text-sm text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                Protein, carbohydrates and fat add up to {toDisplayEnergy(macroKcal).toLocaleString("en-AU")}{" "}
                {energyUnit}, which is {macroKcal > chosen.caloriesKcal ? "more" : "less"} than the calorie target.
              </p>
            )}
            {flags.length > 0 && (
              <div
                role="status"
                className="space-y-1.5 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm"
                data-testid="safety-flags"
              >
                <p className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="size-4 text-warning" aria-hidden /> Check these targets
                </p>
                <ul className="list-disc space-y-1 pl-6">
                  {flags.map((flag) => (
                    <li key={flag}>{safetyMessages[flag]}</li>
                  ))}
                </ul>
                <p className="text-muted-foreground">
                  You can still save them. Consider talking to a doctor or dietitian before a very low intake.
                </p>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="target-start" className="text-sm font-medium">
                  Start date
                </label>
                <Input
                  id="target-start"
                  type="date"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="h-11 rounded-xl text-base"
                />
                <p className="text-xs text-muted-foreground">
                  {replacing
                    ? "Replaces the targets already set for this date."
                    : "Earlier targets are kept as history."}
                </p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="target-notes" className="text-sm font-medium">
                  Note (optional)
                </label>
                <Input
                  id="target-notes"
                  value={notes}
                  maxLength={500}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="For example: start of cut"
                  className="h-11 rounded-xl text-base"
                />
              </div>
            </div>
            <Button type="button" className="h-11 w-full rounded-xl" onClick={save} disabled={pending || !chosen}>
              {pending ? "Saving…" : "Save targets"}
            </Button>
            {current && (
              <p className="text-xs text-muted-foreground">
                In force now: {toDisplayEnergy(current.calories_kcal).toLocaleString("en-AU")} {energyUnit}, protein{" "}
                {current.protein_g} g, carbohydrates {current.carbs_g} g, fat {current.fat_g} g (since{" "}
                {formatDate(current.effective_from, p.date_format)}).
                {current.manual_overrides.length > 0 &&
                  current.method !== "manual" &&
                  ` Set by you: ${current.manual_overrides.map((o) => overrideNames[o] ?? o).join(", ")}.`}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/50 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function SelectFull(props: Parameters<typeof NativeSelect>[0]) {
  return (
    <div className={cn("[&_select]:h-11 [&_select]:w-full [&_select]:text-base")}>
      <NativeSelect {...props} />
    </div>
  );
}
