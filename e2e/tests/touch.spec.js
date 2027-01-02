// Task 22: one door or drawer at a time, wood sounds made in code, and a little magic.
const { test, expect, axeViolations, openTools } = require("./fixtures");

const live = (page) => page.locator("#sr-live");
const peek = (page, name) => page.locator(".peek").getByRole("button", { name });
const cell = (page, n) => page.locator(`[data-act="cell"][data-cell="${n - 1}"]`).first();
const shot = async (page, name) => { if (process.env.SHOT) { await page.waitForTimeout(250); await page.screenshot({ path: `${process.env.SHOT}/${name}.png` }); } };

/** Open the designer. window.__v is the page's viewer and window.__heard counts the sound sources that were started. */
async function open(page, { category = "wardrobe", motion = "reduce" } = {}) {
  await page.emulateMedia({ reducedMotion: motion });
  await page.route("**/js/viewer3d.js", async (route) => {
    const res = await route.fetch(), body = await res.text();
    await route.fulfill({ response: res, body: body.replace("this._bindPointer();", "window.__v = this; this._bindPointer();") });
  });
  await page.addInitScript(() => {
    window.__heard = 0;
    const start = AudioScheduledSourceNode.prototype.start, own = AudioBufferSourceNode.prototype.start;
    AudioScheduledSourceNode.prototype.start = function (...a) { window.__heard++; return start.apply(this, a); };
    AudioBufferSourceNode.prototype.start = function (...a) { window.__heard++; return own.apply(this, a); };
  });
  await page.goto(`/designer.html?category=${category}&step=2`);
  await page.locator("#panel h1").waitFor();
}
/** Where a door or drawer is on the screen: a point on it that nothing covers. */
const spot = (page, key) => page.evaluate(async (k) => {
  const { Raycaster, Vector2, Box3, Vector3 } = await import("three");
  const v = window.__v, mover = v.movers.find((m) => m.key === k), box = new Box3().setFromObject(mover.obj), ray = new Raycaster();
  const r = v.renderer.domElement.getBoundingClientRect();
  for (const fx of [0.5, 0.25, 0.75, 0.1, 0.9]) for (const fy of [0.5, 0.3, 0.7, 0.15]) {
    const p = new Vector3().lerpVectors(box.min, box.max, 0.5).setX(box.min.x + (box.max.x - box.min.x) * fx).setY(box.min.y + (box.max.y - box.min.y) * fy).setZ(box.max.z).project(v.camera);
    const x = r.left + ((p.x + 1) / 2) * r.width, y = r.top + ((1 - p.y) / 2) * r.height;
    ray.setFromCamera(new Vector2(p.x, p.y), v.camera);
    const part = v._partAt(ray)?.part;
    if (part && [part.kind, part.wall, part.cell, part.index].filter((q) => q !== undefined).join(":") === k && document.elementFromPoint(x, y) === v.renderer.domElement) return { x, y };
  }
  return null;
}, key);
const state = (page) => page.evaluate(() => ({ doors: window.__v.open.doors, drawers: [...window.__v.open.drawers] }));

test("לחיצה על דלת או מגירה פותחת רק אותה, והתא נבחר כמו תמיד", async ({ page }) => {
  const writes = [];
  page.on("request", (r) => { if (r.method() === "PATCH") writes.push(r.url()); });
  await open(page);
  const price = await page.locator("#price").innerText();
  await page.locator("#doors-btn").click();
  expect((await state(page)).doors).toEqual([[0, 0, 0]]);
  const door = await spot(page, "door:0:1");
  await page.mouse.click(door.x, door.y);
  expect((await state(page)).doors).toEqual([[0, 1, 0]]);
  await expect(cell(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(live(page)).toHaveText("הדלת של תא 2 נפתחה");
  const drawer = await spot(page, "drawer:0:1:1");
  await page.mouse.click(drawer.x, drawer.y);
  expect((await state(page)).drawers).toEqual(["drawer:0:1:1"]);
  await shot(page, "touch-drawer");
  await page.locator("#light-btn").click();  // a redraw keeps what is open
  expect(await state(page)).toEqual({ doors: [[0, 1, 0]], drawers: ["drawer:0:1:1"] });
  await page.locator("#light-btn").click();
  await cell(page, 1).click();
  await expect(cell(page, 1)).toHaveAttribute("aria-pressed", "true");
  expect(writes).toEqual([]);
  expect(await page.locator("#price").innerText()).toBe(price);
});

test("לחיצה על תא פתוח בוחרת אותו ולא מזיזה כלום", async ({ page }) => {
  await open(page);
  const before = await state(page);
  const at = await page.evaluate(async () => {
    const { Raycaster, Vector2 } = await import("three");
    const v = window.__v, r = v.renderer.domElement.getBoundingClientRect(), ray = new Raycaster();
    for (let y = -0.6; y < 0.6; y += 0.05) for (let x = -0.6; x < 0.6; x += 0.05) {  // a point inside cell 2 that no open door covers
      ray.setFromCamera(new Vector2(x, y), v.camera);
      if (!v._partAt(ray) && ray.intersectObjects(v.hits, false)[0]?.object.userData.cell.cell === 1) return { x: r.left + ((x + 1) / 2) * r.width, y: r.top + ((1 - y) / 2) * r.height };
    }
  });
  await page.mouse.click(at.x, at.y);
  await expect(cell(page, 2)).toHaveAttribute("aria-pressed", "true");
  expect(await state(page)).toEqual(before);
});

test("רק מהמקלדת: פתיחה וסגירה של דלת ומגירה, והפוקוס נשאר במקום", async ({ page }) => {
  await open(page);
  await page.locator("#doors-btn").focus();
  await page.keyboard.press("Enter");
  await cell(page, 2).focus();
  await page.keyboard.press("Enter");
  await peek(page, "פתיחת מגירה 1 (תחתונה)").focus();
  await page.keyboard.press("Enter");
  expect(await state(page)).toEqual({ doors: [[0, 1, 0]], drawers: ["drawer:0:1:0"] });
  await expect(peek(page, "סגירת מגירה 1 (תחתונה)")).toBeFocused();
  await expect(page.locator("#doors-btn")).toHaveText("סגירת דלתות");
  await peek(page, "סגירת הדלת").focus();
  await page.keyboard.press("Space");
  expect(await state(page)).toEqual({ doors: [[0, 0, 0]], drawers: [] });
  await expect(live(page)).toHaveText("הדלת של תא 2 נסגרה. מגירה אחת נסגרה בגללה");
  await expect(page.locator("#doors-btn")).toHaveText("פתיחת דלתות");
});

test("הצליל כבוי עד שמדליקים, גם אחרי טעינה מחדש, ואין קובצי שמע", async ({ page }) => {
  const media = [];
  page.on("request", (r) => { if (r.resourceType() === "media" || /\.(mp3|wav|ogg|m4a|aac)/.test(r.url())) media.push(r.url()); });
  await open(page);
  const heard = () => page.evaluate(() => window.__heard), sound = page.locator("#sound-btn");
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await cell(page, 2).click();
  await peek(page, /^פתיחת מגירה 1/).click();
  expect(await heard()).toBe(0);
  await openTools(page);
  await sound.focus();
  await page.keyboard.press("Enter");
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  const on = await heard();
  expect(on).toBeGreaterThan(0);
  await peek(page, /^סגירת מגירה 1/).click();
  expect(await heard()).toBeGreaterThan(on);
  await openTools(page);
  await sound.click();
  const off = await heard();
  await peek(page, /^פתיחת מגירה 1/).click();
  expect(await heard()).toBe(off);
  await openTools(page);
  await sound.click();
  await page.reload();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  expect(media).toEqual([]);
});

test("כל צליל נשמע, קצר ולא צורם", async ({ page }) => {
  await open(page);
  const bad = await page.evaluate(async () => {
    const { schedule, voices } = await import("/js/sounds.js"), out = [];
    for (const name of ["door-open", "door-close", "slide", "drawer-open", "drawer-close", "blocked", "whisper"]) {
      const ctx = new OfflineAudioContext(1, 44100 * 1.5, 44100);
      schedule(ctx, voices(name, 0.8), 0);
      const px = (await ctx.startRendering()).getChannelData(0), peak = px.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      const last = px.findLastIndex((x) => Math.abs(x) > 0.002) / 44100;
      if (peak < 0.03 || peak > 0.95 || last > 1.05) out.push(`${name}: peak ${peak}, ${last}s`);
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test("מגירה שלא יכולה להיפתח: הסבר במקום כפתור", async ({ page }) => {
  await open(page, { category: "walkin" });
  await page.locator('[data-step="1"]').click();
  await page.locator('[data-act="walls"][data-v="2"]').click();
  await page.locator('[data-step="2"]').click();
  await page.locator('[data-act="template"][data-v="drawers"]').click();
  await expect(page.locator('[data-act="cell"]').first()).toContainText("4 מגירות");
  await cell(page, 1).click();
  await expect(page.locator(".peek")).toContainText("ארון בקיר אחר חוסם אותן");
  await expect(peek(page, /מגירה/)).toHaveCount(0);
  await page.evaluate(() => window.__v.touch({ kind: "drawer", wall: 0, cell: 0, index: 0 }));
  await expect(page.locator(".toast")).toContainText("חוסם אותן");
  expect((await state(page)).drawers).toEqual([]);
  await shot(page, "touch-blocked");
});

test("המגירה הלוחשת: אחת לכל עיצוב, ונעלמת כשמכבים את הקסם", async ({ page }) => {
  await open(page);
  const key = await page.evaluate(() => window.__v.whisperKey), [, wall, c, index] = key.split(":").map(Number);
  await page.evaluate((p) => window.__v.touch(p), { kind: "drawer", wall, cell: c, index });
  await expect(page.locator(".toast")).toContainText("מצאתם את המגירה הלוחשת!");
  await shot(page, "touch-whisper");
  await openTools(page);
  await page.locator("#spark-btn").click();
  await expect(page.locator("#spark-btn")).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => window.__v.whisperKey)).toBeNull();
  await page.reload();
  await expect(page.locator("#spark-btn")).toHaveAttribute("aria-pressed", "false");
});

test("עם תנועה: הדלת נסגרת רק אחרי שהמגירה נכנסה, והניצוצות נעלמים", async ({ page }) => {
  await open(page, { motion: "no-preference" });
  const log = await page.evaluate(async () => {
    const v = window.__v, at = (k) => v.motion.get(k).value, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
    v.touch({ kind: "drawer", wall: 0, cell: 1, index: 0 });
    if (!v.sparks.bursts.length) out.push("no sparks");
    await wait(1200);
    if (at("drawer:0:1:0") !== 1) out.push("drawer did not open");
    v.touch({ kind: "door", wall: 0, index: 1 });
    for (let i = 0; i < 120 && at("door:0:1") > 0; i++) {
      await wait(20);
      if (at("door:0:1") < 1 && at("drawer:0:1:0") > 0) { out.push("the door met the drawer"); break; }
    }
    await wait(500);
    if (at("door:0:1") !== 0) out.push("door did not close");
    if (at("door:0:0") !== 1 || at("door:0:2") !== 1) out.push("other doors moved");
    if (v.sparks.bursts.length || v.sparks.group.children.length) out.push("sparks stayed");
    return out;
  });
  expect(log).toEqual([]);
});

test("תמונת השיתוף לא כוללת מגירות פתוחות או ניצוצות", async ({ page }) => {
  await open(page);
  const same = await page.evaluate(() => {
    const v = window.__v, still = () => v.snapshot(300, 300).toDataURL(), before = still();
    v.touch({ kind: "drawer", wall: 0, cell: 1, index: 0 });
    const during = still();
    return during === before && v.open.drawers.size === 1 && v.motion.get("drawer:0:1:0").value === 1;
  });
  expect(same).toBe(true);
});

test("לחיצה על דלת בוחרת את התא שלה; גרירה ולחצן ימני לא פותחים כלום", async ({ page }) => {
  await open(page);
  const before = await state(page), door = await spot(page, "door:0:2");
  await page.mouse.click(door.x, door.y, { button: "right" });
  await page.mouse.move(door.x, door.y);
  await page.mouse.down();
  await page.mouse.move(door.x + 40, door.y, { steps: 5 });
  await page.mouse.up();
  expect(await state(page)).toEqual(before);
  await openTools(page);
  await page.locator("#fit-btn").click();
  const again = await spot(page, "door:0:2");
  await page.mouse.click(again.x, again.y);
  expect((await state(page)).doors).toEqual([[1, 1, 0]]);
  await expect(cell(page, 3)).toHaveAttribute("aria-pressed", "true");
});

test("מגירה פתוחה לא עוברת דרך הדלתות הפתוחות של השכנים", async ({ page }) => {
  await open(page);
  const cuts = await page.evaluate(async () => {
    const { Box3, Vector3 } = await import("three"), v = window.__v, out = [];
    for (const cellAt of [1, 2]) {
      v.touch({ kind: "drawer", wall: 0, cell: cellAt, index: 0 });
      v.root.updateMatrixWorld(true);
      const drawer = new Box3().setFromObject(v.movers.find((m) => m.key === `drawer:0:${cellAt}:0`).obj.parent).expandByScalar(-0.001);
      for (const m of v.movers.filter((x) => x.kind === "door")) {
        m.obj.geometry.computeBoundingBox();
        const b = m.obj.geometry.boundingBox, p = new Vector3();
        let hit = false;
        for (let x = 0; x <= 1; x += 0.02) for (let y = 0; y <= 1; y += 0.01) for (const z of [0, 0.5, 1]) {
          hit ||= drawer.containsPoint(m.obj.localToWorld(p.set(b.min.x + (b.max.x - b.min.x) * x, b.min.y + (b.max.y - b.min.y) * y, b.min.z + (b.max.z - b.min.z) * z)));
        }
        if (hit) out.push(`${m.key} cuts the drawer of cell ${cellAt + 1}`);
      }
    }
    return out;
  });
  expect(cuts).toEqual([]);
});

test("בזמן ההרכבה: סגירת הדלתות עובדת, והכפתורים בפאנל אומרים את האמת", async ({ page }) => {
  await open(page, { motion: "no-preference" });
  await cell(page, 2).click();
  await peek(page, /^פתיחת מגירה 1/).click();
  await page.locator("#build-btn").click();
  await expect(peek(page, /^פתיחת מגירה 1/)).toBeVisible();
  await page.locator("#build-btn").click();  // skip
  expect(await state(page)).toEqual({ doors: [[1, 1, 1]], drawers: [] });
  await expect(peek(page, "סגירת הדלת")).toBeVisible();
  await page.locator("#build-btn").click();
  await page.locator("#doors-btn").click();
  expect((await state(page)).doors).toEqual([[0, 0, 0]]);
  await expect(page.locator("#doors-btn")).toHaveText("פתיחת דלתות");
  await expect(peek(page, "פתיחת הדלת")).toBeVisible();
});

test("שינוי אמיתי בעיצוב לא סוגר מגירה פתוחה, ובדלתות הזזה הדלת מחליקה", async ({ page }) => {
  await open(page);
  await cell(page, 2).click();
  await peek(page, /^פתיחת מגירה 1/).click();
  await page.locator('[data-step="3"]').click();
  await page.locator('[data-act="material"]').nth(1).click();
  await expect(page.locator('[data-act="material"]').nth(1)).toHaveAttribute("aria-pressed", "true");
  expect((await state(page)).drawers).toEqual(["drawer:0:1:0"]);
  await page.locator('[data-act="doors"][data-v="sliding"]').click();
  await expect(page.locator('[data-act="doors"][data-v="sliding"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("#doors-btn").click();
  expect((await state(page)).doors[0].every((x) => x === 0)).toBe(true);
  const at = await spot(page, "door:0:0");
  await page.mouse.click(at.x, at.y);
  expect((await state(page)).doors[0][0]).not.toBe(0);
});

test("Tab מגיע לכפתורי ההצצה, ובלי onTouch (עמוד השיתוף) לחיצה לא פותחת כלום", async ({ page }) => {
  await open(page);
  await cell(page, 3).focus();
  await page.keyboard.press("Enter");
  let reached = false;
  for (let i = 0; i < 20 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => document.activeElement.dataset.act === "peek");
  }
  expect(reached).toBe(true);
  const door = await spot(page, "door:0:1"), before = await state(page);
  await page.evaluate(() => { window.__v.onTouch = null; });
  await page.mouse.click(door.x, door.y);
  expect(await state(page)).toEqual(before);
});

test("במצב קווים אין מגירה לוחשת, ובמסך צר הכלים בשורה אחת", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const v = window.__v, [, wall, c, index] = v.whisperKey.split(":").map(Number), own = v.onTouch;
    v.setMode("lines");
    v.onTouch = (r) => { window.__result = r; own(r); };
    v.touch({ kind: "drawer", wall, cell: c, index });
  });
  expect(await page.evaluate(() => [window.__result.opened, window.__result.whisper])).toEqual([true, false]);
  await page.setViewportSize({ width: 375, height: 812 });
  const tools = await page.locator(".stage-top > .tools").boundingBox(), stage = await page.locator(".stage").boundingBox();
  expect(tools.height).toBeLessThan(80);
  expect(tools.width).toBeLessThanOrEqual(stage.width);
});

for (const colorScheme of ["light", "dark"]) {
  test(`axe: תא נבחר עם מגירה פתוחה (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await open(page);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await cell(page, 2).click();
    await peek(page, /^פתיחת מגירה 2/).click();
    await openTools(page);
    await page.locator("#sound-btn").click();
    await shot(page, `touch-axe-${colorScheme}`);
    expect(await axeViolations(page)).toEqual([]);
  });
}
