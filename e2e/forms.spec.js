import { expect, test } from "@playwright/test";

test("register errors are linked and focused", async ({ page }) => {
  await page.goto("/index.html");
  await page.getByRole("button", { name: "כניסה" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "הרשמה", exact: true }).click();
  await dialog.locator('button[type="submit"]').click();
  const name = page.locator("#a-name");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAttribute("aria-describedby", /a-name-err/);
  await expect(page.locator("#a-name-err")).toContainText("2 תווים");
  await expect(name).toBeFocused();
  await expect(dialog.locator('.alert a[href="#a-name"]')).toHaveCount(1);
  // fixing the field clears its error
  await name.fill("דנה");
  await name.blur();
  await expect(name).toHaveAttribute("aria-invalid", "false");
});

test("password field allows paste", async ({ page }) => {
  await page.goto("/index.html");
  await page.getByRole("button", { name: "כניסה" }).click();
  expect(await page.locator("#a-pass").evaluate((el) => el.onpaste === null && !el.hasAttribute("onpaste"))).toBe(true);
});

test("dimension out of range is described", async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  const h = page.locator("#h");
  await h.fill("10");
  await h.press("Tab");
  await expect(h).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#h-err")).toContainText("בין");
  await expect(h).toHaveAttribute("aria-describedby", /h-help/);
  await expect(h).toHaveAttribute("aria-describedby", /h-err/);
});
