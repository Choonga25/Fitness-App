import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("grocery prices", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("prices");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("records prices, compares supermarkets and costs a recipe", async ({ page }) => {
    // Recipe cost starts from starter estimates
    await page.goto("/recipes");
    await page.getByLabel("Search recipes").fill("Chicken and rice bowls");
    await page.getByTestId("recipe-card").first().click();
    const cost = page.getByTestId("recipe-cost");
    await expect(cost.getByTestId("cost-per-serving")).toHaveText(/^\$\d+\.\d\d$/);
    await expect(cost.getByTestId("cost-starter")).toContainText("starter estimates");
    const before = await cost.getByTestId("cost-per-serving").textContent();
    await expectNoHorizontalOverflow(page);

    await page.goto("/shopping-list?tab=prices");
    await expect(page.getByTestId("estimate-note")).toContainText("never shows live prices");
    await expect(page.getByTestId("price-count")).toHaveText(/^1\d\d ingredients$/);

    // Preferred supermarkets, in order
    await page.getByRole("button", { name: "Aldi" }).click();
    await expect(page.getByText("Supermarkets saved.")).toBeVisible();
    await page.getByRole("button", { name: "Coles" }).click();
    await expect(page.getByRole("button", { name: "2. Coles" })).toHaveAttribute("aria-pressed", "true");

    // Record a Coles price from a receipt
    await page.getByLabel("Search prices").fill("chicken breast");
    await expect(page.getByTestId("price-row")).toHaveCount(1);
    await expect(page.getByTestId("price-row")).toContainText("Starter estimate, not checked");
    await page.getByTestId("price-row").click();
    await page.getByLabel("Supermarket").selectOption({ label: "Coles" });
    await page.getByLabel("Pack size").fill("1000");
    await page.getByLabel("Price ($)").fill("20");
    await expect(page.getByTestId("unit-preview")).toHaveText("$20.00 per kg");
    await page.getByRole("button", { name: "Save price" }).click();
    await expect(page.getByText("Price saved.")).toBeVisible();
    await expect(page.getByTestId("price-row")).toContainText("Coles · Receipt");
    await expect(page.getByTestId("price-row")).toContainText("$20.00");

    // A cheaper Aldi price: Aldi is first choice, and the stores can be compared
    await page.getByTestId("price-row").click();
    await page.getByLabel("Supermarket").selectOption({ label: "Aldi" });
    await page.getByLabel("Price ($)").fill("18");
    await page.getByLabel("Where it came from").selectOption("Shelf label");
    await page.getByRole("button", { name: "Save price" }).click();
    await expect(page.getByText("Price saved.")).toBeVisible();
    await expect(page.getByTestId("price-row")).toContainText("Aldi · Shelf label");
    await expect(page.getByTestId("price-row")).toContainText("Cheapest: Aldi (2 stores)");
    await page.getByTestId("price-row").click();
    await expect(page.getByTestId("compare")).toContainText("Aldi");
    await expect(page.getByTestId("price-history").locator("li")).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press("Escape");

    const { data: rows } = await admin()
      .from("grocery_prices")
      .select("price_aud, is_estimate, source")
      .eq("user_id", user.id);
    expect(rows).toHaveLength(2);
    expect(rows!.find((r) => r.source === "Receipt")!.is_estimate).toBe(false);

    // The recipe now costs more, using your Aldi price
    await page.goto("/recipes");
    await page.getByLabel("Search recipes").fill("Chicken and rice bowls");
    await page.getByTestId("recipe-card").first().click();
    await expect(cost.getByTestId("cost-per-serving")).not.toHaveText(before!);
    await cost.getByText("Cost per ingredient").click();
    await expect(cost.getByTestId("cost-lines")).toContainText("(Aldi)");
  });
});
