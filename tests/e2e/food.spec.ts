import { expect, test } from "@playwright/test";
import offSearch from "../fixtures/food/off-search.json";
import { parseOffProduct, type OffProduct } from "@/lib/integrations/openfoodfacts";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

// Made-up fixture products in Open Food Facts' shape (tests/fixtures/food/README.md),
// placed in the search cache so the test never calls the real APIs.
const query = `e2e yoghurt ${Date.now()}`;

test.describe("food database", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeAll(async () => {
    const db = admin();
    const products = (offSearch.products as OffProduct[]).map(parseOffProduct).filter(Boolean);
    await db.from("food_search_cache").upsert(
      [
        { source: "open_food_facts", query_key: query, response: products, fetched_at: new Date().toISOString() },
        { source: "usda", query_key: query, response: [], fetched_at: new Date().toISOString() },
      ],
      { onConflict: "source,query_key" },
    );
  });
  test.afterAll(async () => {
    await admin().from("food_search_cache").delete().eq("query_key", query);
  });

  test.beforeEach(async ({ page }) => {
    user = await createUser("food");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/nutrition");
    await page.getByRole("tab", { name: "Foods" }).click();
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("searches the databases with Australian products first and shows sources honestly", async ({ page }) => {
    await page.getByLabel("Food name or brand").fill(query);
    await page.getByRole("button", { name: "Search" }).click();

    const results = page.getByRole("list", { name: "Food databases" }).getByTestId("food-result");
    await expect(results).toHaveCount(3);
    await expect(results.nth(0)).toContainText("Test Greek Yoghurt");
    await expect(results.nth(0)).toContainText("Sold in Australia");
    await expect(results.nth(0)).toContainText("Community entered");
    await expect(results.nth(2)).toContainText("Test Imported Crackers");

    await results.nth(0).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Test Greek Yoghurt" })).toBeVisible();
    const fibre = dialog.getByRole("row", { name: /Fibre/ });
    await expect(fibre).toContainText("Not listed");
    await expect(dialog.getByRole("row", { name: /Energy/ })).toContainText("97 kcal");
    await expect(dialog.getByRole("row", { name: /Energy/ })).toContainText("165 kcal"); // 170 g serving
    await expect(dialog.getByRole("link", { name: "View source" })).toHaveAttribute(
      "href",
      "https://world.openfoodfacts.org/product/9300000000017",
    );

    await dialog.getByRole("button", { name: "Add to favourites" }).click();
    await expect(page.getByText("Added to favourites.")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Favourites" }).click();
    await expect(page.getByTestId("food-result")).toContainText("Test Greek Yoghurt");
    await expectNoHorizontalOverflow(page);
  });

  test("creates foods from a label and by hand, finds and edits them", async ({ page }) => {
    await page.getByRole("button", { name: "Enter a nutrition label" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: true }).fill("E2E Protein Bar");
    await dialog.getByLabel("Serving size (optional)").fill("60");
    await dialog.getByLabel("Serving name (optional)").fill("1 bar");
    await dialog.getByLabel("Energy", { exact: true }).fill("1590");
    await dialog.getByLabel("Protein").fill("33.3");
    await dialog.getByLabel("Carbohydrates").fill("35");
    await dialog.getByLabel("Fat", { exact: true }).fill("15");
    await dialog.getByRole("button", { name: "Save food" }).click();
    await expect(page.getByText("Food saved to your foods.")).toBeVisible();

    // A per-serving food with an impossible value is refused with a clear reason.
    await page.getByRole("button", { name: "Create a food" }).first().click();
    await dialog.getByLabel("Name", { exact: true }).fill("E2E Oats");
    await dialog.getByLabel("Serving size", { exact: true }).fill("10");
    await dialog.getByLabel("Energy", { exact: true }).fill("150");
    await dialog.getByLabel("Protein").fill("20");
    await dialog.getByRole("button", { name: "Save food" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Check the serving size");
    await dialog.getByLabel("Serving size", { exact: true }).fill("40");
    await dialog.getByRole("button", { name: "Save food" }).click();
    await expect(page.getByText("Food saved to your foods.")).toBeVisible();

    await page.getByLabel("Food name or brand").fill("e2e protein");
    await page.getByRole("button", { name: "Search" }).click();
    const yours = page.getByRole("list", { name: "Your foods" }).getByTestId("food-result");
    await expect(yours).toHaveCount(1);
    await expect(yours).toContainText("Entered by you");
    await yours.click();
    const detail = page.getByRole("dialog");
    await expect(detail.getByRole("row", { name: /Energy/ })).toContainText("380 kcal");
    await expect(detail.getByRole("row", { name: /Energy/ })).toContainText("228 kcal"); // per 60 g bar
    await expect(detail.getByRole("row", { name: /Sodium/ })).toContainText("Not listed");

    await detail.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("E2E Protein Bar Choc");
    await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Food updated.")).toBeVisible();

    await page.getByRole("tab", { name: "Your foods" }).click();
    const list = page.getByTestId("food-result");
    await expect(list).toHaveCount(2);
    await expect(list.nth(0)).toContainText("E2E Oats");
    await expect(list.nth(1)).toContainText("E2E Protein Bar Choc");
    await expectNoHorizontalOverflow(page);
  });
});
