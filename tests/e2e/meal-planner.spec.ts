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

  test("plans a day to the targets, with settings, locks, swaps and saving", async ({ page }) => {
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

    // Generate
    await page.getByRole("tab", { name: "Day plan" }).click();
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

    // Save, then reload to see the saved plan
    await page.getByRole("button", { name: "Save plan" }).click();
    await expect(page.getByText("Plan saved.")).toBeVisible();
    const { data: entries } = await admin().from("meal_plan_entries").select("slot, is_locked").eq("user_id", user.id);
    expect(entries).toHaveLength(4);
    expect(entries!.find((e) => e.slot === 1)!.is_locked).toBe(true);
    await page.reload();
    await expect(page.getByText(/Your saved plan for/)).toBeVisible();
    await expect(page.getByTestId("planned-meal")).toHaveCount(4);

    // Never suggest a recipe again
    const fourth = page.getByTestId("planned-meal").nth(3);
    const banned = (await fourth.getByRole("heading").textContent())!;
    await fourth.getByRole("button", { name: `Never suggest ${banned}` }).click();
    await expect(page.getByText(`${banned} won't be suggested again.`, { exact: false })).toBeVisible();
    await expect(page.getByTestId("planned-meal").nth(3).getByRole("heading")).not.toHaveText(banned);
    await page.getByRole("tab", { name: "Settings" }).click();
    await expect(page.getByTestId("excluded-recipes")).toContainText(banned);
  });
});
