import { expect, test } from "./fixtures.js";
import { expectAccessible } from "./a11y.js";

const open = async (page, category = "wardrobe") => {
  await page.goto(`/designer.html?category=${category}`);
  await expect(page.locator("#design-desc .desc-cells button").first()).toBeVisible();
};
const live = (page) => page.locator("#a11y-live");

test("description summarises the design", async ({ page }) => {
  await open(page);
  await expect(page.locator("#design-summary")).toContainText("ארון ברוחב");
  await expect(page.locator(".stage")).toHaveAttribute("aria-describedby", "design-desc");
});

test("cells list selects cell by keyboard", async ({ page }) => {
  await open(page);
  const cells = page.locator("#design-desc .desc-cells button");
  await cells.first().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(cells.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cells.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('#stepper [aria-current="step"]')).toContainText("פנים");
});

test("walk-in: arrows stop at the end of a wall", async ({ page }) => {
  await open(page, "walkin");
  const firstWall = page.locator('#design-desc .desc-cells button[data-wall="0"]');
  await firstWall.last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(firstWall.last()).toBeFocused();
  await expect(live(page)).toContainText("סוף קיר 1");
  await page.keyboard.press("PageDown");
  await expect(page.locator('#design-desc .desc-cells button[data-wall="1"]').first()).toBeFocused();
});

test("change is announced", async ({ page }) => {
  await open(page);
  for (let i = 0; i < 2; i++) await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="material"][data-v="walnut"]').click();
  await expect(live(page)).toContainText("אגוז");
  await expect(page.locator("#design-summary")).toContainText("אגוז");
});

test("server error state is described", async ({ page }) => {
  await open(page);
  const before = await page.locator("#design-summary").textContent();
  let failed = false;
  await page.route("**/api/v1/configurations/*", async (route) => {
    if (route.request().method() === "PATCH" && !failed) {
      failed = true;
      return route.fulfill({ status: 409, contentType: "application/json",
        body: JSON.stringify({ code: "stale_version", message: "העיצוב השתנה בינתיים. טענו את הגרסה העדכנית." }) });
    }
    return route.continue();
  });
  for (let i = 0; i < 2; i++) await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="material"][data-v="walnut"]').click();
  await expect(live(page)).toContainText("העיצוב השתנה");
  await expect(page.locator("#design-summary")).toHaveText(before);
});

test("rotate buttons work without drag", async ({ page }) => {
  await open(page);
  const angle = () => page.evaluate(() => window.__viewer.controls.getAzimuthalAngle());
  const a = await angle();
  await page.getByRole("button", { name: "סיבוב ימינה" }).click();
  await expect.poll(angle).not.toBeCloseTo(a, 2);
  await page.getByRole("button", { name: "הגדלה" }).click();
});

test("designer steps have no axe violations", async ({ page }) => {
  await open(page);
  for (let step = 1; step <= 4; step++) {
    await expectAccessible(page, { exclude: ["canvas"] });
    if (step < 4) await page.locator('[data-act="next"]').click();
  }
});

test("sample clothes toggle changes only the view", async ({ page }) => {
  await open(page);
  const btn = page.locator("#clothes-btn");
  const price = await page.locator("#price .total").textContent();
  const writes = [];
  page.on("request", (r) => { if (["POST", "PATCH", "PUT"].includes(r.method())) writes.push(r.url()); });
  await expect(btn).toHaveText("הסתרת בגדים");
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(btn).toHaveText("הצגת בגדים");
  await expect(page.locator("#price .total")).toHaveText(price);
  await page.locator('[data-mode="lines"]').click();
  await expect(btn).toBeDisabled();
  await page.locator('[data-mode="wood"]').click();
  await expect(btn).toBeEnabled();
  await expect(btn).toHaveText("הצגת בגדים");
  expect(writes).toEqual([]);
});

test("night lighting toggle changes only the view", async ({ page }) => {
  await open(page);
  const btn = page.getByRole("button", { name: "תאורה", exact: true });
  const price = await page.locator("#price .total").textContent();
  const writes = [], errors = [];
  page.on("request", (r) => { if (["POST", "PATCH", "PUT"].includes(r.method())) writes.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".stage")).toHaveClass(/night/);
  await expect(btn).toHaveCSS("color", "rgb(255, 255, 255)");  // the button's color transition has ended
  await expect(btn).toHaveCSS("background-color", "rgb(47, 93, 80)");
  await expectAccessible(page);
  await page.locator("#doors-btn").click();
  await page.locator('[data-mode="lines"]').click();
  await expect(btn).toBeDisabled();
  await expect(page.locator(".stage")).not.toHaveClass(/night/);
  await page.locator('[data-mode="wood"]').click();
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#price .total")).toHaveText(price);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
