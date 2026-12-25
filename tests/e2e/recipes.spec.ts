import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("recipes", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("recipes");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("browses, scales and logs a starter recipe, then copies and edits it", async ({ page }) => {
    await page.goto("/recipes");
    await expect(page.getByTestId("recipe-count")).toHaveText(/^\d{2,} recipes$/);
    const total = Number((await page.getByTestId("recipe-count").textContent())!.split(" ")[0]);
    expect(total).toBeGreaterThanOrEqual(50);
    await expect(page.getByTestId("afcd-credit")).toContainText("Food Standards Australia New Zealand");

    // Filters
    await page.getByRole("button", { name: /Filters/ }).click();
    await page.getByRole("button", { name: "Milk", exact: true }).click();
    await expect(page.getByTestId("recipe-count")).not.toHaveText(`${total} recipes`);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expectNoHorizontalOverflow(page);

    // Open a recipe and scale it
    await page.getByLabel("Search recipes").fill("overnight oats");
    await expect(page.getByTestId("recipe-card")).toHaveCount(1);
    await page.getByTestId("recipe-card").click();
    await expect(page).toHaveURL(/recipe=/);
    await expect(page.getByRole("heading", { name: "Protein overnight oats" })).toBeVisible();
    await expect(page.getByTestId("nutrition-protein")).toHaveText("49 g");
    await expect(page.getByTestId("recipe-ingredients")).toContainText("Rolled oats200 g");
    await page.getByRole("button", { name: "More servings" }).click();
    await expect(page.getByTestId("servings")).toHaveText("5");
    await expect(page.getByTestId("recipe-ingredients")).toContainText("Rolled oats250 g");
    await expect(page.getByTestId("recipe-allergens")).toContainText("Milk");
    await expectNoHorizontalOverflow(page);

    // Log 1.5 servings
    await page.getByRole("button", { name: "Log to diary" }).click();
    await page.getByLabel("Servings eaten").fill("1.5");
    await expect(page.getByTestId("log-preview")).toContainText("73 g protein");
    await page.getByRole("button", { name: "Add to diary" }).click();
    await expect(page.getByText("Added Protein overnight oats to your diary.")).toBeVisible();
    const { data: entries } = await admin()
      .from("food_diary_entries")
      .select("food_name, quantity, unit, protein_g, source, recipe_id")
      .eq("user_id", user.id);
    expect(entries).toHaveLength(1);
    expect(entries![0]).toMatchObject({ food_name: "Protein overnight oats", unit: "serving", source: "recipe" });
    expect(Number(entries![0].protein_g)).toBeCloseTo(73.2, 0);

    // Favourite
    await page.getByRole("button", { name: "Add to favourites" }).click();
    await expect(page.getByRole("button", { name: "Favourite" })).toHaveAttribute("aria-pressed", "true");

    // Copy and edit
    await page.getByRole("button", { name: "Copy and edit" }).click();
    await expect(page.getByRole("heading", { name: "Edit recipe" })).toBeVisible();
    await expect(page.getByLabel("Name")).toHaveValue("Protein overnight oats (my version)");
    const before = await page.getByTestId("form-nutrition").textContent();
    await page.getByLabel("Amount").first().fill("300");
    await expect(page.getByTestId("form-nutrition")).not.toHaveText(before!);
    await page.getByRole("button", { name: "Save recipe" }).click();
    await expect(page.getByText("Recipe saved.")).toBeVisible();
    await expect(page.getByText("Your recipe", { exact: true })).toBeVisible();
    await expect(page.getByTestId("recipe-ingredients")).toContainText("Rolled oats300 g");
  });

  test("creates and deletes a recipe of your own", async ({ page }) => {
    await page.goto("/recipes");
    await page.getByRole("button", { name: "New recipe" }).click();
    await page.getByLabel("Name").fill("Simple chicken");
    await page.getByLabel("Servings").fill("2");
    await page.getByLabel("Add an ingredient").fill("chicken breast");
    await page.getByRole("button", { name: /^Chicken breast, skinless/ }).click();
    await expect(page.getByTestId("ingredient-line")).toHaveCount(1);
    await page.getByLabel("Amount").fill("400");
    await expect(page.getByTestId("form-nutrition")).toContainText("45 g protein");
    await page.getByLabel("Method, one step per line").fill("Grill the chicken.\nSlice and serve.");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Save recipe" }).click();
    await expect(page.getByText("Recipe created.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Simple chicken" })).toBeVisible();
    await expect(page.getByTestId("nutrition-protein")).toHaveText("45 g");

    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete recipe" }).click();
    await expect(page.getByText("Recipe deleted.")).toBeVisible();
    await page.getByLabel("Search recipes").fill("Simple chicken");
    await expect(page.getByTestId("recipe-card")).toHaveCount(0);
  });
});
