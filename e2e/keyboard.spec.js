import { expect, test } from "@playwright/test";

test("first Tab focuses skip link", async ({ page }) => {
  await page.goto("/index.html");
  await page.keyboard.press("Tab");
  const skip = page.locator(".skip-link");
  await expect(skip).toBeFocused();
  await expect(skip).toHaveText("דלג לתוכן");
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});

test("modal traps focus and restores it", async ({ page }) => {
  await page.goto("/index.html");
  const login = page.getByRole("button", { name: "כניסה" });
  await login.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 15; i++) await page.keyboard.press("Tab");
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 15; i++) await page.keyboard.press("Shift+Tab");
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await expect(dialog).toHaveAttribute("aria-labelledby", /.+/);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(login).toBeFocused();
});

test("footer links to statement", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator('footer a[href="accessibility.html"]')).toHaveText("הצהרת נגישות");
});

test("toast is announced", async ({ page }) => {
  await page.goto("/index.html");
  await page.evaluate(async () => { const m = await import("./js/ui.js"); m.toast("בדיקת הכרזה"); });
  await expect(page.locator("#a11y-live")).toHaveText("בדיקת הכרזה");
});
