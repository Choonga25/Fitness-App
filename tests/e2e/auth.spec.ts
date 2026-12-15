import { expect, test } from "@playwright/test";
import { createUser, deleteUser, signIn, totp } from "./support";

test.describe("authentication", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeAll(async () => {
    user = await createUser("auth");
  });
  test.afterAll(async () => {
    await deleteUser(user.id);
  });

  test("sends signed-out visitors to sign in and back afterwards", async ({ page }) => {
    await page.goto("/training");
    await expect(page).toHaveURL(/\/login\?next=%2Ftraining$/);
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill(user.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/training$/);
    await expect(page.getByRole("heading", { level: 1, name: "Training" })).toBeVisible();
  });

  test("gives the same message for a wrong password and an unknown email", async ({ page }) => {
    await signIn(page, user.email, "Wrong-password-123");
    const message = "That email and password don't match. Check them and try again.";
    const alert = page.locator("main form").getByRole("alert");
    await expect(alert).toHaveText(message);
    await signIn(page, "nobody@example.test", "Wrong-password-123");
    await expect(alert).toHaveText(message);
  });

  test("has no public sign-up", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText(/sign up|create account|register/i)).toHaveCount(0);
  });

  test("signs out and blocks the app afterwards", async ({ page }) => {
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login\?signed-out/);
    await expect(page.getByRole("status")).toContainText("signed out");
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("turns on two-factor sign-in and then requires the code", async ({ page }) => {
    const mfaUser = await createUser("mfa");
    try {
      await signIn(page, mfaUser.email, mfaUser.password);
      await expect(page).toHaveURL(/\/dashboard$/);
      await page.goto("/settings#security");
      await page.getByRole("button", { name: "Set up two-factor sign-in" }).click();
      const secret = (await page.locator("code").first().textContent())!.trim();
      await page.getByLabel("2. Enter the 6-digit code it shows").fill(totp(secret));
      await page.getByRole("button", { name: "Turn on" }).click();
      await expect(page.getByText("Two-factor sign-in is on.")).toBeVisible();

      await page.getByRole("button", { name: "Sign out" }).click();
      await signIn(page, mfaUser.email, mfaUser.password);
      await expect(page).toHaveURL(/\/login\/mfa/);

      // A password-only session can't reach the app.
      await page.goto("/dashboard");
      await expect(page).toHaveURL(/\/login\/mfa/);

      await page.getByLabel("Authentication code").fill("000000");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.locator("main form").getByRole("alert")).toContainText("didn't work");

      await page.getByLabel("Authentication code").fill(totp(secret));
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL(/\/dashboard$/);
    } finally {
      await deleteUser(mfaUser.id);
    }
  });
});
