// Friends vote (task 31): the friend reacts on the shared page, the owner sees it on the wardrobe.
const { test, expect, axeViolations, API } = require("./fixtures");

test("החברים מצביעים: תגובה מדף השיתוף מופיעה אצל בעל העיצוב", async ({ page, browser }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await expect(page.locator("#friends")).toBeHidden();
  await page.getByRole("button", { name: "שיתוף", exact: true }).click();
  const url = await page.getByLabel("קישור שיתוף").inputValue();
  await page.getByRole("button", { name: "סגירה" }).click();

  const context = await browser.newContext({ locale: "he-IL", viewport: { width: 375, height: 812 } });
  await context.route("**/js/env.js", (r) => r.fulfill({ contentType: "application/javascript", body: `window.APP_CONFIG = { apiUrl: "${API}" };` }));
  const friend = await context.newPage();
  await friend.goto(url);
  await friend.getByRole("button", { name: "תא 2" }).click();
  await friend.getByRole("button", { name: "❤️ אהבתי" }).click();
  await expect(friend.locator("#vote-status")).toContainText("נשמרה");
  await expect(friend.locator(".cell-badge")).toHaveText("❤️");
  // on the wardrobe itself, not merely in the page
  const [stage, badge] = [await friend.locator("#share-stage").boundingBox(), await friend.locator(".cell-badge").boundingBox()];
  expect(badge.x > stage.x && badge.x + badge.width < stage.x + stage.width).toBe(true);
  expect(await axeViolations(friend)).toEqual([]);
  await friend.screenshot({ path: "test-results/vote-friend.png", fullPage: true });

  await page.reload();
  await page.locator("#panel h1").waitFor();
  await expect(page.locator(".cell-badge")).toHaveText("❤️ 1");
  await page.locator("#friends summary").click();
  await expect(page.locator("#friends-list")).toContainText("תא 2: אהבתי: 1");
  expect(await axeViolations(page)).toEqual([]);
  await page.screenshot({ path: "test-results/vote-owner.png" });

  await friend.getByRole("button", { name: "❤️ אהבתי" }).click();  // pressing again takes it back
  await expect(friend.locator("#vote-status")).toContainText("בוטלה");
  await expect(friend.locator(".cell-badge")).toHaveCount(0);

  await friend.getByRole("button", { name: "🔥 אש" }).click();
  await expect(friend.locator("#vote-status")).toContainText("נשמרה");
  await page.reload();
  await page.locator("#friends summary").click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "מחיקת כל התגובות" }).click();
  await expect(page.locator("#friends")).toBeHidden();
  await expect(page.locator(".cell-badge")).toHaveCount(0);
  await context.close();
});
