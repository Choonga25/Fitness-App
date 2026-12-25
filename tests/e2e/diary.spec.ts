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
    await dialog
      .getByLabel("Schedule", { exact: true })
      .selectOption({ label: "Medication A (Every 3 days at 08:00)" });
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

  test("shows the calendar, weekly totals from completed records and site history", async ({ page }) => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
    const shift = (date: string, days: number) => {
      const d = new Date(`${date}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };
    const thisMonday = shift(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
    const lastMonday = shift(thisMonday, -7);
    // 10:00 UTC is the evening of the same day in Sydney.
    const at = (date: string) => `${date}T10:00:00Z`;
    const base = { user_id: user.id, medication_name: "Medication A", concentration_mg_per_ml: 200 };
    const { error } = await admin()
      .from("medication_entries")
      .insert([
        {
          ...base,
          status: "completed",
          scheduled_at: at(lastMonday),
          actual_at: at(lastMonday),
          dose_mg: 100,
          volume_ml: 0.5,
          injection_site: "Left glute",
        },
        {
          ...base,
          status: "completed",
          scheduled_at: at(shift(lastMonday, 2)),
          actual_at: at(shift(lastMonday, 2)),
          dose_mg: 120,
          volume_ml: 0.6,
          injection_site: "Right glute",
        },
        {
          ...base,
          status: "missed",
          scheduled_at: at(shift(lastMonday, 4)),
          actual_at: null,
          dose_mg: 100,
          volume_ml: 0.5,
          injection_site: null,
        },
        {
          ...base,
          status: "completed",
          scheduled_at: at(thisMonday),
          actual_at: at(thisMonday),
          dose_mg: 80,
          volume_ml: 0.4,
          injection_site: "Left glute",
        },
      ]);
    expect(error).toBeNull();

    await page.goto("/diary");
    await page.getByRole("tab", { name: "History" }).click();

    const totals = page.getByTestId("weekly-totals");
    await expect(totals.locator(`[data-week="${lastMonday}"]`)).toContainText("220");
    await expect(totals.locator(`[data-week="${lastMonday}"]`)).toContainText("1.1");
    await expect(totals.locator(`[data-week="${thisMonday}"]`)).toContainText("80");
    await expect(totals.locator(`[data-week="${thisMonday}"]`)).toContainText("(this week)");

    const sites = page.getByTestId("site");
    await expect(sites.first()).toContainText("Left glute");
    await expect(sites.first()).toContainText("2 times");
    await expect(sites.nth(1)).toContainText("Right glute");

    await page.locator(`[data-testid="day-cell"][data-date="${thisMonday}"]`).click();
    await expect(page.getByTestId("selected-day")).toContainText("Completed");
    await expect(page.getByTestId("selected-day")).toContainText("80 mg · 0.4 mL · Left glute");
    await expectNoHorizontalOverflow(page);

    await page.getByRole("button", { name: "Week", exact: true }).click();
    await page.getByRole("button", { name: "Previous week" }).click();
    const week = page.getByTestId("week-list");
    await expect(week.getByTestId("calendar-item")).toHaveCount(3);
    await expect(week).toContainText("Missed");
    await expect(week).toContainText("120 mg · 0.6 mL · Right glute");

    await page.getByRole("tab", { name: "Records" }).click();
    await page.getByLabel("Show").selectOption("missed");
    await expect(page.getByTestId("record")).toHaveCount(1);
  });

  test("sets reminders, saves a calendar file and shows an in-app reminder", async ({ page, request }) => {
    // The reminder sender only answers Supabase Cron's secret.
    expect((await request.post("/api/reminders/send")).status()).toBe(401);

    // A schedule whose reminder went off an hour ago, in Sydney time.
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Sydney",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(Date.now() - 3_600_000));
    const get = (t: string) => parts.find((x) => x.type === t)!.value;
    await admin()
      .from("medication_schedules")
      .insert({
        user_id: user.id,
        medication_name: "Medication A",
        interval_days: 1,
        time_of_day: `${get("hour")}:${get("minute")}`,
        start_date: `${get("year")}-${get("month")}-${get("day")}`,
        reminder_enabled: true,
        reminder_minutes_before: 0,
      });

    await page.goto("/settings");
    const section = page.getByTestId("notifications-section");
    await expect(section).toContainText("Reminders");
    await section.getByLabel("Diary reminders").click();
    await expect(section.getByLabel("Diary reminders")).toBeChecked();
    await section.getByLabel("Reminder wording").fill("Check in");
    await section.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Wording saved.")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Opening the app shows the reminder once, with the user's wording and no medication name.
    await page.goto("/dashboard");
    const toastEl = page.locator("[data-sonner-toast]").filter({ hasText: "Check in" });
    await expect(toastEl).toBeVisible();
    await expect(toastEl).not.toContainText("Medication");
    await toastEl.getByRole("button", { name: "Open" }).click();
    await expect(page).toHaveURL(/\/diary$/);
    await page.reload();
    await expect(page.getByTestId("diary-note")).toBeVisible();
    await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Check in" })).toHaveCount(0);

    // The schedule shows its reminder; editing changes it; the calendar file uses the wording.
    await page.getByRole("tab", { name: "Schedules" }).click();
    await expect(page.getByTestId("schedule-reminder")).toHaveText("Reminder at the time");
    await page.getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("When to remind").selectOption("60");
    await dialog.getByRole("button", { name: "Save schedule" }).click();
    await expect(page.getByTestId("schedule-reminder")).toHaveText("Reminder 1 hour before");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Add Medication A to your calendar" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("reminder.ics");
    const ics = await (await download.createReadStream()).toArray();
    const text = Buffer.concat(ics).toString("utf8");
    expect(text).toContain("SUMMARY:Check in");
    expect(text).toContain("RRULE:FREQ=DAILY;INTERVAL=1");
    expect(text).toContain("TRIGGER:-PT60M");
    expect(text).not.toContain("Medication");
  });
});
