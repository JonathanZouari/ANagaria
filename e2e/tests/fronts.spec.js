// Door pictures: choose by keyboard, see the price and the "future material" notice, start and stop the motion.
const { test, expect, axeViolations } = require("./fixtures");

async function openExterior(page) {
  await page.goto("/designer.html?category=wardrobe&step=3");
  await page.locator("#panel h1").waitFor();  // Three.js comes from a CDN, so the first load can be slow
  await expect(page.locator("#panel h1")).toHaveText("חוץ");
}
const tile = (page, name) => page.locator("#panel").getByRole("button", { name, exact: true });

test("בחירת תמונה במקלדת מעדכנת מחיר, מפרט ודלתות, ואפשר להסיר אותה", async ({ page }) => {
  await openExterior(page);
  const wave = tile(page, "הגל הגדול");
  await wave.focus();
  await page.keyboard.press("Enter");
  await expect(wave).toHaveAttribute("aria-pressed", "true");
  await expect(wave).toBeFocused();
  await expect(page.locator("#price")).toContainText("תמונה בחזית (הגל הגדול, 3 דלתות)");
  await expect(page.locator("#doors-btn")).toHaveText("פתיחת דלתות");  // closed, so the picture is visible
  await page.getByText("תיאור הארון בטקסט").click();
  await expect(page.locator("#describe-body")).toContainText("עוד לא זמין לייצור");
  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);

  await tile(page, "בלי תמונה").click();
  await expect(page.locator("#price")).not.toContainText("תמונה בחזית");
  await expect(page.locator("#art-btn")).toBeHidden();
});

test("התמונה עומדת עד שעוברים על הדלת, ויש כפתור הפעלה ועצירה", async ({ page }) => {
  await openExterior(page);
  await tile(page, "נובה, גיבור מקורי").click();
  const stage = page.locator(".stage"), button = page.locator("#art-btn");
  await expect(button).toBeVisible();
  await expect(button).toHaveText("הפעלת התמונה");
  await expect(stage).toHaveAttribute("data-art", "still");

  await button.focus();
  await page.keyboard.press("Enter");
  await expect(stage).toHaveAttribute("data-art", "moving");
  await expect(button).toHaveText("עצירת התמונה");
  await page.keyboard.press("Enter");
  await expect(stage).toHaveAttribute("data-art", "still");

  await page.waitForTimeout(1000);  // the doors finish closing
  const box = await stage.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(stage).toHaveAttribute("data-art", "moving");
  await page.mouse.move(box.x + box.width / 2, box.y - 20);
  await expect(stage).toHaveAttribute("data-art", "still");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("#panel h1")).toHaveText("חוץ");  // a click on a picture does not jump to the cell editor
});

test("מי שביקש פחות תנועה רואה תמונה קבועה", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openExterior(page);
  await tile(page, "מגדל אייפל").click();
  await expect(page.locator("#price")).toContainText("תמונה בחזית");
  await expect(page.locator("#art-btn")).toBeHidden();
  const box = await page.locator(".stage").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(500);
  await expect(page.locator(".stage")).toHaveAttribute("data-art", "still");
});

test("תמונה ודלת מראה מחליפות זו את זו, ובלי דלתות אין גלריה", async ({ page }) => {
  await openExterior(page);
  await tile(page, "מגדל אייפל").click();
  await expect(tile(page, "מגדל אייפל")).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("דלת מראה באמצע").check();
  await expect(tile(page, "בלי תמונה")).toHaveAttribute("aria-pressed", "true");
  await tile(page, "בלי דלתות").click();
  await expect(page.locator("#panel")).toContainText("כדי לבחור תמונה צריך ארון עם דלתות");
});
