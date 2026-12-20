import { expect, test, type Page } from "@playwright/test";
import { createUser, deleteUser, signIn } from "./support";

async function startWithBench(page: Page) {
  await page.goto("/training");
  await page.getByRole("button", { name: "Start an empty workout" }).click();
  await expect(page).toHaveURL(/\/training\/workout$/);
  await page.getByRole("button", { name: "Add exercise" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Search exercises").fill("barbell bench");
  await dialog
    .getByRole("button", { name: /^Barbell bench press/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function logSet(page: Page, n: number, kg: string, reps: string) {
  await page.getByLabel(`Barbell bench press set ${n} Weight (kg)`).fill(kg);
  await page.getByLabel(`Barbell bench press set ${n} Reps`).fill(reps);
  await page.getByRole("button", { name: `Complete Barbell bench press set ${n}` }).click();
}

async function finish(page: Page) {
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save and finish" }).click();
  await expect(page.getByTestId("workout-summary")).toBeVisible();
}

test.describe("rest timer, weight step and personal records", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("rest");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("runs an adjustable rest timer that can be N/A, steps by the chosen weight, and announces records", async ({
    page,
  }) => {
    await startWithBench(page);
    await logSet(page, 1, "60", "8");
    const timer = page.getByTestId("rest-timer");
    await expect(timer).toBeVisible();
    await expect(page.getByTestId("rest-left")).toHaveText(/^(2:00|1:5\d)$/);
    await timer.getByRole("button", { name: "+15s" }).click();
    await expect(page.getByTestId("rest-left")).toHaveText(/^2:1\d$/);
    await timer.getByRole("button", { name: "Skip" }).click();
    await expect(timer).toHaveCount(0);

    // N/A: no timer after the next set.
    await page.getByLabel("Rest timer").selectOption({ label: "N/A, no rest timer" });
    await logSet(page, 2, "60", "8");
    await expect(page.getByTestId("log-set").nth(1)).toHaveAttribute("data-done", "true");
    await expect(page.getByTestId("rest-timer")).toHaveCount(0);

    // A different quick weight step.
    await page.getByLabel("Quick weight buttons").selectOption({ label: "5 kg" });
    await page.getByLabel("Barbell bench press set 3 Weight (kg)").fill("60");
    await page.getByRole("button", { name: "Increase Weight (kg) for Barbell bench press set 3 by 5" }).click();
    await expect(page.getByLabel("Barbell bench press set 3 Weight (kg)")).toHaveValue("65");
    await page.getByLabel("Barbell bench press set 3 Weight (kg)").fill("");
    await finish(page);
    // First time with an exercise isn't announced as a record.
    await expect(page.getByTestId("summary-records")).toHaveCount(0);

    await page.getByRole("button", { name: "Back to training" }).click();
    await startWithBench(page);
    await logSet(page, 1, "65", "8");
    await expect(page.getByText("New personal record: Heaviest weight, 65 kg")).toBeVisible();
    await finish(page);
    const records = page.getByTestId("summary-records");
    await expect(records).toContainText("Barbell bench press: Heaviest weight, 65 kg");
    await expect(records).toContainText("Best estimated 1-rep max");
    await expect(records).toContainText("(estimate)");
  });
});
