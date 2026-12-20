import { test } from "@playwright/test";
import { expectAccessible } from "./a11y.js";

test("home has no axe violations", async ({ page }) => {
  await page.goto("/index.html");
  await expectAccessible(page);
});

test("catalog has no axe violations", async ({ page }) => {
  await page.goto("/catalog.html");
  await page.locator(".card, .empty, .alert").first().waitFor();
  await expectAccessible(page);
});
