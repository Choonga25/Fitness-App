import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

function sydneyDate(offset = 0): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
}

test.describe("cardio", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("cardio");
    const db = admin();
    await db.from("body_measurements").insert({
      user_id: user.id,
      measured_on: sydneyDate(-1),
      measurement_type: "body_weight",
      side: "none",
      value: 90,
      unit: "kg",
    });
    await db.from("goals").insert({
      user_id: user.id,
      goal_type: "weekly_cardio_minutes",
      title: "150 minutes of cardio a week",
      target_value: 150,
      unit: "min",
      start_date: sydneyDate(-10),
      status: "active",
    });
    await db.from("nutrition_targets").insert({
      user_id: user.id,
      effective_from: sydneyDate(-10),
      calories_kcal: 2200,
      protein_g: 180,
      carbs_g: 220,
      fat_g: 70,
    });
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("logs sessions with estimated or measured calories, goals, charts and the food target setting", async ({
    page,
  }) => {
    await page.goto("/cardio");
    await expect(page.getByText("No cardio logged yet.")).toBeVisible();

    // Incline walk: speed and incline give an estimate from the ACSM equation.
    await page.getByRole("button", { name: "Log cardio" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Time (minutes)").fill("30");
    await dialog.getByLabel("Speed (km/h)").fill("5");
    await dialog.getByLabel("Incline (%)").fill("12");
    // (8.52 − 1) × 90 kg × 0.5 h ≈ 339 kcal.
    await expect(dialog.getByTestId("calorie-estimate")).toContainText("About 339 kcal (estimate)");
    await dialog.getByRole("button", { name: "Save session" }).click();
    await expect(page.getByTestId("cardio-session")).toHaveCount(1);
    await expect(page.getByTestId("cardio-session").first()).toContainText("Estimate");

    // Rowing with calories from the machine.
    await page.getByRole("button", { name: "Log cardio" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Activity").selectOption("rowing");
    await expect(dialog.getByLabel("Speed (km/h)")).toHaveCount(0);
    await dialog.getByLabel("Time (minutes)").fill("20");
    await dialog.getByLabel("Distance (km)").fill("4");
    await dialog.getByLabel("Resistance level").fill("6");
    await dialog.getByLabel("From my watch or machine").check();
    await dialog.getByLabel("Calories from your device (kcal)").fill("250");
    await dialog.getByRole("button", { name: "Save session" }).click();
    await expect(page.getByTestId("cardio-session")).toHaveCount(2);
    await expect(page.getByTestId("cardio-session").first()).toContainText("Measured");
    await expect(page.getByTestId("cardio-session").first()).toContainText("4 km");

    await expect(page.getByTestId("cardio-today-minutes")).toHaveText("50 min");
    await expect(page.getByTestId("cardio-week-minutes")).toHaveText("50 min of 150");
    await expect(page.getByTestId("cardio-chart")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Edit, log again, remove.
    await page.getByRole("button", { name: `Edit Rowing on ${sydneyDate(0)}` }).click();
    await page.getByRole("dialog").getByLabel("Time (minutes)").fill("25");
    await page.getByRole("dialog").getByRole("button", { name: "Save session" }).click();
    await expect(page.getByTestId("cardio-today-minutes")).toHaveText("55 min");
    await page.getByRole("button", { name: "Log Rowing again" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Save session" }).click();
    await expect(page.getByTestId("cardio-session")).toHaveCount(3);
    await page
      .getByRole("button", { name: `Remove Rowing on ${sydneyDate(0)}` })
      .first()
      .click();
    await expect(page.getByTestId("cardio-session")).toHaveCount(2);

    // Exercise calories stay out of the food target until the setting is on.
    await page.goto("/nutrition");
    await expect(page.getByTestId("remaining")).toContainText("of 2,200 kcal");
    await expect(page.getByTestId("exercise-calories")).toHaveCount(0);
    await page.goto("/settings");
    await page.getByLabel("Add exercise calories to my daily target").click();
    await expect(page.getByLabel("Add exercise calories to my daily target")).toBeChecked();
    await page.goto("/nutrition");
    await expect(page.getByTestId("remaining")).toContainText(`of ${(2200 + 339 + 250).toLocaleString("en-AU")} kcal`);
    await expect(page.getByTestId("exercise-calories")).toContainText("(some estimated)");
  });
});
