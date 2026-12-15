"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/components/providers/preferences-provider";
import { SettingRow } from "./field";

/** Privacy mode and hiding the private diary (§6, §21, §22), and the exercise calories rule (§16). */
export function PrivacySection() {
  const { preferences: p, update, loaded } = usePreferences();
  const diaryHidden = p.hidden_categories.includes("medication");

  return (
    <Card id="privacy" className="shadow-soft scroll-mt-24">
      <CardHeader>
        <CardTitle>Privacy</CardTitle>
        <CardDescription>Your data is only visible to you. These options control what shows on screen.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        <SettingRow
          id="privacy_mode"
          label="Privacy mode"
          help="Blurs body weight and other sensitive numbers on the dashboard until tapped."
        >
          <Switch
            id="privacy_mode"
            checked={p.privacy_mode}
            disabled={!loaded}
            onCheckedChange={(v) => update({ privacy_mode: v })}
          />
        </SettingRow>
        <SettingRow
          id="hide_diary"
          label="Hide the injection diary"
          help="Removes it from navigation, the dashboard and the calendar. Your records are kept."
        >
          <Switch
            id="hide_diary"
            checked={diaryHidden}
            disabled={!loaded}
            onCheckedChange={(v) =>
              update({
                hidden_categories: v
                  ? [...new Set([...p.hidden_categories, "medication"])]
                  : p.hidden_categories.filter((c) => c !== "medication"),
              })
            }
          />
        </SettingRow>
        <SettingRow
          id="deduct_exercise_calories"
          label="Add exercise calories to my daily target"
          help="Off by default. Exercise calories are estimates."
        >
          <Switch
            id="deduct_exercise_calories"
            checked={p.deduct_exercise_calories}
            disabled={!loaded}
            onCheckedChange={(v) => update({ deduct_exercise_calories: v })}
          />
        </SettingRow>
      </CardContent>
    </Card>
  );
}
