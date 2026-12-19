"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/components/providers/preferences-provider";
import { timezoneOptions, weightStepOptions, type Preferences } from "@/lib/preferences/types";
import { NativeSelect, SettingRow } from "./field";

/** Australian defaults that can be changed (§4). */
export function RegionalSection() {
  const { preferences: p, update, loaded } = usePreferences();
  const set =
    <K extends keyof Preferences>(key: K) =>
    (value: string) =>
      update({
        [key]: (key === "week_starts_on" || key === "weight_step_kg" ? Number(value) : value) as Preferences[K],
      });

  return (
    <Card id="regional" className="shadow-soft scroll-mt-24">
      <CardHeader>
        <CardTitle>Regional</CardTitle>
        <CardDescription>Data is stored in metric and converted for display.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        <SettingRow id="timezone" label="Time zone" help="Daylight saving is handled automatically.">
          <NativeSelect
            id="timezone"
            value={p.timezone}
            onChange={set("timezone")}
            disabled={!loaded}
            options={timezoneOptions.map((tz) => ({ value: tz, label: tz.replace("_", " ") }))}
          />
        </SettingRow>
        <SettingRow id="date_format" label="Date format">
          <NativeSelect
            id="date_format"
            value={p.date_format}
            onChange={set("date_format")}
            disabled={!loaded}
            options={[
              { value: "DD/MM/YYYY", label: "DD/MM/YYYY" },
              { value: "MM/DD/YYYY", label: "MM/DD/YYYY" },
              { value: "YYYY-MM-DD", label: "YYYY-MM-DD" },
            ]}
          />
        </SettingRow>
        <SettingRow id="week_starts_on" label="Week starts on">
          <NativeSelect
            id="week_starts_on"
            value={String(p.week_starts_on)}
            onChange={set("week_starts_on")}
            disabled={!loaded}
            options={[
              { value: "1", label: "Monday" },
              { value: "0", label: "Sunday" },
            ]}
          />
        </SettingRow>
        <SettingRow id="weight_unit" label="Body weight and lifts">
          <NativeSelect
            id="weight_unit"
            value={p.weight_unit}
            onChange={set("weight_unit")}
            disabled={!loaded}
            options={[
              { value: "kg", label: "Kilograms (kg)" },
              { value: "lb", label: "Pounds (lb)" },
            ]}
          />
        </SettingRow>
        <SettingRow
          id="weight_step_kg"
          label="Quick weight buttons"
          help="How much the + and − buttons change a set's weight during a workout."
        >
          <NativeSelect
            id="weight_step_kg"
            value={String(p.weight_step_kg)}
            onChange={set("weight_step_kg")}
            disabled={!loaded}
            options={weightStepOptions(p.weight_unit, p.weight_step_kg)}
          />
        </SettingRow>
        <SettingRow id="length_unit" label="Body measurements">
          <NativeSelect
            id="length_unit"
            value={p.length_unit}
            onChange={set("length_unit")}
            disabled={!loaded}
            options={[
              { value: "cm", label: "Centimetres (cm)" },
              { value: "in", label: "Inches (in)" },
            ]}
          />
        </SettingRow>
        <SettingRow id="distance_unit" label="Distance">
          <NativeSelect
            id="distance_unit"
            value={p.distance_unit}
            onChange={set("distance_unit")}
            disabled={!loaded}
            options={[
              { value: "km", label: "Kilometres (km)" },
              { value: "mi", label: "Miles (mi)" },
            ]}
          />
        </SettingRow>
        <SettingRow id="energy_unit" label="Energy">
          <NativeSelect
            id="energy_unit"
            value={p.energy_unit}
            onChange={set("energy_unit")}
            disabled={!loaded}
            options={[
              { value: "kcal", label: "Calories (kcal)" },
              { value: "kj", label: "Kilojoules (kJ)" },
            ]}
          />
        </SettingRow>
        <SettingRow
          id="show_kilojoules"
          label="Show kilojoules alongside calories"
          help="For example 2,150 kcal (8,996 kJ)."
        >
          <Switch
            id="show_kilojoules"
            checked={p.show_kilojoules}
            disabled={!loaded}
            onCheckedChange={(v) => update({ show_kilojoules: v })}
          />
        </SettingRow>
      </CardContent>
    </Card>
  );
}
