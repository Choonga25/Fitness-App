import { expect, test, type Page } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

const sydneyToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
const shift = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function exportFile(page: Page, includePrivate: boolean) {
  await page.getByRole("button", { name: "Export" }).click();
  const dialog = page.getByRole("dialog");
  if (includePrivate) await dialog.getByLabel("Include private diary events").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Save calendar file" }).click(),
  ]);
  const chunks = await (await download.createReadStream()).toArray();
  return Buffer.concat(chunks).toString("utf8");
}

test.describe("unified calendar", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("calendar");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("shows every category, filters, adds and edits events, and exports", async ({ page }) => {
    const today = sydneyToday();
    const db = admin();
    const results = await Promise.all([
      db.from("cardio_sessions").insert({
        user_id: user.id,
        session_date: today,
        activity_type: "incline_walk",
        duration_seconds: 1800,
      }),
      db.from("body_measurements").insert({
        user_id: user.id,
        measured_on: today,
        measurement_type: "body_weight",
        value: 82.4,
        unit: "kg",
      }),
      db.from("medication_schedules").insert({
        user_id: user.id,
        medication_name: "Medication A",
        interval_days: 7,
        time_of_day: "23:30",
        start_date: today,
      }),
      db.from("scheduled_workouts").insert({ user_id: user.id, scheduled_date: shift(today, 1), is_rest_day: true }),
    ]);
    for (const r of results) expect(r.error).toBeNull();

    await page.goto("/calendar");
    const selected = page.getByTestId("calendar-selected");
    await expect(selected.getByTestId("calendar-event")).toHaveCount(3);
    await expect(selected.locator('[data-category="cardio"]')).toContainText("30 min");
    await expect(selected.locator('[data-category="measurement"]')).toContainText("Weigh-in");
    await expect(selected.locator('[data-category="measurement"]')).not.toContainText("82");
    await expect(selected.locator('[data-category="medication"]')).toContainText("Medication A");
    await expectNoHorizontalOverflow(page);

    // Filters hide a category and are remembered.
    await page.getByTestId("calendar-filters").getByRole("button", { name: "Cardio" }).click();
    await expect(selected.locator('[data-category="cardio"]')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("calendar-selected").getByTestId("calendar-event")).toHaveCount(2);
    await page.getByTestId("calendar-filters").getByRole("button", { name: "Cardio" }).click();

    // Add, then edit, a custom event.
    await page.getByRole("button", { name: "Add an event" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Physio");
    await dialog.getByLabel("Starts (optional)").fill("09:00");
    await dialog.getByLabel("Ends (optional)").fill("10:00");
    await dialog.getByRole("button", { name: "Save event" }).click();
    await expect(page.getByText("Event saved.")).toBeVisible();
    await expect(page.getByTestId("calendar-selected")).toContainText("09:00–10:00 Physio");
    await page.getByRole("button", { name: "Edit Physio" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Physio appointment");
    await dialog.getByRole("button", { name: "Save event" }).click();
    await expect(page.getByTestId("calendar-selected")).toContainText("Physio appointment");

    // Day view, next day: the rest day from the planner.
    await page.getByRole("button", { name: "Day", exact: true }).click();
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(page.getByTestId("calendar-day-view")).toContainText("Rest day");
    await page.getByRole("button", { name: "Today" }).click();
    await page.getByRole("button", { name: "Month", exact: true }).click();

    // Export leaves private diary events out unless ticked, and never names the medication.
    const plain = await exportFile(page, false);
    expect(plain).toContain("SUMMARY:Physio appointment");
    expect(plain).toContain("SUMMARY:Incline treadmill walk");
    expect(plain).not.toContain("you have a reminder");
    expect(plain).not.toContain("Medication");
    const withPrivate = await exportFile(page, true);
    expect(withPrivate).toContain("SUMMARY:GetJacked: you have a reminder");
    expect(withPrivate).not.toContain("Medication");

    // Remove the custom event.
    await page.getByRole("button", { name: "Remove Physio appointment" }).click();
    await expect(page.getByText("Event removed.")).toBeVisible();
    await expect(page.getByTestId("calendar-selected")).not.toContainText("Physio");

    // Hiding the diary removes its events and filter from the calendar.
    await page.goto("/settings");
    await page.getByLabel("Hide the injection diary").click();
    await expect(page.getByLabel("Hide the injection diary")).toBeChecked();
    await page.goto("/calendar");
    await expect(page.getByTestId("calendar-selected").getByTestId("calendar-event")).toHaveCount(2);
    await expect(page.getByTestId("calendar-filters")).not.toContainText("Injection diary");
    await expect(page.getByTestId("calendar-selected")).not.toContainText("Medication");
  });
});
