import { expect, test, type Page } from "@playwright/test";
import { createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

const day = (page: Page, name: string) => page.locator(`[data-testid="plan-day"][data-day="${name}"]`);

async function newProgramme(page: Page, split: string, suggested: boolean) {
  await page.getByRole("tab", { name: "Programmes" }).click();
  await page.getByRole("button", { name: "New programme" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Split").selectOption({ label: split });
  await dialog.getByLabel(suggested ? "Yes, suggest exercises" : "No, start with empty days").check();
  await dialog.getByRole("button", { name: "Create programme" }).click();
  await expect(page.getByText("Programme created.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test.describe("programmes and weekly planner", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("train");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/training");
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("starts a split with suggested exercises, then edits and swaps them", async ({ page }) => {
    await expect(page.getByText("You don't have a programme yet.")).toBeVisible();
    await newProgramme(page, "Push, pull, legs", true);

    const card = page.getByTestId("programme-card");
    await expect(card.getByText("Active", { exact: true })).toBeVisible();
    await expect(card.getByLabel("Sunday")).toHaveValue("");
    await expect(card.getByTestId("workout-row")).toHaveCount(3);

    await card.getByTestId("workout-row").filter({ hasText: "Push" }).click();
    let dialog = page.getByRole("dialog");
    const names = dialog.getByTestId("template-exercise-name");
    await expect(names).toHaveCount(6);
    await expect(names.first()).toHaveText("1. Barbell bench press");

    // Swap uses a suggested alternative for the same main muscle.
    await dialog.getByRole("button", { name: "Swap Barbell bench press" }).click();
    const suggestions = dialog.getByTestId("swap-suggestions").getByRole("button");
    await expect(suggestions.first()).toBeVisible();
    const swapped = (await suggestions.first().locator("span").first().textContent())!;
    await suggestions.first().click();
    await expect(names.first()).toHaveText(`1. ${swapped}`);

    // Change by hand: reorder, remove and add.
    await dialog.getByRole("button", { name: "Move Overhead press up" }).click();
    await expect(names.first()).toHaveText("1. Overhead press");
    await dialog.getByRole("button", { name: "Remove Overhead cable triceps extension" }).click();
    await dialog.getByRole("button", { name: "Add exercise" }).click();
    await dialog.getByLabel("Search exercises").fill("pec deck");
    await dialog
      .getByRole("button", { name: /^Pec deck/ })
      .first()
      .click();
    await expect(names).toHaveCount(6);
    await dialog.getByLabel("Rest timer").selectOption({ label: "N/A, no rest timer" });
    await dialog.getByRole("button", { name: "Save workout" }).click();
    await expect(page.getByText("Push saved.")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card.getByTestId("workout-row").filter({ hasText: "Push" })).toContainText(
      "6 exercises · No rest timer",
    );

    await card.getByTestId("workout-row").filter({ hasText: "Push" }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("template-exercise-name").first()).toHaveText("1. Overhead press");
    await expect(dialog.getByTestId("template-exercise-name").last()).toHaveText(/6\. Pec deck/);
    await expectNoHorizontalOverflow(page);
  });

  test("starts with empty days, turns the rest timer off, and moves a day this week only", async ({ page }) => {
    await newProgramme(page, "Push, pull, legs", false);
    const card = page.getByTestId("programme-card");
    await expect(card.getByTestId("workout-row").first()).toContainText("0 exercises");

    await card.getByRole("button", { name: "Programme settings" }).click();
    const settings = page.getByRole("dialog");
    await settings.getByLabel("Rest timer").click();
    await settings.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Programme saved.")).toBeVisible();
    await expect(card).toContainText("Rest timer N/A");

    await page.getByRole("tab", { name: "This week" }).click();
    await expect(page.getByTestId("week-label")).toContainText("This week");
    await expect(page.getByTestId("plan-day")).toHaveCount(7);
    await expect(day(page, "Monday").getByTestId("plan-day-workout")).toHaveText("Push");
    await expect(day(page, "Sunday").getByTestId("plan-day-workout")).toHaveText("Rest day");

    await page.getByRole("button", { name: "Change Monday" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Or move this day to").selectOption({ index: 6 }); // Sunday, the last day of the week;
    await dialog.getByRole("button", { name: "Save day" }).click();
    await expect(page.getByText("Moved to Sunday.")).toBeVisible();
    await expect(day(page, "Sunday").getByTestId("plan-day-workout")).toHaveText("Push");
    await expect(day(page, "Sunday")).toContainText("Moved from Monday");
    await expect(day(page, "Monday").getByTestId("plan-day-workout")).toHaveText("Rest day");

    // Next week still follows the programme.
    await page.getByRole("button", { name: "Next week" }).click();
    await expect(page.getByTestId("week-label")).toContainText("Next week");
    await expect(day(page, "Monday").getByTestId("plan-day-workout")).toHaveText("Push");
    await page.getByRole("button", { name: "Previous week" }).click();

    await page.getByRole("button", { name: "Change Sunday" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Back to programme" }).click();
    await expect(day(page, "Sunday").getByTestId("plan-day-workout")).toHaveText("Rest day");
    await expectNoHorizontalOverflow(page);
  });
});
