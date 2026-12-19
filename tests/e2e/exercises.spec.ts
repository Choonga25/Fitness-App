import { expect, test, type Page } from "@playwright/test";
import { createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

async function closeDialog(page: Page) {
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test.describe("exercise library", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("lib");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/exercises");
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("searches and filters, and shows muscles on the diagram", async ({ page }) => {
    await expect(page.getByTestId("exercise-count")).toContainText(/1[5-9]\d exercises/);

    await page.getByLabel("Search exercises").fill("rdl");
    await expect(page.getByTestId("exercise-row")).toHaveCount(2); // matched by alias
    await page.getByLabel("Search exercises").fill("");

    await page.getByLabel("Muscle group").selectOption({ label: "Calves" });
    await page.getByLabel("Equipment").selectOption({ label: "Smith machine" });
    await expect(page.getByTestId("exercise-row")).toHaveCount(1);
    await page.getByTestId("exercise-row").click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Smith machine calf raise" })).toBeVisible();
    await expect(dialog.getByTestId("primary-muscles")).toHaveText("Calves");
    const diagram = dialog.getByTestId("muscle-diagram");
    await expect(diagram).toHaveAttribute("aria-label", /Primary: Calves\./);
    // Both calves are coloured on both views; the chest isn't.
    await expect(diagram.locator('[data-region^="calves-"][data-role="primary"]')).toHaveCount(4);
    await expect(diagram.locator('[data-region^="chest-"][data-role="none"]')).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
  });

  test("adds a custom exercise, and edits a built-in one as your own version", async ({ page }) => {
    await page.getByRole("button", { name: "Add exercise" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("E2E Landmine row");
    await dialog.getByLabel("Equipment").selectOption({ label: "Barbell" });
    await dialog.getByRole("group", { name: "Primary muscles" }).getByRole("button", { name: "Lats" }).click();
    await dialog
      .getByRole("group", { name: /Secondary muscles/ })
      .getByRole("button", { name: "Biceps" })
      .click();
    await dialog.getByRole("button", { name: "Save exercise" }).click();
    await expect(page.getByText("Exercise added.")).toBeVisible();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "E2E Landmine row" })).toBeVisible();
    await expect(dialog.getByText("Yours", { exact: true })).toBeVisible();
    await closeDialog(page);

    // Edit a built-in exercise: it's replaced by your version in the list.
    await page.getByLabel("Search exercises").fill("barbell bench press");
    await page
      .getByTestId("exercise-row")
      .filter({ hasText: /^Barbell bench press/ })
      .click();
    await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByText("saved as your own version")).toBeVisible();
    await dialog.getByLabel("Name").fill("Paused bench press");
    await dialog.getByRole("button", { name: "Save exercise" }).click();
    await expect(page.getByText("Saved your version of this exercise.")).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Paused bench press" })).toBeVisible();
    await closeDialog(page);

    await page.getByLabel("Search exercises").fill("bench press");
    const rows = page.getByTestId("exercise-row");
    await expect(rows.filter({ hasText: "Paused bench press" })).toContainText("Your version");
    await expect(rows.filter({ hasText: /^Barbell bench press/ })).toHaveCount(0);

    // Restoring the original brings the built-in one back.
    await rows.filter({ hasText: "Paused bench press" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Restore original" }).click();
    await expect(page.getByText("Original exercise restored.")).toBeVisible();
    await expect(rows.filter({ hasText: /^Barbell bench press/ })).toHaveCount(1);
  });
});
