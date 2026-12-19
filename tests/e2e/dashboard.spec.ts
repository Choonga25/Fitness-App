import { expect, test, type Page } from "@playwright/test";
import { todayIn, addDays } from "@/lib/domain/dates";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

const card = (page: Page, title: string) => page.getByRole("region", { name: title, exact: true });

test.describe("dashboard", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("dash");
    const db = admin();
    const today = todayIn("Australia/Sydney");
    await db.from("nutrition_targets").insert({
      user_id: user.id,
      effective_from: "2020-01-01",
      calories_kcal: 2000,
      protein_g: 150,
      carbs_g: 200,
      fat_g: 60,
    });
    const { data: breakfast } = await db
      .from("meal_categories")
      .select("id")
      .eq("user_id", user.id)
      .eq("name", "Breakfast")
      .single();
    await db.from("food_diary_entries").insert({
      user_id: user.id,
      entry_date: today,
      meal_category_id: breakfast!.id,
      quantity: 100,
      unit: "g",
      food_name: "E2E Porridge",
      data_quality: "user_entered",
      source: "custom",
      energy_kcal: 500,
      protein_g: 20,
      carbs_g: 80,
      fat_g: 10,
    });
    await db.from("goals").insert({
      user_id: user.id,
      goal_type: "fitness_goal",
      fitness_goal: "fat_loss",
      title: "Fat loss",
      start_date: addDays(today, -30),
    });
    for (const [daysAgo, value] of [
      [10, 90],
      [8, 89],
      [3, 88],
      [0, 87],
    ] as const) {
      await db.from("body_measurements").insert({
        user_id: user.id,
        measured_on: addDays(today, -daysAgo),
        measurement_type: "body_weight",
        value,
        unit: "kg",
      });
    }
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("shows today's nutrition, goal, weight and quick actions", async ({ page }) => {
    const nutrition = card(page, "Calories and macros");
    await expect(nutrition.getByTestId("remaining")).toContainText("1,500 kcal left");
    await expect(nutrition).toContainText("20 / 150 g");
    await expect(card(page, "Current goal").getByTestId("current-fitness-goal")).toContainText("Fat loss");

    const weight = card(page, "Body weight").getByTestId("weight-summary");
    await expect(weight).toContainText("87 kg");
    await expect(weight).toContainText("87.5 kg"); // 7-day average of 88 and 87
    await expect(weight).toContainText("−2 kg"); // against 89.5 the week before

    await expect(card(page, "Steps and cardio").getByTestId("steps-summary")).toHaveText("No steps recorded today.");
    const actions = card(page, "Quick actions");
    await expect(actions.getByRole("link", { name: /Log food/ })).toHaveAttribute("href", "/nutrition");
    await expect(actions.getByRole("link")).toHaveCount(7);
    await expectNoHorizontalOverflow(page);
  });

  test("privacy mode hides body weight until tapped", async ({ page }) => {
    await page.getByRole("button", { name: /Privacy mode off/ }).click();
    await expect(page.getByRole("button", { name: /Privacy mode on/ })).toHaveAttribute("aria-pressed", "true");
    const weight = card(page, "Body weight");
    await expect(weight.getByText("87 kg")).toHaveCount(0);
    await weight.getByRole("button", { name: "Body weight hidden by privacy mode. Show" }).click();
    await expect(weight.getByText("87 kg")).toBeVisible();

    // It stays on after a reload, because it's saved to settings.
    await page.reload();
    await expect(card(page, "Body weight").getByTestId("sensitive-hidden")).toBeVisible();
  });

  test("cards can be moved, hidden and shown again, and the layout is saved", async ({ page }) => {
    await page.getByRole("button", { name: "Edit dashboard" }).click();
    await page.getByRole("button", { name: "Move Current goal up" }).click();
    await expect(page.getByRole("region").nth(1)).toHaveAccessibleName("Current goal");
    await page.getByRole("button", { name: "Hide Body weight" }).click();
    await expect(card(page, "Body weight")).toHaveCount(0);
    await expect(page.getByTestId("hidden-cards")).toContainText("Body weight");
    await page.getByRole("button", { name: "Done" }).click();

    await page.reload();
    await expect(page.getByRole("region").nth(1)).toHaveAccessibleName("Current goal");
    await expect(card(page, "Body weight")).toHaveCount(0);

    await page.getByRole("button", { name: "Edit dashboard" }).click();
    await page.getByRole("button", { name: "Show Body weight" }).click();
    await expect(card(page, "Body weight")).toBeVisible();
  });
});
