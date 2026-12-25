import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

test.describe("shopping lists", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("shopping");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("makes a list from a meal plan, then ticks, edits, adds, exports and saves it", async ({ page }) => {
    await admin().from("nutrition_targets").insert({
      user_id: user.id,
      effective_from: "2020-01-01",
      calories_kcal: 2500,
      protein_g: 190,
      carbs_g: 270,
      fat_g: 72,
    });

    // A 3-day meal prep plan repeats every meal, so ingredients must be combined
    await page.goto("/meal-planner");
    await page.getByLabel("Length").selectOption("3");
    await page.getByRole("button", { name: "Meal prep" }).click();
    await page.getByTestId("generate").click();
    await expect(page.getByTestId("plan-day")).toHaveCount(3);
    await page.getByRole("button", { name: "Save plan" }).click();
    await expect(page.getByText("Plan saved.")).toBeVisible();
    await page.getByRole("link", { name: "Make shopping list" }).click();
    await expect(page).toHaveURL(/\/shopping-list\?plan=/);

    await expect(page.getByLabel("Meal plan")).toHaveValue(/.+/);
    await page.getByLabel("Supermarket").selectOption({ label: "Coles" });
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Make list" }).click();
    await expect(page.getByText(/^List made with \d+ items from 12 planned meals\./)).toBeVisible();

    const list = page.getByTestId("shopping-list");
    const items = list.getByTestId("list-item");
    await expect(items.first()).toBeVisible();
    await expect(page.getByTestId("list-totals")).toContainText(/Estimated cost: \$\d+\.\d\d for whole packs/);
    await expect(page.getByTestId("list-totals")).toContainText("not live supermarket prices");
    await expectNoHorizontalOverflow(page);

    // Combined: each food appears once per unit, in the spec's category order
    const { data: lists } = await admin()
      .from("shopping_lists")
      .select("id, supermarket_id, shopping_list_items(food_id, unit, category, quantity)")
      .eq("user_id", user.id);
    expect(lists).toHaveLength(1);
    const rows = lists![0].shopping_list_items as { food_id: string; unit: string; category: string }[];
    expect(new Set(rows.map((r) => `${r.food_id}:${r.unit}`)).size).toBe(rows.length);
    const order = ["Meat and poultry", "Seafood", "Dairy", "Fruit and vegetables", "Grains and carbohydrates"];
    const headings = await list.getByTestId("list-category").locator("h3").allTextContents();
    const known = headings.filter((h) => order.includes(h));
    expect(known).toEqual([...known].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    await expect(items.first().getByRole("link", { name: /^Search Coles for / })).toHaveAttribute(
      "href",
      /^https:\/\/www\.coles\.com\.au\//,
    );

    // Tick off the first item
    const firstName = (await items.first().locator("p").first().textContent())!.split(" · ")[0];
    await page.getByRole("checkbox", { name: `Bought ${firstName}` }).click();
    await expect(page.getByRole("checkbox", { name: `Bought ${firstName}` })).toHaveAttribute("aria-checked", "true");

    // Already have the second
    const secondName = (await items.nth(1).locator("p").first().textContent())!.split(" · ")[0];
    await page.getByRole("button", { name: `Already have ${secondName}` }).click();
    await expect(page.getByTestId("owned-items")).toContainText(secondName);

    // Change a quantity
    const qty = page.getByLabel(`Quantity of ${firstName}`);
    await qty.fill("1234");
    await qty.press("Enter");
    await expect(items.first()).toContainText("1.23 kg");

    // Add and remove a custom item
    await page.getByLabel("Item", { exact: true }).fill("Paper towel");
    await page.getByLabel("Quantity", { exact: true }).fill("2");
    await page.getByLabel("Unit", { exact: true }).fill("rolls");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Added Paper towel.")).toBeVisible();
    await expect(list.getByTestId("list-category").last()).toContainText("Paper towel · 2 rolls");

    // Export
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download CSV" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
    const csv = readFileSync((await download.path())!, "utf8");
    expect(csv).toContain("Category,Item,Quantity,Packs,Estimated cost (AUD),Status");
    expect(csv).toContain("Other,Paper towel,2 rolls,,,To buy");
    expect(csv).toContain(`${secondName.includes(",") ? `"${secondName}` : secondName}`);

    // Saved: reopen after a reload
    await page.reload();
    const saved = page.getByTestId("saved-lists");
    await expect(saved).toContainText(/1 of \d+ bought/);
    await saved.getByRole("button", { name: /^Shopping for / }).click();
    await expect(page.getByRole("checkbox", { name: `Bought ${firstName}` })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("owned-items")).toContainText(secondName);
    await page.getByRole("button", { name: "Remove Paper towel" }).click();
    await expect(page.getByText("Removed Paper towel.")).toBeVisible();
    await expect(list).not.toContainText("Paper towel ·");

    const { data: after } = await admin()
      .from("shopping_list_items")
      .select("name, quantity, is_purchased, already_owned, deleted_at")
      .eq("user_id", user.id);
    expect(after!.find((r) => r.name === firstName)).toMatchObject({ is_purchased: true, quantity: 1234 });
    expect(after!.find((r) => r.name === secondName)!.already_owned).toBe(true);
    expect(after!.find((r) => r.name === "Paper towel")!.deleted_at).not.toBeNull();

    // Switch supermarket, then mark done
    await page.getByLabel("Supermarket").selectOption({ label: "Woolworths" });
    await expect(items.first().getByRole("link", { name: /^Search Woolworths for / })).toBeVisible();
    await page.getByRole("button", { name: "Mark as done" }).click();
    await expect(page.getByText("List marked as done.")).toBeVisible();
    await page.getByRole("button", { name: "All lists" }).click();
    await expect(page.getByTestId("saved-lists")).toContainText("Done");

    // Deleting takes a second tap
    await page.getByRole("button", { name: /^Delete Shopping for / }).click();
    await expect(page.getByTestId("saved-lists")).toBeVisible();
    await page.getByRole("button", { name: /^Tap again to delete Shopping for / }).click();
    await expect(page.getByText("List deleted.")).toBeVisible();
    await expect(page.getByText("No shopping lists yet.")).toBeVisible();

    // Grocery prices still live on this page
    await page.getByRole("tab", { name: "Grocery prices" }).click();
    await expect(page.getByTestId("estimate-note")).toBeVisible();
  });
});
