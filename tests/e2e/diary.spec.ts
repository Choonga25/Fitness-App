import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("food diary", () => {
  let user: Awaited<ReturnType<typeof createUser>>;
  let oatsId: string;

  test.beforeEach(async ({ page }) => {
    user = await createUser("diary");
    const db = admin();
    await db.from("nutrition_targets").insert({
      user_id: user.id,
      effective_from: "2020-01-01",
      calories_kcal: 2000,
      protein_g: 150,
      carbs_g: 200,
      fat_g: 60,
    });
    const { data } = await db
      .from("foods")
      .insert({
        user_id: user.id,
        source: "custom",
        data_quality: "user_entered",
        name: "E2E Oats",
        basis: "per_100g",
        energy_kcal: 375,
        protein_g: 10,
        carbs_g: 67.5,
        fat_g: 6.25,
        serving_size: 40,
        serving_label: "1 cup",
        raw_or_cooked: "raw",
      })
      .select("id")
      .single();
    oatsId = data!.id;
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/nutrition");
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  const breakfast = (page: import("@playwright/test").Page) =>
    page.getByTestId("meal-section").filter({ has: page.getByRole("heading", { name: "Breakfast" }) });

  test("logs, edits, duplicates and removes food with totals and what's left", async ({ page }) => {
    await expect(page.getByTestId("diary-date")).toHaveText("Today");
    await expect(page.getByTestId("meal-section")).toHaveCount(4);
    await expect(page.getByTestId("remaining")).toContainText("2,000 kcal left");

    await page.getByRole("button", { name: "Add food to Breakfast" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: "Yours" }).click();
    await dialog.getByTestId("food-result").filter({ hasText: "E2E Oats" }).click();
    await expect(dialog.getByText("Weigh it before cooking")).toBeVisible();
    await expect(dialog.getByLabel("Unit")).toHaveValue("serving");
    await expect(dialog.getByTestId("log-preview")).toContainText("150 kcal for 40 g");
    await dialog.getByRole("button", { name: "Add to Breakfast" }).click();
    await expect(page.getByText("E2E Oats added to Breakfast.")).toBeVisible();

    const entries = breakfast(page).getByTestId("diary-entry");
    await expect(entries).toHaveCount(1);
    await expect(entries).toContainText("1 serving (40 g)");
    await expect(page.getByTestId("remaining")).toContainText("1,850 kcal left");

    // Edit the amount.
    await entries.getByRole("button", { name: /^E2E Oats/ }).click();
    await page.getByRole("dialog").getByLabel("Amount").fill("2");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(entries).toContainText("300 kcal");
    await expect(page.getByTestId("remaining")).toContainText("1,700 kcal left");

    // Duplicate, then remove.
    await page.getByRole("button", { name: "Options for E2E Oats" }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(entries).toHaveCount(2);
    await expect(page.getByTestId("remaining")).toContainText("1,400 kcal left");
    await page.getByRole("button", { name: "Options for E2E Oats" }).first().click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await expect(entries).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
  });

  test("saves and reuses meals, copies days and keeps history when a food changes", async ({ page }) => {
    await page.getByRole("button", { name: "Add food to Breakfast" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: "Yours" }).click();
    await dialog.getByTestId("food-result").filter({ hasText: "E2E Oats" }).click();
    await dialog.getByLabel("Unit").selectOption("g");
    await dialog.getByLabel("Amount").fill("80");
    await dialog.getByRole("button", { name: "Add to Breakfast" }).click();
    await expect(breakfast(page).getByTestId("diary-entry")).toContainText("300 kcal");

    // Save Breakfast as a meal.
    await page.getByRole("button", { name: "More options for Breakfast" }).click();
    await page.getByRole("menuitem", { name: "Save as a meal" }).click();
    await page.getByRole("dialog").getByLabel("Meal name").fill("Usual breakfast");
    await page.getByRole("dialog").getByRole("button", { name: "Save meal" }).click();
    await expect(page.getByText(/Saved “Usual breakfast”/)).toBeVisible();

    // The food changes later: today's entry must keep the logged values.
    await admin().from("foods").update({ energy_kcal: 400 }).eq("id", oatsId);

    // Tomorrow: copy breakfast from today, and add the saved meal to lunch.
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(page.getByTestId("diary-date")).not.toHaveText("Today");
    await page.getByRole("button", { name: "More options for Breakfast" }).click();
    await page.getByRole("menuitem", { name: "Copy from another day" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Copy meal" }).click();
    await expect(page.getByText("Copied 1 food into Breakfast.")).toBeVisible();
    await expect(breakfast(page).getByTestId("diary-entry")).toContainText("300 kcal");

    await page.getByRole("button", { name: "Add food to Lunch" }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("list", { name: "Recent foods" })).toContainText("E2E Oats");
    await dialog.getByRole("tab", { name: "Meals" }).click();
    await dialog.getByRole("button", { name: "Add meal" }).click();
    await expect(page.getByText("Usual breakfast added to Lunch.")).toBeVisible();
    const lunch = page.getByTestId("meal-section").filter({ has: page.getByRole("heading", { name: "Lunch" }) });
    // A saved meal is logged with the food's current values.
    await expect(lunch.getByTestId("diary-entry")).toContainText("320 kcal");

    // Back to today: still 300 kcal.
    await page.getByRole("button", { name: "Today" }).click();
    await expect(breakfast(page).getByTestId("diary-entry")).toContainText("300 kcal");
  });

  test("adds, renames and removes custom meals", async ({ page }) => {
    await page.getByRole("button", { name: "Edit meals" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("New meal name").fill("Pre-workout");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Meal added.")).toBeVisible();
    await expect(dialog.getByLabel("Name for Pre-workout")).toBeVisible();
    await dialog.getByRole("button", { name: "Move Pre-workout up" }).click();
    await page.keyboard.press("Escape");
    const names = page.getByTestId("meal-section").getByRole("heading");
    await expect(names).toHaveText(["Breakfast", "Lunch", "Dinner", "Pre-workout", "Snacks"]);

    await page.getByRole("button", { name: "Edit meals" }).click();
    await dialog.getByRole("button", { name: "Remove Pre-workout" }).click();
    await expect(page.getByText("Meal removed.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("meal-section")).toHaveCount(4);
  });
});
