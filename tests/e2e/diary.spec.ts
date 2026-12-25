import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("injection diary", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("diary");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("adds a schedule, records, reschedules and flags entries", async ({ page }) => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
    const shift = (days: number) => {
      const d = new Date(`${today}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };

    await page.goto("/diary");
    await expect(page.getByTestId("diary-note")).toContainText("doesn't suggest doses");
    await page.getByRole("tab", { name: "Schedules" }).click();
    await page.getByRole("button", { name: "Add a schedule" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Medication name").fill("Medication A");
    await dialog.getByLabel("Dose (mg)").fill("100");
    await dialog.getByLabel("Volume (mL)").fill("0.5");
    await dialog.getByLabel("Label (mg/mL)").fill("200");
    await dialog.getByLabel("Every").fill("3");
    await dialog.getByLabel("Time").fill("08:00");
    await dialog.getByLabel("Starts").fill(shift(-5));
    await expectNoHorizontalOverflow(page);
    await dialog.getByRole("button", { name: "Save schedule" }).click();
    await expect(page.getByText("Schedule saved.")).toBeVisible();
    await expect(page.getByTestId("schedules")).toContainText("Every 3 days at 08:00");
    await expect(page.getByTestId("schedules")).toContainText("100 mg · 0.5 mL · 200 mg/mL");

    // Past dates with no record, and upcoming ones
    await page.getByRole("tab", { name: "Due" }).click();
    const overdue = page.getByTestId("overdue-list").getByTestId("due-entry");
    await expect(overdue).toHaveCount(2);
    await expect(page.getByTestId("upcoming-list").getByTestId("due-entry").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Record the first as completed with a site
    await overdue
      .first()
      .getByRole("button", { name: /^Record / })
      .click();
    await expect(dialog.getByLabel("Dose (mg)")).toHaveValue("100");
    await dialog.getByLabel("Injection site").selectOption("Left glute");
    await dialog.getByRole("button", { name: "Save record" }).click();
    await expect(page.getByText("Saved as completed.")).toBeVisible();
    await expect(overdue).toHaveCount(1);

    // Mark the second as missed
    await overdue.first().getByRole("button", { name: "Missed" }).click();
    await dialog.getByRole("button", { name: "Save record" }).click();
    await expect(page.getByText("Saved as missed.")).toBeVisible();
    await expect(page.getByTestId("overdue-list")).toHaveCount(0);

    // Reschedule the next upcoming one to tomorrow evening
    const upcoming = page.getByTestId("upcoming-list").getByTestId("due-entry");
    const firstUpcoming = await upcoming.first().textContent();
    await upcoming.first().getByRole("button", { name: "Reschedule" }).click();
    await dialog.getByLabel("New date date").fill(shift(1));
    await dialog.getByLabel("New date time").fill("18:30");
    await dialog.getByRole("button", { name: "Save record" }).click();
    await expect(page.getByText("Rescheduled. The new date is in Upcoming.")).toBeVisible();
    await expect(upcoming.first()).toContainText("18:30");
    expect(await upcoming.first().textContent()).not.toBe(firstUpcoming);

    // A record whose numbers don't agree is flagged, not changed
    await page.getByRole("button", { name: "Add a record" }).click();
    await dialog.getByLabel("Schedule", { exact: true }).selectOption({ label: "Medication A (Every 3 days at 08:00)" });
    await dialog.getByLabel("Dose (mg)").fill("150");
    await dialog.getByLabel("Volume (mL)").fill("0.5");
    await dialog.getByLabel("Label (mg/mL)").fill("200");
    await expect(dialog.getByTestId("review-preview")).toContainText(
      "0.5 mL at 200 mg/mL is 100 mg, but 150 mg is recorded.",
    );
    await dialog.getByRole("button", { name: "Save record" }).click();
    await expect(page.getByText("Saved as completed.")).toBeVisible();

    await page.getByRole("tab", { name: "Records" }).click();
    const records = page.getByTestId("record");
    await expect(records).toHaveCount(4);
    await expect(page.getByTestId("records-list")).toContainText("100 mg · 0.5 mL · 200 mg/mL · Left glute");
    await expect(page.getByTestId("review-flag")).toHaveCount(1);
    await expect(page.getByTestId("review-flag")).toContainText("150 mg is recorded");
    await expectNoHorizontalOverflow(page);

    const { data: rows } = await admin()
      .from("medication_entries")
      .select("status, dose_mg, needs_review, rescheduled_to")
      .eq("user_id", user.id);
    expect(rows!.filter((r) => r.status === "completed")).toHaveLength(2);
    expect(rows!.filter((r) => r.status === "missed")).toHaveLength(1);
    expect(rows!.filter((r) => r.status === "rescheduled")).toHaveLength(1);
    expect(rows!.filter((r) => r.status === "scheduled")).toHaveLength(1);
    expect(rows!.find((r) => Number(r.dose_mg) === 150)!.needs_review).toBe(true);

    // Dashboard shows the next entries, and hiding the diary removes the card
    await page.goto("/dashboard");
    await expect(page.getByTestId("medication-card")).toContainText("Medication A");
    await page.goto("/settings");
    await page.getByLabel("Hide the injection diary").click();
    await page.goto("/dashboard");
    await expect(page.getByTestId("medication-card")).toHaveCount(0);
  });
});
