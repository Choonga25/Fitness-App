import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("calorie calculator and targets", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("goals");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/goals");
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
