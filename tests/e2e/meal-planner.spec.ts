import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("meal planner", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("planner");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("plans a day with settings, locks, swaps, ingredients, saving and diary logging", async ({ page }) => {
    await page.goto("/meal-planner");
    await expect(page.getByRole("link", { name: "Set targets on the Goals page" })).toBeVisible();

    await admin().from("nutrition_targets").insert({
      user_id: user.id,
      effective_from: "2020-01-01",
      calories_kcal: 2600,
      protein_g: 200,
      carbs_g: 280,
      fat_g: 75,
    });

    // Settings: no fish, protein first
    await page.reload();
    await page.getByRole("tab", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Fish", exact: true }).click();
    await page.getByRole("button", { name: "Protein first" }).click();
    await expect(page.getByLabel("Calories ±%")).toHaveValue("5");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Planner settings saved.")).toBeVisible();
    const { data: prefs } = await admin()
      .from("meal_plan_preferences")
      .select("allergens, accuracy_priority")
      .eq("user_id", user.id)
      .single();
    expect(prefs).toEqual({ allergens: ["fish"], accuracy_priority: "protein" });

    // A one-day plan
    await page.getByRole("tab", { name: "Plan", exact: true }).click();
    await page.getByLabel("Length").selectOption("1");
    await page.getByTestId("generate").click();
    await expect(page.getByTestId("planned-meal")).toHaveCount(4);
    const totals = page.getByTestId("plan-totals");
    await expect(totals).toContainText("Every target is within your tolerance.");
    await expect(page.getByTestId("total-protein")).toContainText("In range");
    await expectNoHorizontalOverflow(page);

    const titles = await page.getByTestId("planned-meal").getByRole("heading").allTextContents();
    const { data: chosen } = await admin().from("recipes").select("title, allergens").in("title", titles);
    expect(chosen!.some((r) => (r.allergens as string[]).includes("fish"))).toBe(false);

    // Lock the first meal and regenerate: it stays
    const first = page.getByTestId("planned-meal").nth(0);
    await first.getByRole("button", { name: "Lock" }).click();
    await expect(first).toContainText("Locked");
    await page.getByTestId("generate").click();
    await expect(page.getByTestId("planned-meal").nth(0).getByRole("heading")).toHaveText(titles[0]);

    // Swap the second meal
    const second = page.getByTestId("planned-meal").nth(1);
    const before = await second.getByRole("heading").textContent();
    await second.getByRole("button", { name: "Swap" }).click();
    await expect(page.getByTestId("planned-meal").nth(1).getByRole("heading")).not.toHaveText(before!);
    await expect(page.getByRole("button", { name: "Locked" })).toHaveCount(1);

    // Change a serving size: totals follow
    const kcalBefore = await page.getByTestId("total-kcal").textContent();
    const third = page.getByTestId("planned-meal").nth(2);
    const servingsBefore = await third.getByTestId("meal-servings").textContent();
    await third.getByRole("button", { name: "More servings" }).click();
    await expect(third.getByTestId("meal-servings")).not.toHaveText(servingsBefore!);
    await expect(page.getByTestId("total-kcal")).not.toHaveText(kcalBefore!);

    // Meal time and an ingredient swap
    const thirdTitle = (await third.getByRole("heading").textContent())!;
    await third.getByLabel(`Time for ${thirdTitle}`).fill("12:30");
    await third.getByRole("button", { name: `Replace ingredients in ${thirdTitle}` }).click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("button", { name: /^Replace / })
      .first()
      .click();
    await dialog.getByLabel("Replace with").fill("chicken breast");
    await dialog.getByRole("button", { name: /^Chicken breast, skinless/ }).click();
    await expect(dialog).toContainText("(replaced)");
    await dialog.getByRole("button", { name: "Apply" }).click();
    await expect(third.getByTestId("meal-overrides")).toContainText("Chicken breast");

    // Save, then reload: the plan covering today opens again
    await page.getByRole("button", { name: "Save plan" }).click();
    await expect(page.getByText("Plan saved.")).toBeVisible();
    const { data: entries } = await admin()
      .from("meal_plan_entries")
      .select("slot, is_locked, scheduled_time, ingredient_overrides")
      .eq("user_id", user.id);
    expect(entries).toHaveLength(4);
    expect(entries!.find((e) => e.slot === 1)!.is_locked).toBe(true);
    expect(entries!.find((e) => e.slot === 3)!.scheduled_time).toMatch(/^12:30/);
    expect(entries!.find((e) => e.slot === 3)!.ingredient_overrides).toHaveLength(1);
    await page.reload();
    await expect(page.getByRole("heading", { name: /^Plan for / })).toBeVisible();
    await expect(page.getByTestId("planned-meal")).toHaveCount(4);
    await expect(page.getByTestId("meal-overrides")).toContainText("Chicken breast");

    // Log the first meal to the diary
    const firstTitle = titles[0];
    await page.getByRole("button", { name: `Log ${firstTitle}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Add to diary" }).click();
    await expect(page.getByText(`Logged ${firstTitle} to your diary.`)).toBeVisible();
    await expect(page.getByTestId("planned-meal").nth(0)).toContainText("Logged");
    const { data: diary } = await admin()
      .from("food_diary_entries")
      .select("food_name, meal_plan_entry_id")
      .eq("user_id", user.id);
    expect(diary).toHaveLength(1);
    expect(diary![0].food_name).toBe(firstTitle);
    expect(diary![0].meal_plan_entry_id).not.toBeNull();

    // Never suggest a recipe again
    const fourth = page.getByTestId("planned-meal").nth(3);
    const banned = (await fourth.getByRole("heading").textContent())!;
    await fourth.getByRole("button", { name: `Never suggest ${banned}` }).click();
    await expect(page.getByText(`${banned} won't be suggested again.`, { exact: false })).toBeVisible();
    await expect(page.getByTestId("planned-meal").nth(3).getByRole("heading")).not.toHaveText(banned);
    await page.getByRole("tab", { name: "Settings" }).click();
    await expect(page.getByTestId("excluded-recipes")).toContainText(banned);
  });

  test("plans a mixed week quickly, then saves, favourites, copies and deletes it", async ({ page }) => {
    await admin().from("nutrition_targets").insert({
      user_id: user.id,
      effective_from: "2020-01-01",
      calories_kcal: 2400,
      protein_g: 180,
      carbs_g: 260,
      fat_g: 70,
    });
    await page.goto("/meal-planner");
    await page.getByRole("button", { name: "Mixed" }).click();
    await expect(page.getByRole("button", { name: /^Meal 1/ })).toHaveAttribute("aria-pressed", "true");

    const started = Date.now();
    await page.getByTestId("generate").click();
    await expect(page.getByTestId("plan-day")).toHaveCount(7, { timeout: 20000 });
    const seconds = (Date.now() - started) / 1000;
    console.log(`7-day plan took ${seconds.toFixed(1)} s`);
    expect(seconds).toBeLessThan(10);
    await expect(page.getByTestId("plan-summary")).toContainText("of 7 days have every target in range");
    await expectNoHorizontalOverflow(page);

    // Meals 1 and 2 repeat every day; the rest vary
    const days = page.getByTestId("plan-day");
    const slotTitles = async (n: number) =>
      Promise.all(
        Array.from({ length: 7 }, (_, d) =>
          days.nth(d).getByTestId("planned-meal").nth(n).getByRole("heading").textContent(),
        ),
      );
    expect(new Set(await slotTitles(0)).size).toBe(1);
    expect(new Set(await slotTitles(1)).size).toBe(1);
    expect(new Set(await slotTitles(3)).size).toBeGreaterThan(1);
    await expect(days.nth(0).getByTestId("planned-meal").nth(0)).toContainText("Repeats daily");

    await page.getByRole("button", { name: "Save plan" }).click();
    await expect(page.getByText("Plan saved.")).toBeVisible();
    await page.getByRole("button", { name: "Favourite" }).click();
    await expect(page.getByRole("button", { name: "Favourite" })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("tab", { name: "Saved plans" }).click();
    const saved = page.getByTestId("saved-plans");
    await expect(saved.getByRole("listitem")).toHaveCount(1);
    await expect(saved).toContainText("Mixed");
    await page.getByRole("button", { name: "Favourites only" }).click();
    await expect(saved.getByRole("listitem")).toHaveCount(1);
    await page.getByRole("button", { name: "Favourites only" }).click();

    await saved.getByRole("button", { name: /^Copy / }).click();
    await expect(page.getByText(/^Copied to start/)).toBeVisible();
    await expect(saved.getByRole("listitem")).toHaveCount(2);
    const { data: plans } = await admin()
      .from("meal_plans")
      .select("id, duplicated_from_id, meal_plan_entries(id)")
      .eq("user_id", user.id)
      .is("deleted_at", null);
    expect(plans).toHaveLength(2);
    const copy = plans!.find((x) => x.duplicated_from_id)!;
    expect(copy.meal_plan_entries).toHaveLength(28);

    await saved.getByRole("button", { name: /^Delete .*\(copy\)$/ }).click();
    await expect(page.getByText("Plan deleted.", { exact: false })).toBeVisible();
    await expect(saved.getByRole("listitem")).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
  });
});
