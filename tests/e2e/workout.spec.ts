import { expect, test, type Page } from "@playwright/test";
import { createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

async function addExercise(page: Page, search: string, name: string) {
  await page.getByRole("button", { name: "Add exercise" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Search exercises").fill(search);
  await dialog
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const exercise = (page: Page, name: string) =>
  page
    .getByTestId("log-exercise")
    .filter({ has: page.getByTestId("log-exercise-name").getByText(name, { exact: true }) });

test.describe("live workout logging", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("log");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/training");
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("logs sets, survives a reload, resumes, finishes with a summary and shows last time", async ({ page }) => {
    await page.getByRole("button", { name: "Start an empty workout" }).click();
    await expect(page).toHaveURL(/\/training\/workout$/);
    await addExercise(page, "barbell bench", "Barbell bench press");
    await addExercise(page, "plank", "Plank");

    const bench = exercise(page, "Barbell bench press");
    await expect(bench.getByTestId("log-set")).toHaveCount(3);
    await bench.getByLabel("Barbell bench press set 1 Weight (kg)").fill("60");
    await bench.getByLabel("Barbell bench press set 1 Reps").fill("8");
    await bench.getByRole("button", { name: "Complete Barbell bench press set 1" }).click();
    await expect(bench.getByTestId("log-set").first()).toHaveAttribute("data-done", "true");

    // Quick adjustments on the next set, starting from the weight just used last time or typed.
    await bench.getByLabel("Barbell bench press set 2 Weight (kg)").fill("60");
    await bench.getByRole("button", { name: "Increase Weight (kg) for Barbell bench press set 2 by 2.5" }).click();
    await expect(bench.getByLabel("Barbell bench press set 2 Weight (kg)")).toHaveValue("62.5");
    await bench.getByLabel("Barbell bench press set 2 Reps").fill("6");
    await bench.getByRole("button", { name: "Complete Barbell bench press set 2" }).click();

    // A set can't be ticked with nothing in it and no previous session.
    await bench.getByRole("button", { name: "Complete Barbell bench press set 3" }).click();
    await expect(page.getByText("Enter the reps first.")).toBeVisible();

    const plank = exercise(page, "Plank");
    await plank.getByLabel("Plank set 1 Seconds").fill("45");
    await plank.getByRole("button", { name: "Complete Plank set 1" }).click();
    await expect(page.getByTestId("sets-done")).toHaveText("3 of 6 sets done");

    // Closing the page doesn't lose anything.
    await page.reload();
    await expect(exercise(page, "Barbell bench press").getByLabel("Barbell bench press set 2 Weight (kg)")).toHaveValue(
      "62.5",
    );
    await expect(page.getByTestId("sets-done")).toHaveText("3 of 6 sets done");
    await expect(page.getByTestId("sync-state")).toHaveText(/Saved$/, { timeout: 10_000 });

    // The dashboard shows it's in progress, and leaving and coming back offers to resume.
    await page.goto("/dashboard");
    await expect(page.getByTestId("today-workout")).toContainText("In progress");
    await page.goto("/training");
    await expect(page.getByTestId("unfinished-workout")).toContainText("Workout in progress: Workout");
    await page.getByRole("link", { name: "Resume workout" }).click();
    await expect(page.getByTestId("sets-done")).toHaveText("3 of 6 sets done");

    await page.getByRole("button", { name: "Finish", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("3 unticked sets will be left out.");
    await dialog.getByRole("button", { name: "Save and finish" }).click();
    const summary = page.getByTestId("workout-summary");
    await expect(summary.getByTestId("summary-sets")).toHaveText("3");
    await expect(summary.getByTestId("summary-reps")).toHaveText("14");
    await expect(summary.getByTestId("summary-volume")).toHaveText("855 kg");
    await expectNoHorizontalOverflow(page);

    // The next workout shows what was done last time, and ticking a blank set uses it.
    await page.getByRole("button", { name: "Back to training" }).click();
    await expect(page.getByTestId("unfinished-workout")).toHaveCount(0);
    await page.getByRole("button", { name: "Start an empty workout" }).click();
    await addExercise(page, "barbell bench", "Barbell bench press");
    const again = exercise(page, "Barbell bench press");
    await expect(again.getByTestId("previous-summary")).toHaveText("Last time: 60 × 8, 62.5 × 6");
    await expect(again.getByTestId("previous-set").first()).toHaveText("60 × 8");
    await again.getByRole("button", { name: "Complete Barbell bench press set 1" }).click();
    await expect(again.getByLabel("Barbell bench press set 1 Weight (kg)")).toHaveValue("60");
    await expect(again.getByLabel("Barbell bench press set 1 Reps")).toHaveValue("8");

    await page.getByRole("button", { name: "Discard workout" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Discard workout" }).click();
    await expect(page.getByText("No workout in progress")).toBeVisible();
  });

  test("starts today's planned workout and marks the day done", async ({ page }) => {
    await page.getByRole("tab", { name: "Programmes" }).click();
    await page.getByRole("button", { name: "New programme" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Split").selectOption({ label: "Push, pull, legs" });
    await dialog.getByLabel("Yes, suggest exercises").check();
    await dialog.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Make sure today is a Push day, whatever day the test runs.
    const today = new Intl.DateTimeFormat("en-AU", { weekday: "long", timeZone: "Australia/Sydney" }).format(
      new Date(),
    );
    const card = page.getByTestId("programme-card");
    const pattern = card.getByLabel(today, { exact: true });
    if (
      (await pattern.inputValue()) === "" ||
      !(await pattern.locator("option:checked").textContent())?.includes("Push")
    ) {
      await pattern.selectOption({ label: "Push" });
      await expect(page.getByText(`${today} updated.`)).toBeVisible();
    }

    await page.getByRole("tab", { name: "This week" }).click();
    await page.getByRole("button", { name: "Start Push" }).click();
    await expect(page).toHaveURL(/\/training\/workout$/);
    await expect(page.getByRole("heading", { name: "Push", level: 1 })).toBeVisible();
    await expect(page.getByTestId("log-exercise")).toHaveCount(6);

    const first = page.getByTestId("log-exercise").first();
    const name = (await first.getByTestId("log-exercise-name").textContent())!;
    await first.getByLabel(`${name} set 1 Weight (kg)`).fill("50");
    await first.getByLabel(`${name} set 1 Reps`).fill("10");
    await first.getByRole("button", { name: `Complete ${name} set 1` }).click();
    await page.getByRole("button", { name: "Finish", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Save and finish" }).click();
    await expect(page.getByTestId("workout-summary")).toBeVisible();

    await page.getByRole("button", { name: "Back to training" }).click();
    const todayCard = page.locator(`[data-testid="plan-day"][data-day="${today}"]`);
    await expect(todayCard).toContainText("Done");
    await expect(page.getByRole("button", { name: "Start Push" })).toHaveCount(0);
    await page.goto("/dashboard");
    await expect(page.getByTestId("today-workout")).toContainText("Push");
    await expect(page.getByTestId("today-workout")).toContainText("Done");
  });
});
