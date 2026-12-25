import { expect, test, type Page } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

/** A date in Sydney, `offset` days from today, as YYYY-MM-DD. */
function sydneyDate(offset = 0): string {
  const d = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(d);
}

async function weighIn(page: Page, kg: string, date: string) {
  const before = await page.getByTestId("weigh-in").count();
  await page.getByLabel("Weight (kg)").fill(kg);
  await page.getByLabel("Date", { exact: true }).fill(date);
  await page.getByRole("button", { name: "Add weigh-in" }).click();
  await expect(page.getByTestId("weigh-in")).toHaveCount(before + 1);
  await expect(page.getByLabel("Weight (kg)")).toHaveValue("");
}

test.describe("body weight and measurements", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("body");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("logs weigh-ins with 7-day averages, a chart, edits and removal", async ({ page }) => {
    await page.goto("/body");
    await expect(page.getByText("No weigh-ins yet.")).toBeVisible();
    await weighIn(page, "80", sydneyDate(-8));
    await weighIn(page, "79.4", sydneyDate(-2));
    await weighIn(page, "79", sydneyDate(0));

    await expect(page.getByTestId("weight-latest")).toHaveText("79 kg");
    await expect(page.getByTestId("weight-average")).toHaveText("79.2 kg");
    await expect(page.getByTestId("weight-week")).toHaveText("−0.8 kg");
    await expect(page.getByTestId("weight-month")).toHaveText("Not enough weigh-ins");
    await expect(page.getByTestId("weight-chart")).toBeVisible();
    await expect(page.getByTestId("weigh-in")).toHaveCount(3);
    await expectNoHorizontalOverflow(page);

    // Correct today's weigh-in.
    await page.getByRole("button", { name: `Edit weigh-in on ${sydneyDate(0)}` }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Body weight (kg)").fill("78.6");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("weight-latest")).toHaveText("78.6 kg");

    // Remove the oldest: no week-on-week change any more.
    await page.getByRole("button", { name: `Remove weigh-in on ${sydneyDate(-8)}` }).click();
    await expect(page.getByTestId("weigh-in")).toHaveCount(2);
    await expect(page.getByTestId("weight-week")).toHaveText("Not enough weigh-ins");

    // The dashboard card reads the same weigh-ins.
    await page.goto("/dashboard");
    await expect(page.getByTestId("weight-summary")).toContainText("78.6 kg");
  });

  test("records tape measurements left and right, estimates body fat and composition", async ({ page }) => {
    await page.goto("/body");
    await weighIn(page, "85", sydneyDate(0));
    await page.getByRole("tab", { name: "Measurements" }).click();

    // No height or sex yet: the tape estimate says what's missing.
    await page.getByRole("button", { name: "Estimate from tape measurements" }).click();
    await expect(page.getByTestId("tape-note")).toContainText("Add your height and sex");

    await admin().from("profiles").update({ height_cm: 180, sex_for_calculation: "male" }).eq("user_id", user.id);
    await page.reload();
    await page.getByRole("tab", { name: "Measurements" }).click();
    await page.getByLabel("Neck (cm)").fill("38");
    await page.getByLabel("Waist (cm)").fill("85");
    await page.getByLabel("Upper arm (left) (cm)").fill("40");
    await page.getByLabel("Upper arm (right) (cm)").fill("40.5");
    await page.getByRole("button", { name: "Estimate from tape measurements" }).click();
    await expect(page.getByTestId("tape-note")).toContainText("US Navy method");
    await expect(page.getByLabel("Body fat (%)")).toHaveValue("16.1");
    await expect(page.getByLabel("How it was measured")).toHaveValue("navy_tape");
    await page.getByRole("button", { name: "Save measurements" }).click();
    await expect(page.getByText("5 measurements saved.")).toBeVisible();

    const latest = page.getByTestId("latest-measurements");
    await expect(latest).toContainText("Upper arm (left)");
    await expect(latest).toContainText("40.5 cm");
    await expect(latest.getByRole("row", { name: /Body fat/ })).toContainText("Estimate");
    await expect(page.getByTestId("composition")).toContainText("Estimate");
    await expect(page.getByTestId("lean-mass")).toHaveText(/^7\d(\.\d)? kg$/);
    await expect(page.getByTestId("measurement-chart")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Remove a single reading.
    await page.getByRole("button", { name: `Remove upper arm (right) on ${sydneyDate(0)}` }).click();
    await expect(latest).not.toContainText("Upper arm (right)");
  });
});
