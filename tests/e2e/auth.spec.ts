import { expect, test } from "@playwright/test";
import { admin, createUser, deleteUser, signIn, totp } from "./support";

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

  test("resets a password from a link opened in a different browser", async ({ browser, baseURL }) => {
    const resetUser = await createUser("reset");
    const other = await browser.newContext();
    try {
      const { data, error } = await admin().auth.admin.generateLink({
        type: "recovery",
        email: resetUser.email,
        options: { redirectTo: `${baseURL}/auth/confirm?next=/reset-password` },
      });
      expect(error).toBeNull();
      const page = await other.newPage();
      await page.goto(data.properties!.action_link);
      await expect(page).toHaveURL(/\/reset-password$/);
      const password = "New-password-12345";
      await page.getByLabel("New password", { exact: true }).fill(password);
      await page.getByLabel("Confirm new password").fill(password);
      await page.getByRole("button", { name: "Save new password" }).click();
      await expect(page.getByRole("status")).toContainText("Password updated");
      await signIn(page, resetUser.email, password);
      await expect(page).toHaveURL(/\/dashboard$/);

      // A used link is refused.
      await other.clearCookies();
      await page.goto(data.properties!.action_link);
      await expect(page.getByRole("status")).toContainText("expired or was already used");
    } finally {
      await other.close();
      await deleteUser(resetUser.id);
    }
  });

  test("keeps the new password page closed without a link", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("turns on two-factor sign-in and then requires the code", async ({ page, baseURL }) => {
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

      // A reset link still needs the code, then opens the new password page.
      await page.context().clearCookies();
      const { data } = await admin().auth.admin.generateLink({
        type: "recovery",
        email: mfaUser.email,
        options: { redirectTo: `${baseURL}/auth/confirm?next=/reset-password` },
      });
      await page.goto(data.properties!.action_link);
      await expect(page).toHaveURL(/\/login\/mfa/);
      await page.getByLabel("Authentication code").fill(totp(secret));
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL(/\/reset-password$/);
      await page.getByLabel("New password", { exact: true }).fill("New-password-12345");
      await page.getByLabel("Confirm new password").fill("New-password-12345");
      await page.getByRole("button", { name: "Save new password" }).click();
      await expect(page.getByRole("status")).toContainText("Password updated");
    } finally {
      await deleteUser(mfaUser.id);
    }
  });
});
