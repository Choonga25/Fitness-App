import { expect, test } from "@playwright/test";
import { addDays, startOfWeek, todayIn } from "@/lib/domain/dates";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("nutrition history", () => {
  let user: Awaited<ReturnType<typeof createUser>>;
  const today = todayIn("Australia/Sydney");
  const lastWeek = addDays(startOfWeek(today, 1), -7);

  test.beforeEach(async ({ page }) => {
    user = await createUser("history");
    const db = admin();
    await db.from("nutrition_targets").insert({
      user_id: user.id,
      effective_from: "2020-01-01",
      calories_kcal: 2000,
      protein_g: 150,
      carbs_g: 200,
      fat_g: 60,
    });
    const { data: lunch } = await db
      .from("meal_categories")
      .select("id")
      .eq("user_id", user.id)
      .eq("name", "Lunch")
      .single();
    // Last week: Monday 1,800 kcal and Wednesday 2,400 kcal; nothing on the other days.
    for (const [date, kcal, protein] of [
      [lastWeek, 1800, 120],
      [addDays(lastWeek, 2), 2400, 160],
      [today, 900, 50],
    ] as const) {
      await db.from("food_diary_entries").insert({
        user_id: user.id,
        entry_date: date,
        meal_category_id: lunch!.id,
        quantity: 100,
        unit: "g",
        food_name: "E2E Lunch",
        data_quality: "user_entered",
        source: "custom",
        energy_kcal: kcal,
        protein_g: protein,
        carbs_g: 100,
        fat_g: 40,
      });
    }
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/nutrition");
    await page.getByRole("tab", { name: "History" }).click();
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("averages only logged days, week by week and month by month", async ({ page }) => {
    await expect(page.getByTestId("history-period")).toHaveText("This week");
    await expect(page.getByRole("button", { name: "Next week" })).toBeDisabled();

    await page.getByRole("button", { name: "Previous week" }).click();
    const averages = page.getByTestId("history-averages");
    await expect(averages).toContainText("Average of the 2 days with food logged, out of 7");
    await expect(averages).toContainText("2,100 kcal"); // (1,800 + 2,400) / 2
    await expect(averages).toContainText("140 g"); // protein
    await expect(averages).toContainText("Target 2,000 kcal");
    const daily = page.getByTestId("history-daily");
    await expect(daily.getByRole("row")).toHaveCount(8); // header + 7 days
    await expect(daily.getByText("Nothing logged")).toHaveCount(5);
    // The table fits without sideways scrolling, so nothing is cut off on a phone.
    expect(await daily.evaluate((t) => t.scrollWidth <= t.parentElement!.clientWidth)).toBe(true);

    await page.getByRole("button", { name: "Month", exact: true }).click();
    await expect(page.getByTestId("history-weekly")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
