import { expect, test, type Page } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

function sydneyDate(offset = 0): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
}

async function addSteps(page: Page, steps: string, date: string) {
  const before = await page.getByTestId("steps-day").count();
  await page.getByLabel("Steps", { exact: true }).fill(steps);
  await page.getByLabel("Date", { exact: true }).fill(date);
  await page.getByRole("button", { name: "Save steps" }).click();
  await expect(page.getByTestId("steps-day")).toHaveCount(before + 1);
}

test.describe("steps", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("steps");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("logs steps against goals that change over time, with history and charts", async ({ page }) => {
    // An older 8,000 goal replaced by 10,000 from yesterday.
    const db = admin();
    const { data: old } = await db
      .from("goals")
      .insert({
        user_id: user.id,
        goal_type: "daily_steps",
        title: "8000 steps a day",
        target_value: 8000,
        unit: "steps",
        start_date: sydneyDate(-60),
        status: "superseded",
      })
      .select("id")
      .single();
    await db.from("goals").insert({
      user_id: user.id,
      goal_type: "daily_steps",
      title: "10000 steps a day",
      target_value: 10000,
      unit: "steps",
      start_date: sydneyDate(-1),
      status: "active",
      supersedes_id: old!.id,
    });

    await page.goto("/steps");
    await expect(page.getByText("No steps logged yet.")).toBeVisible();
    await addSteps(page, "9000", sydneyDate(-2)); // met the 8,000 goal then
    await addSteps(page, "9000", sydneyDate(-1)); // missed the 10,000 goal
    await addSteps(page, "12000", sydneyDate(0));

    await expect(page.getByTestId("steps-today")).toHaveText("12,000");
    await expect(page.getByTestId("steps-goal-text")).toHaveText("120% of your 10,000 step goal.");
    await expect(page.getByTestId("steps-goal-rate")).toHaveText("67%");
    await expect(page.getByTestId("steps-days-logged")).toHaveText("3 of 30");
    await expect(page.getByTestId("steps-day").nth(2)).toContainText("Goal met");
    await expect(page.getByTestId("steps-day").nth(1)).toContainText("90% of goal");
    await expect(page.getByTestId("steps-chart")).toBeVisible();
    await page.getByRole("button", { name: "Weeks" }).click();
    await expect(page.getByTestId("steps-chart")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Saving the same day again replaces the count rather than adding to it.
    await page.getByRole("button", { name: `Change steps on ${sydneyDate(0)}` }).click();
    await expect(page.getByLabel("Steps", { exact: true })).toHaveValue("12000");
    await page.getByLabel("Steps", { exact: true }).fill("6500");
    await page.getByRole("button", { name: "Save steps" }).click();
    await expect(page.getByTestId("steps-today")).toHaveText("6,500");
    await expect(page.getByTestId("steps-day")).toHaveCount(3);

    await page.getByRole("button", { name: `Remove steps on ${sydneyDate(-2)}` }).click();
    await expect(page.getByTestId("steps-day")).toHaveCount(2);

    await page.goto("/dashboard");
    await expect(page.getByTestId("steps-summary")).toHaveText("65% of your 10,000 step goal.");
  });
});
