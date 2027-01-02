// Task 24: the customer lists what they own, the server suggests an interior, and nothing changes until they accept.
const { test, expect, axeViolations, openTools } = require("./fixtures");

const shot = async (page, name) => { if (process.env.SHOT) { await page.waitForTimeout(250); await page.screenshot({ path: `${process.env.SHOT}/${name}.png` }); } };
const act = (page, name) => page.locator(`[data-act="${name}"]`);
const FAMILY = { dress: 6, shirt: 15, trousers: 6, sweater: 10, shoes: 6 };

async function open(page, { motion = "reduce" } = {}) {
  await page.emulateMedia({ reducedMotion: motion });
  await page.route("**/js/viewer3d.js", async (route) => {
    const res = await route.fetch(), body = await res.text();
    await route.fulfill({ response: res, body: body.replace("this._bindPointer();", "window.__v = this; this._bindPointer();") });
  });
  const writes = [];
  page.on("request", (r) => { if (r.method() === "PATCH") writes.push(r.postDataJSON()); });
  await page.goto("/designer.html?category=wardrobe&step=2");
  await page.locator("#panel h1").waitFor();
  return writes;
}
async function ask(page, items) {
  await act(page, "pack-open").click();
  for (const [kind, n] of Object.entries(items)) await page.locator(`#pack-${kind}`).fill(String(n));
  await page.getByRole("button", { name: "להציע סידור" }).click();
}
const design = (page) => page.evaluate(() => JSON.stringify(window.__v.data.walls));
const drawn = (page) => page.evaluate(() => window.__v.packed.reduce((n, g) => n + g.children.length, 0));

test("הצעה, אישור וביטול: העיצוב משתנה רק אחרי אישור, וכל פריט מצויר פעם אחת", async ({ page }) => {
  const writes = await open(page), before = await design(page), price = await page.locator("#price .total").innerText();
  await ask(page, FAMILY);
  await expect(page.locator("#pack-title")).toBeFocused();
  await expect(page.locator(".pack-verdict")).toHaveText("הכול נכנס, ונשאר גם מקום פנוי.");
  await expect(page.locator("#pack-banner")).toBeVisible();
  expect(writes).toEqual([]);
  expect(await page.locator("#price .total").innerText()).toBe(price);
  expect(await design(page)).not.toBe(before);  // the picture shows the suggestion
  expect(await drawn(page)).toBe(43);
  await shot(page, "pack-offer");

  await act(page, "pack-apply").click();
  await expect(page.locator("#pack-title")).toHaveText("הארון סודר");
  expect(writes.length).toBe(1);  // one request, so never half an arrangement
  await expect(page.locator("#pack-banner")).toBeHidden();
  await expect(page.locator(".issue-card")).toHaveCount(0);
  expect(await drawn(page)).toBe(43);
  await shot(page, "pack-applied");

  await act(page, "pack-undo").click();
  await expect(act(page, "pack-undo")).toHaveCount(0);
  await expect(act(page, "pack-open")).toBeFocused();
  expect(await design(page)).toBe(before);
  expect(await page.locator("#price .total").innerText()).toBe(price);
});

test("כשאין מקום להכול זה נאמר במפורש", async ({ page }) => {
  await open(page);
  await ask(page, { dress: 60, sweater: 200, shoes: 200 });
  await expect(page.locator(".pack-verdict")).toContainText("לא מצאנו מקום להכול. נשארו בחוץ:");
  await expect(page.locator(".pack-verdict")).toContainText(/\d+ זוגות נעליים/);
  await shot(page, "pack-partial");
});

test("לא תודה, מעבר שלב ושמירת תמונה מחזירים את העיצוב האמיתי בלי לכתוב", async ({ page }) => {
  const writes = await open(page), before = await design(page);
  await ask(page, FAMILY);
  await act(page, "pack-cancel").click();
  await expect(act(page, "pack-open")).toBeFocused();
  expect(await design(page)).toBe(before);
  await ask(page, FAMILY);
  await act(page, "next").click();
  await expect(page.locator("#panel h1")).toHaveText("חוץ");
  expect(await design(page)).toBe(before);
  await act(page, "prev").click();
  await ask(page, FAMILY);
  const file = page.waitForEvent("download");
  await openTools(page);
  await page.locator("#photo-btn").click();
  await file;
  expect(await design(page)).toBe(before);
  expect(writes).toEqual([]);
});

test("עריכה ידנית אחרי הסידור מסיימת אותו, ותמונת השיתוף לא מראה את הבגדים של הלקוח", async ({ page }) => {
  await open(page);
  await ask(page, FAMILY);
  await act(page, "pack-apply").click();
  await expect(act(page, "pack-undo")).toBeVisible();
  const r = await page.evaluate(() => {
    const v = window.__v, private_ = v.snapshot(300, 300).toDataURL(), back = v.packed.length, [data, c, state] = v.last;
    v.update(data, c, { ...state, contents: null });
    const plain = v.snapshot(300, 300).toDataURL();
    v.update(data, c, state);
    return { same: private_ === plain, back };
  });
  expect(r.same).toBe(true);
  expect(r.back).toBeGreaterThan(0);
  await page.locator('[data-act="cell"]').first().click();
  await page.locator('[data-act="count"][data-field="shelves"][data-delta="1"]').click();
  await expect(act(page, "pack-undo")).toHaveCount(0);
  expect(await drawn(page)).toBe(0);
});

const CELLS = "**/api/v1/configurations/*/cells";
const failing = (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"תקלה זמנית"}' });

test("החלה או ביטול שנכשלו: שום דבר לא השתנה, אין הודעת הצלחה, ואפשר לנסות שוב", async ({ page }) => {
  await open(page);
  const before = await design(page);
  await ask(page, FAMILY);
  await page.route(CELLS, failing);
  await act(page, "pack-apply").click();
  await expect(page.locator(".toast").first()).toHaveText("תקלה זמנית");
  await expect(page.locator("#pack-banner")).toBeVisible();
  await expect(page.locator("#pack-title")).toBeFocused();
  await page.unroute(CELLS);
  await act(page, "pack-apply").click();
  await expect(act(page, "pack-undo")).toBeEnabled();
  const packed = await design(page);
  await page.route(CELLS, failing);
  await act(page, "pack-undo").click();
  await expect(page.locator("#pack-title")).toBeFocused();
  await expect(act(page, "pack-undo")).toBeEnabled();
  await expect(page.locator(".toast", { hasText: "החלוקה הקודמת חזרה" })).toHaveCount(0);
  expect(await design(page)).toBe(packed);
  await page.unroute(CELLS);
  await act(page, "pack-undo").click();
  await expect(act(page, "pack-undo")).toHaveCount(0);
  expect(await design(page)).toBe(before);
});

test("השינוי נשמר אבל התשובה אבדה: המסך מראה את מה שבאמת קרה", async ({ page }) => {
  await open(page);
  const before = await design(page);
  await ask(page, FAMILY);
  await page.route(CELLS, async (route) => { await route.fetch(); await route.abort(); });
  await act(page, "pack-apply").click();
  await expect(act(page, "pack-undo")).toBeEnabled();
  await page.unroute(CELLS);
  await act(page, "pack-undo").click();
  await expect(act(page, "pack-undo")).toHaveCount(0);
  expect(await design(page)).toBe(before);
});

test("הרשת נפלה לגמרי: הכפתורים חוזרים לעבוד", async ({ page }) => {
  await open(page);
  await ask(page, FAMILY);
  await page.route("**/api/v1/configurations/**", (route) => route.abort());
  await act(page, "pack-apply").click();
  await expect(page.locator(".toast").first()).toBeVisible();
  await expect(act(page, "pack-apply")).toBeEnabled();
  await page.unroute("**/api/v1/configurations/**");
  await act(page, "pack-apply").click();
  await expect(act(page, "pack-undo")).toBeEnabled();
});

test("עריכה ממקום אחר לפני האישור: לא מחילים על עיצוב אחר", async ({ page }) => {
  await open(page);
  await ask(page, FAMILY);
  await page.evaluate(async () => {
    const { api } = await import("./js/api.js"), id = new URLSearchParams(location.search).get("id");
    await api(`/configurations/${id}`, { method: "PATCH", configId: id, body: { expected_version: 1, op: "set_appearance", args: { material: "walnut" } } });
  });
  await act(page, "pack-apply").click();
  await expect(page.locator(".toast").first()).toContainText("העיצוב השתנה בינתיים");
  await expect(page.locator("#pack-banner")).toBeHidden();
  await expect(act(page, "pack-undo")).toHaveCount(0);
});

test("בזמן ההחלה הכפתורים נחים, ואי אפשר לסרב באמצע", async ({ page }) => {
  const writes = await open(page);
  await ask(page, FAMILY);
  await page.route(CELLS, async (route) => { await new Promise((r) => setTimeout(r, 500)); await route.continue(); });
  await act(page, "pack-apply").click();
  await expect(act(page, "pack-cancel")).toBeDisabled();
  await expect(act(page, "pack-apply")).toBeDisabled();
  await page.locator('#stepper [data-step="3"]').click();
  await expect(act(page, "pack-undo")).toBeEnabled();
  expect(writes.length).toBe(1);
});

test("הצעה שמגיעה אחרי שעברו שלב לא קופצת, והכפתור נח בזמן החישוב", async ({ page }) => {
  await open(page);
  await page.route("**/packing", async (route) => { await new Promise((r) => setTimeout(r, 500)); await route.continue(); });
  const answer = page.waitForResponse("**/packing");
  await ask(page, FAMILY);
  await expect(act(page, "pack-open")).toBeDisabled();
  await act(page, "next").click();
  await answer;
  await page.waitForTimeout(200);
  await expect(page.locator("#panel h1")).toHaveText("חוץ");
  await expect(page.locator("#pack-banner")).toBeHidden();
});

test("חדר ארונות עם שני קירות: גם שם הכול מצויר פעם אחת", async ({ page }) => {
  await open(page);
  await page.goto("/designer.html?category=walkin&step=2");
  await page.locator("#panel h1").waitFor();
  await ask(page, FAMILY);
  await expect(page.locator(".pack-list li").first()).toContainText("קיר 1, תא 1");
  await act(page, "pack-apply").click();
  await expect(act(page, "pack-undo")).toBeEnabled();
  expect(await drawn(page)).toBe(43);
});

test("הטופס: ערכים שגויים נעצרים, הכפתורים סופרים, והרשימה לא נשמרת בדפדפן", async ({ page }) => {
  await open(page);
  await act(page, "pack-open").click();
  await page.getByRole("button", { name: "להציע סידור" }).click();
  await expect(page.locator(".case-err")).toHaveText("ספרו לנו על פריט אחד לפחות");
  await page.locator("#pack-shoes").fill("201");
  await page.keyboard.press("Enter");
  await expect(page.locator(".case-err")).toContainText("בין 0 ל־200");
  await expect(page.locator("#pack-shoes")).toBeFocused();
  await page.locator("#pack-shoes").fill("1");
  await page.getByRole("button", { name: "עוד נעליים (זוגות)" }).click();
  await expect(page.locator("#pack-shoes")).toHaveValue("2");
  await expect(page.locator('#stepper [aria-current="step"]')).toContainText("פנים");
  await page.locator("#pack-dress").focus();
  await page.locator("#pack-shoes").focus();
  await page.locator("#pack-shoes").click();  // a click on a field that is already selected
  await page.keyboard.type("60");  // replaces the 2, never 260
  await expect(page.locator("#pack-shoes")).toHaveValue("60");
  await page.keyboard.press("Escape");
  await expect(page.locator(".modal")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/shoes|pack/);
});

for (const colorScheme of ["light", "dark"]) {
  test(`axe ומקלדת בלבד, ${colorScheme}`, async ({ page }) => {
    await open(page);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await act(page, "pack-open").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#pack-dress")).toBeFocused();
    await page.keyboard.type("3");
    expect(await axeViolations(page)).toEqual([]);
    await shot(page, `pack-form-${colorScheme}`);
    await page.keyboard.press("Enter");
    await expect(page.locator("#pack-title")).toBeFocused();
    await expect(page.locator("#sr-live")).toContainText("הצעה, עוד לא הוחלה");
    expect(await axeViolations(page)).toEqual([]);
    await page.keyboard.press("Tab");
    await expect(act(page, "pack-apply")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#pack-title")).toBeFocused();
    await expect(page.locator("#pack-title")).toHaveText("הארון סודר");
    expect(await axeViolations(page)).toEqual([]);
    await shot(page, `pack-axe-${colorScheme}`);
  });
}

test("הבגדים עפים מהמזוודה ונוחתים, ובלי קסם או תנועה הם פשוט במקום", async ({ page }) => {
  await open(page, { motion: "no-preference" });
  await ask(page, FAMILY);
  await expect(page.locator("#pack-title")).toBeFocused();
  const places = () => page.evaluate(() => window.__v.packed.flatMap((g) => g.children.map((o) => o.position.toArray().map((x) => x.toFixed(4)).join())).join("|"));
  const home = await places();
  await act(page, "pack-apply").click();
  await expect.poll(() => page.evaluate(() => !!window.__v.flight)).toBe(true);
  await expect.poll(() => page.evaluate(() => !!window.__v.flight), { timeout: 9000 }).toBe(false);
  expect(await places()).toBe(home);
  await act(page, "pack-undo").click();
  await expect(act(page, "pack-undo")).toHaveCount(0);
  await openTools(page);
  await page.locator("#spark-btn").click();
  await ask(page, FAMILY);
  await act(page, "pack-apply").click();
  await expect(page.locator("#pack-title")).toHaveText("הארון סודר");
  expect(await page.evaluate(() => !!window.__v.flight)).toBe(false);
  await openTools(page);
  await page.locator("#spark-btn").click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await act(page, "pack-undo").click();
  await expect(act(page, "pack-undo")).toHaveCount(0);
  await ask(page, FAMILY);
  await act(page, "pack-apply").click();
  await expect(page.locator("#pack-title")).toHaveText("הארון סודר");
  expect(await page.evaluate(() => !!window.__v.flight)).toBe(false);
});
