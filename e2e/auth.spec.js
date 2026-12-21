import { API, expect, test } from "./fixtures.js";

test("a customer signs in, changes the password and signs in again", async ({ page, request }) => {
  const email = `pw${Date.now()}@example.com`;
  await request.post(`${API}/api/v1/auth/register`, { data: { name: "דנה", email, phone: "050-0000000", password: "first-pass-1" } });
  const signIn = async (password) => {
    await page.getByRole("banner").getByRole("button", { name: "כניסה" }).click();
    await page.locator("#a-email").fill(email);
    await page.locator("#a-pass").fill(password);
    await page.getByRole("dialog").locator('button[type="submit"]').click();
  };
  await page.goto("/account.html");
  await signIn("first-pass-1");
  await page.getByRole("button", { name: "שינוי סיסמה" }).click();
  const dialog = page.getByRole("dialog");
  await expect(page.locator("#p-new")).toHaveAttribute("autocomplete", "new-password");

  await page.locator("#p-current").fill("wrong-pass");
  await page.locator("#p-new").fill("second-pass-2");
  await page.locator("#p-again").fill("different-3");
  await dialog.locator('button[type="submit"]').click();
  await expect(page.locator("#p-again-err")).toContainText("לא זהות");
  await page.locator("#p-again").fill("second-pass-2");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog.locator(".alert")).toContainText("הסיסמה הנוכחית שגויה");

  await page.locator("#p-current").fill("first-pass-1");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "שינוי סיסמה" })).toBeVisible(); // this session stays signed in

  await page.getByRole("button", { name: "יציאה" }).click();
  await signIn("second-pass-2");
  await expect(page.getByRole("button", { name: "שינוי סיסמה" })).toBeVisible();
});
