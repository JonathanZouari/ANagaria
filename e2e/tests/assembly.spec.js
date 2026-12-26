// "How it's built" (TASKS #4): the assembly timeline, the button, skip, catalog autoplay, reduced motion, phones.
const { test, expect, axeViolations } = require("./fixtures");

const assembly = (page) => page.locator(".stage");
const running = (page) => expect(assembly(page)).toHaveAttribute("data-assembly", "running");
const done = (page, timeout = 5_000) => expect(assembly(page)).toHaveAttribute("data-assembly", "done", { timeout });
const openDesigner = async (page, query = "category=wardrobe") => {
  await page.goto(`/designer.html?${query}`);
  await page.locator("#panel h1").waitFor();
};

test("ציר הזמן: הכל מתחיל בערימה ונגמר במקום, שלב אחרי שלב, תוך 2 עד 4 שניות", async ({ page }) => {
  await page.goto("/start.html");
  const r = await page.evaluate(async () => {
    const a = await import("/js/assembly.js");
    const n = 4, all = (p) => a.STAGES.flatMap((_, i) => Array.from({ length: n }, (_, k) => a.partProgress(i, k, n, p)));
    // Each stage waits: when the last part of stage i lands, the first part of stage i+1 has not moved yet.
    const waits = a.STAGES.slice(0, -1).map((_, i) => {
      const end = a.stageWindow(i)[1];
      return [a.partProgress(i, n - 1, n, end), a.partProgress(i + 1, 0, n, end)];
    });
    return {
      duration: a.DURATION, start: all(0), end: all(1), waits, order: a.STAGES.map(([s]) => s),
      labels: [0, 0.2, 0.4, 0.5, 0.7, 0.95].map(a.labelAt),
      orbit: [a.orbitAt(0), a.orbitAt(1)], zoomEnd: a.zoomAt(1), doors: [a.doorsAt(0.79), a.doorsAt(1)],
      fade: [a.fadeAt(0, 0), a.fadeAt(4, 1)],
    };
  });
  expect(r.duration).toBeGreaterThanOrEqual(2);
  expect(r.duration).toBeLessThanOrEqual(4);
  expect(r.order).toEqual(["body", "divider", "shelf", "drawer", "door"]);
  expect(r.start.every((t) => t === 0)).toBe(true);
  expect(r.end.every((t) => t === 1)).toBe(true);
  for (const [last, next] of r.waits) { expect(last).toBeCloseTo(1, 6); expect(next).toBe(0); }
  expect(r.labels).toEqual(["גוף", "מחיצות", "מדפים ומוטות", "מגירות", "דלתות", "פתיחת דלתות"]);
  expect(r.orbit[0]).toBe(0);
  expect(r.orbit[1]).toBeCloseTo(0, 9);  // ends facing front, back in the middle of the stage
  expect(r.zoomEnd).toBe(1);
  expect(r.doors).toEqual([0, 1]);
  expect(r.fade).toEqual([0, 1]);
});

test("הכפתור בונה את הארון, מראה את השלב, ונגמר בדלתות פתוחות", async ({ page }) => {
  await openDesigner(page);
  await page.getByRole("button", { name: "סגירת דלתות" }).click();  // start from closed doors
  await page.getByRole("button", { name: "איך זה נבנה" }).click();
  await running(page);
  await expect(assembly(page)).toHaveAttribute("data-assembly-mode", "move");
  await expect(page.locator("#assembly-stage")).toHaveText("גוף");
  await expect(page.getByRole("button", { name: "דילוג" })).toBeFocused();
  await expect(page.locator("#sr-live")).toHaveText(/הארון נבנה שלב אחרי שלב/);
  await done(page);
  await expect(page.locator("#assembly")).toBeHidden();
  await expect(page.locator("#doors-btn")).toHaveText("סגירת דלתות");
  await expect(page.getByRole("button", { name: "איך זה נבנה" })).toBeFocused();
  await expect(page.locator("#sr-live")).toHaveText(/הארון נבנה. הדלתות פתוחות/);
});

test("דילוג: בכפתור, ב-Esc ובלחיצה על הבמה", async ({ page }) => {
  await openDesigner(page);
  const build = page.getByRole("button", { name: "איך זה נבנה" });
  await build.click();
  await running(page);
  await page.getByRole("button", { name: "דילוג" }).click();
  await done(page, 1_000);
  await expect(assembly(page)).toHaveAttribute("data-progress", "1.000");

  await build.click();
  await running(page);
  await page.keyboard.press("Escape");
  await done(page, 1_000);

  await build.click();
  await running(page);
  await page.locator(".stage canvas").click({ position: { x: 200, y: 200 } });
  await done(page, 1_000);
});

test("דגם מהקטלוג נבנה מעצמו פעם אחת", async ({ page }) => {
  await openDesigner(page, "model=1");
  await running(page);
  await done(page);
  await page.reload();  // the URL is now ?id=…: no second automatic run
  await page.locator("#panel h1").waitFor();
  await page.waitForTimeout(500);
  await expect(assembly(page)).not.toHaveAttribute("data-assembly", /.+/);
});

test("הפחתת תנועה: החלקים מופיעים במקום, בלי לזוז", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDesigner(page);
  await page.getByRole("button", { name: "איך זה נבנה" }).click();
  await expect(assembly(page)).toHaveAttribute("data-assembly-mode", "fade");
  await done(page);
});

test("הגדרת האתר 'עצירת אנימציות' גם עוברת להופעה במקום", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("a11y", JSON.stringify({ calm: true })));
  await openDesigner(page);
  await page.getByRole("button", { name: "איך זה נבנה" }).click();
  await expect(assembly(page)).toHaveAttribute("data-assembly-mode", "fade");
});

test("במסך צר אין אנימציה: הכפתור מוסתר, וגם דגם מהקטלוג לא נבנה", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openDesigner(page, "model=1");
  await expect(page.locator("#build-btn")).toBeHidden();
  await page.waitForTimeout(500);
  await expect(assembly(page)).not.toHaveAttribute("data-assembly", /.+/);
});

test("axe: המעצב בזמן ההרכבה", async ({ page }) => {
  await openDesigner(page);
  await page.getByRole("button", { name: "איך זה נבנה" }).click();
  await running(page);
  // Freeze the drawing loop (not the timers axe needs), so the run stays on screen while it is scanned.
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await expect(page.locator("#assembly")).toBeVisible();
  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);
});
