// The site header on a phone: the links sit in their own rows and leave the page room.
const { test, expect, axeViolations } = require("./fixtures");

for (const width of [320, 375]) {
  test(`הכותרת ברוחב ${width} לא תופסת את המסך`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/start.html");
    const head = page.locator(".site-head");
    await expect(head.getByRole("link", { name: "קטלוג" })).toBeVisible();
    expect((await head.boundingBox()).height).toBeLessThan(170);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await axeViolations(page, { exclude: ["main", "footer"] })).toEqual([]);
    await page.screenshot({ path: `test-results/header-${width}.png` });
  });
}
