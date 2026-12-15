import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("calorie calculator and targets", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("goals");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/goals");
    await page.getByRole("tab", { name: "Calculator and targets" }).click();
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  async function fillCalculator(page: import("@playwright/test").Page) {
    await page.getByLabel("Age", { exact: true }).fill("30");
    await page.getByLabel("Sex used for the calculation").selectOption("male");
    await page.getByLabel("Height", { exact: true }).fill("180");
    await page.getByLabel("Body weight", { exact: true }).fill("85");
    await page.getByLabel("Activity level", { exact: true }).selectOption("moderate");
  }

  test("estimates needs, keeps hand-set values and saves dated history", async ({ page }) => {
    await expect(page.getByText("Fill in age, sex, height and body weight")).toBeVisible();
    await fillCalculator(page);

    const needs = page.getByRole("definition");
    await expect(needs.nth(0)).toHaveText("1,830 kcal");
    await expect(needs.nth(1)).toHaveText("2,837 kcal");
    await expect(page.getByLabel("Daily calories")).toHaveValue("2840");
    await expect(page.getByLabel("Daily protein")).toHaveValue("170");

    await page.getByLabel("Current goal", { exact: true }).selectOption("fat_loss");
    await expect(page.getByLabel("Deficit (−) or surplus (+)")).toHaveValue("-20");
    await expect(page.getByLabel("Daily calories")).toHaveValue("2270");
    await expect(page.getByTestId("projection")).toContainText("about −0.52 kg a week");

    await page.getByLabel("Daily protein").fill("180");
    await expect(page.getByText("Set by you. Suggested 170.")).toBeVisible();
    // A later change to the calculator doesn't undo the hand-set value.
    await page.getByLabel("Deficit (−) or surplus (+)").fill("-15");
    await expect(page.getByLabel("Daily calories")).toHaveValue("2410");
    await expect(page.getByLabel("Daily protein")).toHaveValue("180");

    await page.getByRole("button", { name: "Save targets" }).click();
    await expect(page.getByText("Targets saved.")).toBeVisible();
    const row = page.getByTestId("target-row").first();
    await expect(row).toContainText("Current");
    await expect(row).toContainText("Mifflin-St Jeor");
    await expect(row).toContainText("2,410 kcal · Protein 180 g");
    await expect(row).toContainText("Set by you: protein");

    // Saved inputs and targets come back after a reload.
    await page.reload();
    await page.getByRole("tab", { name: "Calculator and targets" }).click();
    await expect(page.getByLabel("Age", { exact: true })).toHaveValue("30");
    await expect(page.getByLabel("Daily protein")).toHaveValue("180");
    await expect(page.getByLabel("Daily calories")).toHaveValue("2410");
    await expectNoHorizontalOverflow(page);

    const { data } = await admin()
      .from("nutrition_targets")
      .select("method, manual_overrides, safety_flags, calculation_inputs")
      .eq("user_id", user.id);
    expect(data).toHaveLength(1);
    expect(data![0].method).toBe("mifflin_st_jeor");
    expect(data![0].manual_overrides).toEqual(["proteinG"]);
    expect(data![0].calculation_inputs).toMatchObject({ bmr: 1830, tdee: 2837, goal: "fat_loss" });
  });

  test("warns about very low targets without blocking them, and keeps earlier targets", async ({ page }) => {
    await fillCalculator(page);
    await page.getByRole("button", { name: "Save targets" }).click();
    await expect(page.getByText("Targets saved.")).toBeVisible();

    await page.getByLabel("Daily calories").fill("1300");
    // Carbohydrates follow a hand-set calorie target: (1300 − 680 − 51 × 9) / 4 ≈ 40.
    await expect(page.getByLabel("Daily carbohydrates")).toHaveValue("40");
    const warning = page.getByTestId("safety-flags");
    await expect(warning).toContainText("below your estimated BMR");
    await expect(warning).toContainText("below the minimum");
    await expect(warning).toContainText("more than 1% of body weight a week");

    const tomorrow = new Date(Date.now() + 36 * 3600 * 1000).toLocaleDateString("en-CA", {
      timeZone: "Australia/Sydney",
    });
    await page.getByLabel("Start date", { exact: true }).fill(tomorrow);
    await page.getByRole("button", { name: "Save targets" }).click();
    await expect(page.getByText(/Targets saved\. They start on/)).toBeVisible();

    const rows = page.getByTestId("target-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Upcoming");
    await expect(rows.nth(0)).toContainText("below your estimated BMR");
    await expect(rows.nth(1)).toContainText("Current");

    await page.getByRole("button", { name: /Remove targets starting/ }).click();
    await expect(page.getByText("Upcoming targets removed.")).toBeVisible();
    await expect(rows).toHaveCount(1);
  });
});

test.describe("goals", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("goal-list");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("adds, changes, pauses and completes goals while keeping history", async ({ page }) => {
    // A weigh-in before the goal starts and one after, to show progress.
    const db = admin();
    await db.from("body_measurements").insert([
      { user_id: user.id, measured_on: "2026-01-01", measurement_type: "body_weight", value: 90, unit: "kg" },
      { user_id: user.id, measured_on: "2099-01-01", measurement_type: "body_weight", value: 86, unit: "kg" },
    ]);

    await page.goto("/goals");
    await expect(page.getByText("No goals yet.")).toBeVisible();
    await expect(page.getByTestId("nutrition-targets-summary")).toContainText("Not set yet.");

    // Target weight with progress.
    await page.getByRole("button", { name: "Add goal" }).click();
    await page.getByLabel("Type of goal").selectOption("body_weight");
    await page.getByLabel("Target", { exact: true }).fill("82");
    await page.getByRole("button", { name: "Add goal" }).last().click();
    await expect(page.getByText("Goal added.")).toBeVisible();
    const weightCard = page.getByTestId("goal-card").filter({ hasText: "Target body weight" });
    await expect(weightCard).toContainText("Reach 82 kg");
    await expect(weightCard).toContainText("Now 86 kg, started at 90 kg. Target 82 kg.");
    await expect(weightCard.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "50%");

    // Steps with nothing logged shows missing data, not zero.
    await page.getByRole("button", { name: "Add goal" }).first().click();
    await page.getByLabel("Type of goal").selectOption("daily_steps");
    await page.getByLabel("Target", { exact: true }).fill("10000");
    await page.getByRole("button", { name: "Add goal" }).last().click();
    const stepsCard = page.getByTestId("goal-card").filter({ hasText: "Daily steps" });
    await expect(stepsCard).toContainText("Nothing logged today yet.");
    await expect(stepsCard.getByRole("progressbar")).toHaveCount(0);

    // Validation.
    await page.getByRole("button", { name: "Add goal" }).first().click();
    await page.getByLabel("Type of goal").selectOption("milestone");
    await page.getByRole("button", { name: "Add goal" }).last().click();
    await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Describe the milestone.");
    await page.getByLabel("Milestone", { exact: true }).fill("First chin-up");
    await page.getByRole("button", { name: "Add goal" }).last().click();
    await expect(page.getByTestId("goal-card")).toHaveCount(3);

    // Changing keeps the old goal as history.
    await page.getByRole("button", { name: "Change Reach 82 kg" }).click();
    await page.getByLabel("Target", { exact: true }).fill("80");
    await page.getByRole("button", { name: "Save change" }).click();
    await expect(page.getByText("Goal changed.")).toBeVisible();
    await expect(page.getByTestId("goal-card").filter({ hasText: "Target body weight" })).toContainText("Reach 80 kg");
    await expect(page.getByTestId("goal-history-row").filter({ hasText: "Reach 82 kg" })).toContainText("Changed");

    // Pause, resume, complete.
    await page.getByRole("button", { name: "More actions for 10,000 steps a day" }).click();
    await page.getByRole("menuitem", { name: "Pause" }).click();
    await expect(stepsCard).toContainText("Paused");
    await page.getByRole("button", { name: "More actions for 10,000 steps a day" }).click();
    await page.getByRole("menuitem", { name: "Resume" }).click();
    await expect(stepsCard).not.toContainText("Paused");
    await page.getByRole("button", { name: "More actions for First chin-up" }).click();
    await page.getByRole("menuitem", { name: "Mark as completed" }).click();
    await expect(page.getByTestId("goal-history-row").filter({ hasText: "First chin-up" })).toContainText("Completed");
    await expect(page.getByTestId("goal-card")).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
  });

  test("the current fitness goal sets the calculator's starting goal", async ({ page }) => {
    await page.goto("/goals");
    await page.getByRole("button", { name: "Add goal" }).click();
    await page.getByLabel("Type of goal").selectOption("fitness_goal");
    await page.getByLabel("Fitness goal").selectOption("muscle_gain");
    await page.getByRole("button", { name: "Add goal" }).last().click();
    await expect(page.getByTestId("goal-card")).toContainText("Muscle gain");

    await page.getByRole("button", { name: "Set targets" }).click();
    await expect(page.getByLabel("Current goal", { exact: true })).toHaveValue("muscle_gain");
    await expect(page.getByLabel("Deficit (−) or surplus (+)")).toHaveValue("10");
  });
});
