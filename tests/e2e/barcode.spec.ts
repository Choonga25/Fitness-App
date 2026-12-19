import { expect, test } from "@playwright/test";
import offSearch from "../fixtures/food/off-search.json";
import { parseOffProduct, type OffProduct } from "@/lib/integrations/openfoodfacts";
import { admin, createUser, deleteUser, signIn } from "./support";

// The camera can't run in CI, so these tests type the barcode into the scanner's
// manual entry box. Products are made-up fixtures (tests/fixtures/food/README.md)
// saved straight into the database, so no real API is called.

/** A made-up EAN-13 with a valid check digit, unique to this run. */
function ean13(seed: number): string {
  const body = `29${String(seed).padStart(10, "0").slice(-10)}`;
  const sum = [...body].reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return body + ((10 - (sum % 10)) % 10);
}

const run = Date.now();
const knownCode = ean13(run);
const unknownCode = ean13(run + 1);

test.describe("barcode scanning", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeAll(async () => {
    const db = admin();
    const product = parseOffProduct((offSearch.products as OffProduct[])[0])!;
    const { error } = await db.from("foods").insert({
      ...product,
      name: `E2E Scanned Yoghurt ${run}`,
      barcode: knownCode,
      source_ref: knownCode,
      user_id: null,
      source_fetched_at: new Date().toISOString(),
    });
    if (error) throw error;
    // Open Food Facts already said it doesn't know this one.
    await db.from("food_search_cache").upsert(
      {
        source: "open_food_facts",
        query_key: `barcode:${unknownCode}`,
        response: { notFound: true },
        fetched_at: new Date().toISOString(),
      },
      { onConflict: "source,query_key" },
    );
  });
  test.afterAll(async () => {
    const db = admin();
    await db.from("foods").delete().is("user_id", null).eq("barcode", knownCode);
    await db.from("food_search_cache").delete().eq("query_key", `barcode:${unknownCode}`);
  });

  test.beforeEach(async ({ page }) => {
    user = await createUser("barcode");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/nutrition");
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("finds a known product and an unknown one can be entered from its label", async ({ page }) => {
    await page.getByRole("tab", { name: "Foods" }).click();
    await page.getByRole("button", { name: "Scan a barcode" }).click();
    let scanner = page.getByRole("dialog");
    // A mistyped barcode is caught by its check digit before any lookup.
    await scanner.getByLabel("Barcode number").fill(knownCode.slice(0, 12) + ((Number(knownCode[12]) + 1) % 10));
    await scanner.getByRole("button", { name: "Look up" }).click();
    await expect(scanner.getByRole("alert")).toContainText("isn't a valid barcode");

    await scanner.getByLabel("Barcode number").fill(knownCode);
    await scanner.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: `E2E Scanned Yoghurt ${run}` })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Scan a barcode" }).click();
    scanner = page.getByRole("dialog");
    await scanner.getByLabel("Barcode number").fill(unknownCode);
    await scanner.getByRole("button", { name: "Look up" }).click();
    await expect(scanner.getByTestId("barcode-not-found")).toContainText(unknownCode);
    await scanner.getByRole("button", { name: "Enter the nutrition label" }).click();

    const form = page.getByRole("dialog");
    await expect(form.getByLabel("Barcode (optional)")).toHaveValue(unknownCode);
    await form.getByLabel("Name", { exact: true }).fill("E2E Mystery Muesli");
    await form.getByLabel("Energy", { exact: true }).fill("1600");
    await form.getByLabel("Protein").fill("10");
    await form.getByLabel("Carbohydrates").fill("60");
    await form.getByLabel("Fat", { exact: true }).fill("12");
    await form.getByRole("button", { name: "Save food" }).click();
    await expect(page.getByText("Food saved to your foods.")).toBeVisible();

    // The next scan finds the food just entered.
    await page.getByRole("button", { name: "Scan a barcode" }).click();
    scanner = page.getByRole("dialog");
    await scanner.getByLabel("Barcode number").fill(unknownCode);
    await scanner.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "E2E Mystery Muesli" })).toBeVisible();
  });

  test("logs a scanned product to the diary", async ({ page }) => {
    await page.getByRole("button", { name: "Add food to Breakfast" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Scan a barcode" }).click();
    const scanner = page.getByRole("dialog", { name: /scan/i });
    await scanner.getByLabel("Barcode number").fill(knownCode);
    await scanner.getByRole("button", { name: "Look up" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("log-preview")).toBeVisible();
    await dialog.getByRole("button", { name: "Add to Breakfast" }).click();
    await expect(page.getByTestId("diary-entry").filter({ hasText: `E2E Scanned Yoghurt ${run}` })).toBeVisible();
  });
});
