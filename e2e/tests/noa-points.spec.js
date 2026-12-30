// Task 25: the "נועה מראה בתנועה" switch. Off for a visitor who asked for less motion, on otherwise;
// the customer's choice is kept, and it decides whether Noa walks to the cells or only lights them.
const { test, expect, axeViolations } = require("./fixtures");

const URL = "/designer.html?category=wardrobe";
const walk = (page) => page.getByRole("checkbox", { name: "נועה מראה בתנועה" });

test.describe("פחות תנועה", () => {
  test.use({ reducedMotion: "reduce" });

  test("המתג כבוי, ואפשר להדליק אותו במקלדת והבחירה נשמרת", async ({ page }) => {
    await page.goto(URL);
    await expect(walk(page)).not.toBeChecked();
    await walk(page).focus();
    await page.keyboard.press("Space");
    await expect(walk(page)).toBeChecked();
    await page.reload();
    await expect(walk(page)).toBeChecked();
    expect(await axeViolations(page)).toEqual([]);
  });
});

test("בלי בקשה לפחות תנועה המתג דולק", async ({ page }) => {
  await page.goto(URL);
  await expect(walk(page)).toBeChecked();
});
