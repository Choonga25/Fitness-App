import { expect, test, type Page } from "@playwright/test";
import { createUser, deleteUser, signIn } from "./support";

async function benchWorkout(page: Page, sets: [string, string][]) {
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
  await page.getByLabel("Rest timer").selectOption({ label: "N/A, no rest timer" });
  for (const [i, [kg, reps]] of sets.entries()) {
    await page.getByLabel(`Barbell bench press set ${i + 1} Weight (kg)`).fill(kg);
    await page.getByLabel(`Barbell bench press set ${i + 1} Reps`).fill(reps);
    await page.getByRole("button", { name: `Complete Barbell bench press set ${i + 1}` }).click();
    await expect(page.getByTestId("log-set").nth(i)).toHaveAttribute("data-done", "true");
  }
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save and finish" }).click();
  await expect(page.getByTestId("workout-summary")).toBeVisible();
  await page.getByRole("button", { name: "Back to training" }).click();
  await expect(page).toHaveURL(/\/training$/);
}

test.describe("workout history, progress and the week summary", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("progress");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("lists finished workouts, charts an exercise and sums up the week", async ({ page }) => {
    await page.goto("/training");
    await page.getByRole("tab", { name: "History" }).click();
    await expect(page.getByText("No finished workouts yet.")).toBeVisible();
    await page.getByRole("tab", { name: "Progress" }).click();
    await expect(page.getByText("Finish a workout to see how each exercise is progressing.")).toBeVisible();

    await benchWorkout(page, [
      ["60", "8"],
      ["60", "8"],
    ]);
    await benchWorkout(page, [
      ["65", "8"],
      ["60", "10"],
    ]);

    // Week summary: two workouts, four working sets, chest leading the muscles.
    const week = page.getByTestId("weekly-summary");
    await expect(week.getByTestId("week-workouts")).toHaveText("2");
    await expect(week.getByTestId("week-sets")).toHaveText("4");
    await expect(week.getByTestId("week-muscles")).toContainText("4");
    await expect(week.getByTestId("week-records")).toContainText("Barbell bench press: Heaviest weight, 65 kg");

    // History: newest first, and its summary shows the records it beat.
    await page.getByRole("tab", { name: "History" }).click();
    const sessions = page.getByTestId("history-session");
    await expect(sessions).toHaveCount(2);
    await expect(sessions.first()).toContainText("2 sets");
    await sessions.first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("summary-sets")).toHaveText("2");
    await expect(dialog.getByTestId("summary-records")).toContainText("Heaviest weight, 65 kg");
    await page.keyboard.press("Escape");
    await sessions.nth(1).click();
    await expect(dialog.getByTestId("summary-volume")).toHaveText("960 kg");
    await expect(dialog.getByTestId("summary-records")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Progress: the chart and plain facts for one exercise.
    await page.getByRole("tab", { name: "Progress" }).click();
    await expect(page.getByLabel("Exercise", { exact: true })).toHaveValue(/.+/);
    await expect(page.getByLabel("Exercise", { exact: true }).locator("option:checked")).toHaveText(
      "Barbell bench press",
    );
    await expect(page.getByLabel("Measure").locator("option:checked")).toHaveText("Estimated 1-rep max");
    await expect(page.getByTestId("progress-latest")).toContainText("(estimate)");
    await expect(page.getByTestId("progress-chart")).toBeVisible();
    await page.getByLabel("Measure").selectOption({ label: "Top set weight" });
    await expect(page.getByTestId("progress-latest")).toHaveText("65 kg");
    await expect(page.getByTestId("progress-previous")).toHaveText("60 kg");
    await expect(page.getByTestId("progress-trend")).toContainText("From 60 kg to 65 kg over 2 sessions (up 8.3%)");
    await expect(page.getByTestId("progress-records")).toContainText("65 kg");

    // Removing a workout takes it out of history and progress.
    await page.getByRole("tab", { name: "History" }).click();
    await sessions.first().click();
    await dialog.getByRole("button", { name: "Remove from history" }).click();
    await dialog.getByRole("button", { name: "Remove workout" }).click();
    await expect(sessions).toHaveCount(1);
    await page.getByRole("tab", { name: "Progress" }).click();
    await page.getByLabel("Measure").selectOption({ label: "Top set weight" });
    await expect(page.getByTestId("progress-latest")).toHaveText("60 kg");
    await expect(page.getByTestId("progress-records")).not.toContainText("65 kg");
    await page.getByRole("tab", { name: "This week" }).click();
    await expect(page.getByTestId("week-workouts")).toHaveText("1");
  });
});
