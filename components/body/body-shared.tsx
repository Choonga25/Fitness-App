"use client";

import { useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removeMeasurements, updateMeasurement } from "@/app/(app)/body/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { measurementLabels, toStored, unitFor, type Measurement, type MeasurementType } from "@/lib/domain/body";
import { formatDate, type IsoDate } from "@/lib/domain/dates";
import {
  cmToIn,
  formatLength,
  formatWeight,
  kgToLb,
  round,
  type LengthUnit,
  type WeightUnit,
} from "@/lib/domain/units";

export interface Units {
  weight: WeightUnit;
  length: LengthUnit;
  locale: string;
}

export function useUnits(): Units {
  const { preferences: p } = usePreferences();
  return { weight: p.weight_unit, length: p.length_unit, locale: p.locale };
}

/** A stored value in the owner's units, e.g. "87.2 kg", "15.1%" or "33.5 in". */
export function formatMeasure(type: MeasurementType, value: number, u: Units): string {
  const unit = unitFor(type);
  if (unit === "kg") return formatWeight(value, u.weight, u.locale);
  if (unit === "percent") return `${round(value, 1).toLocaleString(u.locale)}%`;
  return formatLength(value, u.length, u.locale);
}

/** A signed change, e.g. "−0.4 kg" or "+1.2 cm". */
export function formatChange(type: MeasurementType, change: number, u: Units): string {
  const sign = change > 0.0499 ? "+" : change < -0.0499 ? "−" : "";
  if (unitFor(type) === "percent") return `${sign}${round(Math.abs(change), 1).toLocaleString(u.locale)} points`;
  return `${sign}${formatMeasure(type, Math.abs(change), u)}`;
}

/** A stored value in the owner's units as a plain number, for charts and inputs. */
export function displayValue(type: MeasurementType, value: number, u: Units): number {
  const unit = unitFor(type);
  if (unit === "kg") return round(u.weight === "lb" ? kgToLb(value) : value, 1);
  if (unit === "cm") return round(u.length === "in" ? cmToIn(value) : value, 1);
  return round(value, 1);
}

export function unitLabel(type: MeasurementType, u: Units): string {
  const unit = unitFor(type);
  return unit === "kg" ? u.weight : unit === "cm" ? u.length : "%";
}

/** Day and month in the owner's date order, for chart axes. */
export function shortDate(date: IsoDate, format: Parameters<typeof formatDate>[1]): string {
  const [, m, d] = date.split("-");
  return format === "MM/DD/YYYY" ? `${m}/${d}` : format === "YYYY-MM-DD" ? `${m}-${d}` : `${d}/${m}`;
}

export function RangeSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-xl border bg-card px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Edit and remove buttons for one reading, with its edit dialog. */
export function ReadingActions({
  reading,
  label,
  onChanged,
}: {
  reading: Measurement;
  label: string;
  onChanged: () => void;
}) {
  const u = useUnits();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(reading.measured_on);
  const [value, setValue] = useState("");
  const [notes, setNotes] = useState(reading.notes ?? "");
  const [pending, start] = useTransition();
  const type = reading.measurement_type;

  const save = () =>
    start(async () => {
      const n = Number(value);
      if (!value || !Number.isFinite(n) || n <= 0) {
        toast.error("Enter a value.");
        return;
      }
      const r = await updateMeasurement({
        id: reading.id,
        measured_on: date,
        value: toStored(type, n, u),
        notes: notes.trim() || null,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setOpen(false);
      toast.success("Saved.");
      onChanged();
    });

  const remove = () =>
    start(async () => {
      const r = await removeMeasurements([reading.id]);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`${label} removed.`);
      onChanged();
    });

  return (
    <div className="flex shrink-0">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 rounded-xl"
        aria-label={`Edit ${label}`}
        onClick={() => {
          setDate(reading.measured_on);
          setValue(String(displayValue(type, reading.value, u)));
          setNotes(reading.notes ?? "");
          setOpen(true);
        }}
      >
        <Pencil />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 rounded-xl text-destructive"
        aria-label={`Remove ${label}`}
        disabled={pending}
        onClick={remove}
      >
        <Trash2 />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {measurementLabels[type].toLowerCase()}</DialogTitle>
            <DialogDescription>Correct the date, value or note.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-reading-date">Date</Label>
                <Input
                  id="edit-reading-date"
                  type="date"
                  className="h-11"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-reading-value">
                  {measurementLabels[type]} ({unitLabel(type, u)})
                </Label>
                <Input
                  id="edit-reading-value"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  className="h-11"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-reading-notes">Note (optional)</Label>
              <Input
                id="edit-reading-notes"
                className="h-11"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <Button type="submit" className="h-11 rounded-xl" disabled={pending}>
              Save changes
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Up to five evenly spread tick positions from the days present. */
export function pickTicks(days: number[]): number[] {
  if (days.length <= 5) return days;
  const step = (days.length - 1) / 4;
  return [0, 1, 2, 3, 4].map((i) => days[Math.round(i * step)]);
}
