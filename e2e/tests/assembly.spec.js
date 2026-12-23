// Scroll story and exploration: scrolling moves the wardrobe, and at any moment the reader can stop,
// turn it, zoom and pick one part, by mouse or by keyboard.
const { test, expect, axeViolations } = require("./fixtures");

const data = (page, key) => page.evaluate((k) => Number(document.getElementById("stage").dataset[k]), key);
async function open(page) {
  await page.goto("/assembly.html");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
}
const scrollToPart = (page, part) => page.evaluate((p) => {
  const r = document.getElementById("story").getBoundingClientRect();
  scrollTo(0, scrollY + r.top + (r.height - innerHeight) * p);
}, part);

test("סיפור הגלילה: הארון נטען, זז עם הגלילה וחוזר לאחור", async ({ page }) => {
  await open(page);
  await expect(page.locator("#stage")).toHaveAttribute("data-room", "true");
  await expect(page.locator("#status")).toBeEmpty();
  await scrollToPart(page, 0.5);
  await expect.poll(() => data(page, "frame")).toBeGreaterThan(110);
  await scrollToPart(page, 1);
  await expect.poll(() => data(page, "frame")).toBe(400);
  await scrollToPart(page, 0);
  await expect.poll(() => data(page, "frame")).toBe(0);
});

test("חקירה במקלדת: עצירה, סרגל, סיבוב, זום, בחירת חלק וחזרה לאותו מקום", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.getByRole("button", { name: "עצירה וסיבוב 360°" }).press("Enter");
  await expect(page.locator("#t-play")).toBeFocused();
  await page.getByLabel("שלב הפירוק וההרכבה").fill("200");
  await expect.poll(() => data(page, "frame")).toBe(200);

  const turn = await data(page, "turn"), distance = await data(page, "distance");
  await page.getByRole("button", { name: "סיבוב ימינה" }).press("Enter");
  await expect.poll(() => data(page, "turn")).not.toBe(turn);
  await page.getByRole("button", { name: "התקרבות" }).press("Enter");
  await expect.poll(() => data(page, "distance")).toBeLessThan(distance);

  await page.getByLabel("חלק:").selectOption("tray_2");
  await expect(page.locator("#part-info")).toContainText("ארגז מגירה 2");
  await expect(page.locator("#part-size")).toContainText("544 × 480 × 150");
  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(page.locator("#part-info")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#tools")).toBeHidden();
  await expect(page.locator("#explore")).toBeFocused();
  await expect.poll(() => data(page, "frame")).toBe(200);
});

test("חקירה בעכבר: גרירה עוצרת ומסובבת, הגלגלת מקרבת", async ({ page }) => {
  await open(page);
  await scrollToPart(page, 0.45);
  await page.mouse.move(400, 300);
  await expect.poll(() => data(page, "frame")).toBe(150);
  const turn = await data(page, "turn");
  await page.mouse.down();
  await page.mouse.move(520, 300, { steps: 8 });
  await page.mouse.move(620, 300, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("#tools")).toBeVisible();
  await expect.poll(async () => Math.abs(await data(page, "turn") - turn)).toBeGreaterThan(20);
  const distance = await data(page, "distance"), scroll = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => data(page, "distance")).toBeLessThan(distance);
  expect(await page.evaluate(() => scrollY)).toBe(scroll);
});

test("סיפור הגלילה: בלי המודל ההסבר עדיין נגיש", async ({ page }) => {
  await page.route("**/wardrobe.glb", (r) => r.abort());
  await page.goto("/assembly.html");
  await expect(page.locator("#status")).toContainText("אי אפשר להציג");
  await expect(page.locator("#explore")).toBeHidden();
  await expect(page.locator("main h2")).toHaveCount(6);
});

test("סיפור הגלילה: בלי רקע חדר השינה הארון עדיין מוצג", async ({ page }) => {
  await page.route("**/room.glb", (r) => r.abort());
  await open(page);
  await expect(page.locator("#stage")).toHaveAttribute("data-room", "false");
  await expect(page.locator("#status")).toBeEmpty();
});

test("נגישות: מקשי הסיבוב והזום פועלים רק כשהתצוגה בפוקוס, והמבט מוקרא", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.locator("#explore").press("Enter");
  await expect(page.locator("#sr-live")).toContainText("הארון סגור ומורכב");
  const start = await data(page, "turn");
  await page.keyboard.press("ArrowLeft");  // the focus is on a button
  await page.waitForTimeout(300);
  expect(await data(page, "turn")).toBe(start);

  const stage = page.locator("#stage");
  await page.keyboard.press("Shift+Tab");
  await expect(stage).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => data(page, "turn")).not.toBe(start);
  await expect(page.locator("#sr-live")).toContainText("מבט");
  const distance = await data(page, "distance");
  await page.keyboard.press("+");
  await expect.poll(() => data(page, "distance")).toBeLessThan(distance);
  await page.keyboard.press("0");
  await expect.poll(() => data(page, "turn")).toBe(30);

  // Tab never lands on something that is out of view.
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest("#tools, #stage"))).toBe(true);
  }
});

test("נגישות: בלי אנימציות עוברים משלב לשלב, והשלב מוקרא", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("a11y", JSON.stringify({ calm: true })));
  await open(page);
  await page.locator("#explore").press("Enter");
  await expect(page.locator("#t-auto")).toBeHidden();
  const next = page.getByRole("button", { name: "לשלב הבא" });
  for (const [frame, text] of [[75, "המגירות יוצאות"], [110, "הדלתות פתוחות"], [200, "מפורק ל-41 חלקים"]]) {
    await next.press("Enter");
    await expect.poll(() => data(page, "frame")).toBe(frame);
    await expect(page.locator("#sr-live")).toContainText(text);
  }
});

test("נגישות: הארון מתואר במלואו גם בטקסט", async ({ page }) => {
  await page.goto("/assembly.html");
  await page.getByText("כל 41 החלקים והמידות שלהם").click();
  const amounts = await page.locator(".describe tbody td:nth-child(2)").allTextContents();
  expect(amounts.reduce((sum, n) => sum + Number(n), 0)).toBe(41);
  expect(await axeViolations(page)).toEqual([]);
});

for (const [name, prefs, scheme, size] of [
  ["טקסט גדול מאוד", { size: "1.3" }, "light", { width: 1280, height: 720 }],
  ["ניגודיות גבוהה, מצב כהה", { contrast: true }, "dark", { width: 1280, height: 720 }],
  ["טלפון עם טקסט גדול מאוד, מצב כהה", { size: "1.3" }, "dark", { width: 375, height: 740 }],
  ["הגדלה של 400%", {}, "light", { width: 320, height: 256 }],
]) {
  test(`נגישות: סרגל החקירה · ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript((p) => localStorage.setItem("a11y", JSON.stringify(p)), prefs);
    await open(page);
    expect(await axeViolations(page), "scroll").toEqual([]);
    await page.locator("#explore").press("Enter");
    expect(await axeViolations(page), "explore").toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling").toBe(true);
    // Every control can be brought fully into view.
    for (const id of ["t-play", "t-step", "t-in", "t-part", "t-exit"]) {
      await page.locator(`#${id}`).focus();
      const box = await page.locator(`#${id}`).evaluate((el) => { el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom]; });
      expect(Math.min(...box), id).toBeGreaterThanOrEqual(-1);
    }
    await page.locator("#t-exit").press("Enter");
    await scrollToPart(page, 1);
    await expect.poll(() => data(page, "frame")).toBe(400);
  });
}

test("לפי TASKS ו-PRD: ניגון של עד 4 שניות, דילוג, והבהרה שזו המחשה", async ({ page }) => {
  await open(page);
  await expect(page.locator("#explore-bar")).toContainText("התצוגה להמחשה בלבד");
  await page.locator("#explore").press("Enter");
  await expect(page.locator("#tools")).toContainText("התצוגה להמחשה בלבד");
  const seconds = await page.evaluate(() => new Promise((done) => {
    const t = performance.now(), play = document.getElementById("t-play");
    play.click();
    const wait = () => (play.classList.contains("on") ? requestAnimationFrame(wait) : done((performance.now() - t) / 1000));
    requestAnimationFrame(wait);
  }));
  expect(seconds).toBeGreaterThan(2);
  expect(seconds).toBeLessThan(5);  // 4 seconds, and room for a slow test machine
  await page.locator("#t-play").press("Enter");
  await page.locator("#t-skip").press("Enter");
  await expect.poll(() => data(page, "frame")).toBe(400);
  await expect(page.locator("#t-play")).toHaveText("ניגון");
});
