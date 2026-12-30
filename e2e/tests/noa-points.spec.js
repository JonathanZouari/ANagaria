// Task 25: the "נועה מראה בתנועה" button on the 3D toolbar. Off for a visitor who asked for less motion, on otherwise;
// the customer's choice is kept, and turning it on makes Noa walk right away (to cell 1 when she has named none).
const { test, expect, axeViolations } = require("./fixtures");

const URL = "/designer.html?category=wardrobe";
const walk = (page) => page.getByRole("button", { name: "נועה מראה בתנועה" });

test.describe("פחות תנועה", () => {
  test.use({ reducedMotion: "reduce" });

  test("הכפתור כבוי, ובמקלדת נועה מופיעה מיד והבחירה נשמרת", async ({ page }) => {
    await page.goto(URL);
    await expect(walk(page)).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#chat-in")).toBeVisible();  // the design has loaded: the button acts only then
    await walk(page).focus();
    await page.keyboard.press("Enter");
    await expect(walk(page)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".toast")).toContainText("נועה");
    expect(await axeViolations(page)).toEqual([]);
    await page.reload();
    await expect(walk(page)).toHaveAttribute("aria-pressed", "true");
  });
});

test("בלי בקשה לפחות תנועה הכפתור דולק", async ({ page }) => {
  await page.goto(URL);
  await expect(walk(page)).toHaveAttribute("aria-pressed", "true");
});
