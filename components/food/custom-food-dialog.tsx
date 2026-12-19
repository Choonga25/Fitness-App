"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveCustomFood } from "@/app/(app)/nutrition/actions";
import { NumberField } from "@/components/goals/number-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/settings/field";
import { usePreferences } from "@/components/providers/preferences-provider";
import { customFoodSchema, toStoredFood } from "@/lib/food/custom";
import type { FoodRow } from "@/lib/food/types";

export type CustomFoodMode = "custom" | "nutrition_label";

/**
 * Create a food, enter one from a nutrition label, or edit one of your own
 * foods (§7). Blank nutrients stay blank rather than becoming 0.
 */
export function CustomFoodDialog({
  open,
  mode,
  editing,
  initialBarcode,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  mode: CustomFoodMode;
  editing: FoodRow | null;
  /** A scanned barcode that wasn't found, to save with the new food. */
  initialBarcode?: string;
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {open && (
          <CustomFoodForm
            key={editing?.id ?? `${mode}-${initialBarcode ?? ""}`}
            mode={editing ? (editing.source === "nutrition_label" ? "nutrition_label" : "custom") : mode}
            editing={editing}
            initialBarcode={initialBarcode}
            onDone={(id) => {
              onOpenChange(false);
              onSaved(id);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const s = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const n = (v: string) => (v.trim() === "" ? null : Number(v));

function CustomFoodForm({
  mode,
  editing,
  initialBarcode,
  onDone,
}: {
  mode: CustomFoodMode;
  editing: FoodRow | null;
  initialBarcode?: string;
  onDone: (id: string) => void;
}) {
  const { preferences: p } = usePreferences();
  const label = mode === "nutrition_label";
  const [f, setF] = useState({
    name: editing?.name ?? "",
    brand: editing?.brand ?? "",
    barcode: editing?.barcode ?? initialBarcode ?? "",
    basis: editing?.basis ?? "per_100g",
    // Labels have a per-100 column; home-made foods are easier per serving. Edits show stored per-100 values.
    valuesPer: editing || label ? "100" : "serving",
    servingSize: s(editing?.serving_size),
    servingLabel: editing?.serving_label ?? "",
    energyUnit: editing ? "kcal" : label ? "kj" : p.energy_unit,
    energy: s(editing?.energy_kcal),
    protein: s(editing?.protein_g),
    carbs: s(editing?.carbs_g),
    fat: s(editing?.fat_g),
    fibre: s(editing?.fibre_g),
    sugar: s(editing?.sugar_g),
    sodiumMg: s(editing?.sodium_mg),
    rawOrCooked: editing?.raw_or_cooked ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (key: keyof typeof f) => (value: string) => setF((prev) => ({ ...prev, [key]: value }));
  const unit = f.basis === "per_100ml" ? "ml" : "g";
  const per = f.valuesPer === "100" ? `per 100 ${unit}` : "per serving";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = customFoodSchema.safeParse({
      mode,
      name: f.name,
      brand: f.brand.trim() || null,
      barcode: f.barcode.trim() || null,
      basis: f.basis,
      valuesPer: f.valuesPer,
      servingSize: n(f.servingSize),
      servingLabel: f.servingLabel.trim() || null,
      energyUnit: f.energyUnit,
      energy: n(f.energy),
      protein: n(f.protein),
      carbs: n(f.carbs),
      fat: n(f.fat),
      fibre: n(f.fibre),
      sugar: n(f.sugar),
      sodiumMg: n(f.sodiumMg),
      rawOrCooked: f.rawOrCooked || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the values entered.");
      return;
    }
    const check = toStoredFood(parsed.data);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await saveCustomFood(parsed.data, editing?.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(editing ? "Food updated." : "Food saved to your foods.");
      onDone(res.id);
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{editing ? "Edit food" : label ? "Enter a nutrition label" : "Create a food"}</DialogTitle>
        <DialogDescription>
          {label
            ? "Copy the values from the pack's nutrition information panel. Leave anything that isn't listed blank."
            : "Leave anything you don't know blank. Blank values are shown as not listed, not as zero."}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-3 sm:grid-cols-2">
        <TextField id="food-name" label="Name" value={f.name} onChange={set("name")} maxLength={200} />
        <TextField id="food-brand" label="Brand (optional)" value={f.brand} onChange={set("brand")} maxLength={100} />
        <TextField
          id="food-barcode"
          label="Barcode (optional)"
          value={f.barcode}
          onChange={set("barcode")}
          inputMode="numeric"
          maxLength={14}
        />
        <SelectField
          id="food-basis"
          label="Measured in"
          value={f.basis}
          onChange={set("basis")}
          options={[
            { value: "per_100g", label: "Grams (solid)" },
            { value: "per_100ml", label: "Millilitres (liquid)" },
          ]}
        />
        <SelectField
          id="food-values-per"
          label="Values are"
          value={f.valuesPer}
          onChange={set("valuesPer")}
          options={[
            { value: "100", label: `Per 100 ${unit}` },
            { value: "serving", label: "Per serving" },
          ]}
        />
        <NumberField
          id="food-serving"
          label={f.valuesPer === "serving" ? "Serving size" : "Serving size (optional)"}
          value={f.servingSize}
          onChange={set("servingSize")}
          unit={unit}
        />
        <TextField
          id="food-serving-label"
          label="Serving name (optional)"
          value={f.servingLabel}
          onChange={set("servingLabel")}
          placeholder="For example: 1 bar"
          maxLength={80}
        />
        <SelectField
          id="food-raw-cooked"
          label="Weight is"
          value={f.rawOrCooked}
          onChange={set("rawOrCooked")}
          options={[
            { value: "", label: "Not applicable" },
            { value: "raw", label: "Raw (before cooking)" },
            { value: "cooked", label: "Cooked" },
            { value: "as_sold", label: "As sold" },
          ]}
        />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Nutrition {per}</legend>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            id="food-energy"
            label="Energy"
            value={f.energy}
            onChange={set("energy")}
            unit={f.energyUnit === "kj" ? "kJ" : "kcal"}
          />
          <SelectField
            id="food-energy-unit"
            label="Energy unit"
            value={f.energyUnit}
            onChange={set("energyUnit")}
            options={[
              { value: "kj", label: "Kilojoules (kJ)" },
              { value: "kcal", label: "Calories (kcal)" },
            ]}
          />
          <NumberField id="food-protein" label="Protein" value={f.protein} onChange={set("protein")} unit="g" />
          <NumberField id="food-carbs" label="Carbohydrates" value={f.carbs} onChange={set("carbs")} unit="g" />
          <NumberField id="food-sugar" label="Sugars (optional)" value={f.sugar} onChange={set("sugar")} unit="g" />
          <NumberField id="food-fat" label="Fat" value={f.fat} onChange={set("fat")} unit="g" />
          <NumberField id="food-fibre" label="Fibre (optional)" value={f.fibre} onChange={set("fibre")} unit="g" />
          <NumberField
            id="food-sodium"
            label="Sodium (optional)"
            value={f.sodiumMg}
            onChange={set("sodiumMg")}
            unit="mg"
          />
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" className="h-11 w-full rounded-xl sm:w-auto" disabled={pending}>
          {pending ? "Saving…" : editing ? "Save changes" : "Save food"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  ...rest
}: { id: string; label: string; value: string; onChange: (v: string) => void } & Omit<
  React.ComponentProps<"input">,
  "id" | "value" | "onChange"
>) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 rounded-xl text-base"
        {...rest}
      />
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="[&_select]:h-11 [&_select]:w-full [&_select]:min-w-0 [&_select]:text-base">
        <NativeSelect id={id} value={value} onChange={onChange} options={options} />
      </div>
    </div>
  );
}
