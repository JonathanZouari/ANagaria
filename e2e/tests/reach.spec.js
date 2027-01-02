// Task 21: what can I reach?
const { test, expect, axeViolations, openTools } = require("./fixtures");

const button = (page) => page.getByRole("button", { name: "לאן אני מגיע/ה?" });
const field = (page) => page.getByLabel("הגובה שלי בס״מ");
const stool = (page) => page.getByRole("button", { name: /לחש השרפרף/ });
const text = (page) => page.locator("#reach-text");
const tags = (page) => page.locator(".stage div", { hasText: /^✕ (מוט )?גבוה מדי$/ });
const shot = async (page, name) => { if (process.env.SHOT) { await page.waitForTimeout(200); await page.screenshot({ path: `${process.env.SHOT}/${name}.png` }); } };

async function open(page, category = "wardrobe") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/designer.html?category=${category}`);
  await page.locator("#panel h1").waitFor();
}

test("מזינים גובה: מדפים גבוהים מדי מסומנים בטקסט ולא רק בצבע, וכתוב שזו הערכה", async ({ page }) => {
  await open(page);
  await expect(field(page)).toBeHidden();
  await openTools(page);
  await button(page).click();
  await expect(field(page)).toBeFocused();
  await expect(page.locator("#reach-note")).toContainText("הערכה בלבד");
  await expect(tags(page)).toHaveCount(0);
  await field(page).fill("160");
  await expect(text(page)).toHaveText("מגיעים בערך עד 192 ס״מ. מדף אחד ו־2 מוטות תלייה גבוהים מדי.");
  await expect(tags(page)).toHaveCount(3);
  await shot(page, "reach-160");
  await page.getByText("מה גבוה מדי?").click();
  await expect(page.locator("#reach-list li")).toHaveText(["תא 1: מוט התלייה, בגובה 230 ס״מ", "תא 2: מדף 4 מלמטה, בגובה 200 ס״מ", "תא 3: מוט התלייה, בגובה 230 ס״מ"]);
  await field(page).fill("195");
  await expect(text(page)).toHaveText("מגיעים בערך עד 234 ס״מ. כל המדפים ומוטות התלייה בהישג יד.");
  await expect(tags(page)).toHaveCount(0);
  await expect(page.locator("#reach-more")).toBeHidden();
});

test("רק מהמקלדת: פתיחה, הקלדה, שרפרף וסגירה", async ({ page }) => {
  await open(page);
  await openTools(page);
  await button(page).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type("160");
  await page.keyboard.press("Tab");
  await expect(stool(page)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(stool(page)).toHaveAttribute("aria-pressed", "true");
  await expect(text(page)).toHaveText("מגיעים בערך עד 222 ס״מ. 2 מוטות תלייה גבוהים מדי. השרפרף הוסיף פריט אחד להישג היד.");
  await shot(page, "reach-stool");
  await openTools(page);
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect(field(page)).toBeHidden();
  await expect(tags(page)).toHaveCount(0);
});

test("ערך ריק או לא הגיוני: הסבר, בלי דמות ובלי סימון", async ({ page }) => {
  await open(page);
  const before = await page.locator(".stage canvas").screenshot();
  await openTools(page);
  await button(page).click();
  for (const bad of ["", "16", "500", "-5"]) {
    await field(page).fill(bad);
    await expect(text(page)).toHaveText("הקלידו גובה בין 100 ל־210 ס״מ.");
    await expect(tags(page)).toHaveCount(0);
    await expect(stool(page)).toBeDisabled();
  }
  await field(page).blur();
  await expect(field(page)).toHaveAttribute("aria-invalid", "true");
  await openTools(page);
  await button(page).click();
  await expect.poll(async () => Buffer.compare(await page.locator(".stage canvas").screenshot(), before)).toBe(0);
});

test("הסימון מתעדכן עם העיצוב", async ({ page }) => {
  await open(page);
  await openTools(page);
  await button(page).click();
  await field(page).fill("160");
  await expect(tags(page)).toHaveCount(3);
  await page.locator('[data-dim="height"]').fill("200");
  await page.locator('[data-dim="height"]').press("Tab");
  await expect(text(page)).toHaveText("מגיעים בערך עד 192 ס״מ. כל המדפים ומוטות התלייה בהישג יד.");
  await expect(tags(page)).toHaveCount(0);
});

test("הגובה לא נשלח לשרת, לא נשמר בדפדפן ולא מופיע בקישור", async ({ page }) => {
  const sent = [];
  await open(page);
  page.on("request", (r) => { if (r.resourceType() !== "font") sent.push(`${r.url()} ${r.postData() || ""}`); });
  await openTools(page);
  await button(page).click();
  await field(page).fill("173");
  await expect(text(page)).toContainText("208");
  expect(sent).toEqual([]);
  await page.locator('[data-dim="width"]').fill("230");
  await page.locator('[data-dim="width"]').press("Tab");
  await expect(page.locator("#describe-body")).toContainText("230");
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.filter((s) => /\b173\b|\b1730\b|reach/.test(s))).toEqual([]);
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href, document.cookie]));
  expect(stored).not.toContain("173");
  await page.reload();
  await page.locator("#panel h1").waitFor();
  await openTools(page);
  await button(page).click();
  await expect(field(page)).toHaveValue("");
});

test("הדמות והסימון לא מופיעים בתמונת השיתוף, והמדפים מצוירים בגובה המחושב", async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { Viewer } = await import("/js/viewer3d.js");
    const { tooHigh } = await import("/js/reach.js");
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:400px;height:300px";
    document.body.append(box);
    const viewer = new Viewer(box, { onCellClick() {} });
    viewer.setMaterials([{ code: "oak", color: "#c89b6d", edge: "#8a6238" }]);
    const wall = { width: 1800, cells: [{ kind: "hang", shelves: 1, drawers: 0 }, { kind: "shelves", shelves: 4, drawers: 2 }] };
    const data = { category: "wardrobe", height: 2400, depth: 600, material: "oak", handle: "bar", mirror: false, doors: "hinged", walls: [wall] };
    const c = { panel: 18, drawer_height: 200, hang_height: 1000, sliding_panel_max: 1000 };
    viewer.update(data, c);
    const pose = [viewer.camera.position.clone(), viewer.controls.target.clone()];
    const plain = viewer.snapshot(400, 300).toDataURL();
    viewer.setReach({ cm: 160, stool: true });
    const shown = viewer.reachView.group.visible;
    viewer.camera.position.copy(pose[0]); viewer.controls.target.copy(pose[1]);
    const same = viewer.snapshot(400, 300).toDataURL() === plain;
    const drawn = viewer.parts.filter((p) => p.kind === "shelves").map((p) => Math.round(p.objs[0].position.y * 1000 + (p.objs[0].geometry.type === "BoxGeometry" ? 9 : 0))).sort();
    const counted = tooHigh(data, c, 0).map((i) => i.height).sort();
    return { shown, same, back: viewer.reachView.group.visible, equal: JSON.stringify(drawn) === JSON.stringify(counted), n: drawn.length };
  });
  expect(result).toEqual({ shown: true, same: true, back: true, equal: true, n: 6 });
});

test("איך זה נבנה: הסימון נעלם בזמן ההרכבה וחוזר בסופה", async ({ page }) => {
  await open(page);
  await openTools(page);
  await button(page).click();
  await field(page).fill("160");
  await page.locator("#build-btn").click();
  await expect(tags(page).first()).toBeHidden();
  await page.locator("#build-btn").click();
  await expect(tags(page).first()).toBeVisible();
});

test("חדר ארונות: הקיר מוזכר ברשימה", async ({ page }) => {
  await open(page, "walkin");
  await openTools(page);
  await button(page).click();
  await field(page).fill("150");
  await page.getByText("מה גבוה מדי?").click();
  await expect(page.locator("#reach-list li").first()).toContainText("קיר 1, תא 1");
  await shot(page, "reach-walkin");
});

test("תיקון הגובה לא מזיז את המצלמה, ודלתות סגורות נפתחות", async ({ page }) => {
  await page.route("**/js/viewer3d.js", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace("    this._bindPointer();\n", "    window.__v = this;\n    this._bindPointer();\n") });
  });
  await open(page);
  await page.locator("#doors-btn").click();
  await openTools(page);
  await button(page).click();
  await expect(page.locator("#doors-btn")).toHaveText("סגירת דלתות");
  await field(page).fill("170");
  const pose = () => page.evaluate(() => window.__v.camera.position.toArray().map((n) => n.toFixed(2)).join());
  await page.locator(".stage").focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(800);
  const before = await pose();
  await field(page).focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await expect(tags(page)).toHaveCount(0);
  await page.keyboard.type("5");
  await expect(text(page)).toContainText("210");
  await page.waitForTimeout(300);
  expect(await pose()).toBe(before);
});

for (const width of [1280, 1024]) {
  test(`כרטיס שגיאה וכפתור התיקון לא מוסתרים (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    await openTools(page);
    await button(page).click();
    await field(page).fill("150");
    await page.getByText("מה גבוה מדי?").click();
    await page.locator('#stepper [data-step="1"]').click();
    await page.locator('[data-dim="width"]').fill("400");
    await page.locator('[data-dim="width"]').press("Tab");
    await expect(page.locator("#describe-body")).toContainText("400");
    await page.evaluate(() => { document.querySelector("#issues").innerHTML = '<div class="issue-card"><p>בדיקה</p><button class="btn sm" id="fix-probe">תיקון</button></div>'; });
    await page.locator("#fix-probe").click({ timeout: 2000 });  // fails when something covers it
    const [card, panel] = await Promise.all([page.locator(".issue-card").boundingBox(), page.locator("#reach").boundingBox()]);
    expect(card.y + card.height).toBeLessThanOrEqual(panel.y);
    expect(await page.locator(".stage canvas + div").evaluate((el) => getComputedStyle(el).zIndex)).toBe("1");  // labels stay under the cards
    await shot(page, `reach-issue-${width}`);
  });
}

for (const colorScheme of ["light", "dark"]) {
  test(`axe: הישג יד, גם בלילה (${colorScheme})`, async ({ page }) => {
    await open(page);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openTools(page);
    await button(page).click();
    await field(page).fill("150");
    await page.getByText("מה גבוה מדי?").click();
    expect(await axeViolations(page)).toEqual([]);
    await page.locator("#light-btn").click();
    await page.waitForTimeout(200);
    await shot(page, `reach-night-${colorScheme}`);
    expect(await axeViolations(page)).toEqual([]);
  });
}
