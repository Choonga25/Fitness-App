import { expect, test } from "@playwright/test";
import { createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

const pages = [
  ["/dashboard", null],
  ["/calendar", "Calendar"],
  ["/nutrition", "Nutrition"],
  ["/meal-planner", "Meal Planner"],
  ["/recipes", "Recipe Library"],
  ["/shopping-list", "Shopping List"],
  ["/training", "Training"],
  ["/exercises", "Exercise Library"],
  ["/cardio", "Cardio"],
  ["/steps", "Steps"],
  ["/body", "Body Progress"],
  ["/photos", "Progress Photos"],
  ["/diary", "Injection Diary"],
  ["/analytics", "Analytics"],
  ["/goals", "Goals & Calculators"],
  ["/reports", "Coach Reports"],
  ["/settings", "Settings"],
] as const;

test.describe("app shell", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeAll(async () => {
    user = await createUser("shell");
  });
  test.afterAll(async () => {
    await deleteUser(user.id);
  });

  test.beforeEach(async ({ page }) => {
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("opens all 17 pages without layout overflow", async ({ page }) => {
    for (const [href, title] of pages) {
      await page.goto(href);
      const h1 = page.getByRole("heading", { level: 1 });
      if (title) await expect(h1).toHaveText(title);
      else await expect(h1).toHaveText(/Good (morning|afternoon|evening)/);
      await expectNoHorizontalOverflow(page);
    }
  });

  test("shows today's date in Sydney time on the dashboard", async ({ page }) => {
    const today = new Intl.DateTimeFormat("en-AU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Australia/Sydney",
    })
      .format(new Date())
      .replace(",", "");
    await expect(page.locator("main time")).toHaveText(today);
  });

  test("uses bottom navigation on phones and a sidebar on larger screens", async ({ page, isMobile }) => {
    const sidebar = page.getByRole("complementary", { name: "Main navigation" });
    const bottom = page.locator("nav[aria-label='Main navigation']").last();
    if (isMobile) {
      await expect(sidebar).toBeHidden();
      await expect(bottom).toBeVisible();
      await bottom.getByRole("link", { name: "Nutrition" }).click();
      await expect(page).toHaveURL(/\/nutrition$/);
      await bottom.getByRole("button", { name: "More" }).click();
      const sheet = page.getByRole("dialog", { name: "All pages" });
      await expect(sheet.getByRole("link")).toHaveCount(17);
      await sheet.getByRole("link", { name: "Coach Reports" }).click();
      await expect(page).toHaveURL(/\/reports$/);
    } else {
      await expect(sidebar).toBeVisible();
      await expect(sidebar.locator("nav").getByRole("link")).toHaveCount(17);
      await sidebar.getByRole("link", { name: "Cardio" }).click();
      await expect(page).toHaveURL(/\/cardio$/);
      await expect(sidebar.getByRole("link", { name: "Cardio" })).toHaveAttribute("aria-current", "page");
      await sidebar.getByRole("button", { name: "Collapse sidebar" }).click();
      await expect(sidebar).toHaveAttribute("data-collapsed", "true");
      await page.reload();
      await expect(sidebar).toHaveAttribute("data-collapsed", "true");
      await sidebar.getByRole("button", { name: "Expand sidebar" }).click();
    }
  });

  test("saves dark mode to the account", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("radio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.waitForTimeout(500);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("radio", { name: "Automatic" }).click();
    await expect(page.getByRole("radio", { name: "Automatic" })).toHaveAttribute("aria-checked", "true");
  });

  test("can hide the injection diary from navigation", async ({ page, isMobile }) => {
    await page.goto("/settings");
    const toggle = page.getByRole("switch", { name: "Hide the injection diary" });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    if (isMobile) {
      await page.getByRole("button", { name: "More" }).click();
      await expect(page.getByRole("dialog").getByRole("link", { name: "Injection Diary" })).toHaveCount(0);
      await page.keyboard.press("Escape");
    } else {
      await expect(page.getByRole("complementary").getByRole("link", { name: "Injection Diary" })).toHaveCount(0);
    }
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
  });
});

test("sends security headers", async ({ request }) => {
  const res = await request.get("/login");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("serves an installable web app manifest", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  const manifest = await res.json();
  expect(manifest).toMatchObject({ name: "GetJacked", display: "standalone", start_url: "/dashboard" });
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
});
