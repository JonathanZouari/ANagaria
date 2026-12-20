import { expect, test } from "@playwright/test";
import { expectAccessible } from "./a11y.js";

const openMenu = async (page) => {
  await page.getByRole("button", { name: "נגישות" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
};

test("text size 150% scales body text", async ({ page }) => {
  await page.goto("/index.html");
  await openMenu(page);
  await page.getByRole("button", { name: "150%" }).click();
  await expect(page.getByRole("button", { name: "150%" })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe("24px");
});

test("prefs persist across pages", async ({ page }) => {
  await page.goto("/index.html");
  await openMenu(page);
  await page.getByRole("button", { name: "ניגודיות גבוהה" }).click();
  await page.goto("/catalog.html");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await expectAccessible(page);
});

test("stop motion sets data-motion", async ({ page }) => {
  await page.goto("/index.html");
  await openMenu(page);
  await page.getByRole("button", { name: "עצירת אנימציות" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await expect(page.getByRole("dialog").getByRole("link", { name: "הצהרת נגישות" })).toBeVisible();
});

test("designer survives 150% text", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("a11y-prefs", JSON.stringify({ text: 150, contrast: "normal", motion: "normal" })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/designer.html?category=wardrobe");
  await expect(page.locator("#panel h1")).toBeVisible();
  await expect(page.getByRole("button", { name: "נגישות" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const box = await page.locator("#panel h1").boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
});
