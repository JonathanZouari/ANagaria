import { API, expect, test } from "./fixtures.js";
import { expectAccessible } from "./a11y.js";

const open = async (page, category = "wardrobe") => {
  await page.goto(`/designer.html?category=${category}`);
  await expect(page.locator("#design-desc .desc-cells button").first()).toBeVisible();
};
const live = (page) => page.locator("#a11y-live");

test("description summarises the design", async ({ page }) => {
  await open(page);
  await expect(page.locator("#design-summary")).toContainText("ארון ברוחב");
  await expect(page.locator(".stage")).toHaveAttribute("aria-describedby", "design-desc");
});

test("cells list selects cell by keyboard", async ({ page }) => {
  await open(page);
  const cells = page.locator("#design-desc .desc-cells button");
  await cells.first().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(cells.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cells.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('#stepper [aria-current="step"]')).toContainText("פנים");
});

test("walk-in: arrows stop at the end of a wall", async ({ page }) => {
  await open(page, "walkin");
  const firstWall = page.locator('#design-desc .desc-cells button[data-wall="0"]');
  await firstWall.last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(firstWall.last()).toBeFocused();
  await expect(live(page)).toContainText("סוף קיר 1");
  await page.keyboard.press("PageDown");
  await expect(page.locator('#design-desc .desc-cells button[data-wall="1"]').first()).toBeFocused();
});

test("change is announced", async ({ page }) => {
  await open(page);
  for (let i = 0; i < 2; i++) await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="material"][data-v="walnut"]').click();
  await expect(live(page)).toContainText("אגוז");
  await expect(page.locator("#design-summary")).toContainText("אגוז");
});

test("server error state is described", async ({ page }) => {
  await open(page);
  const before = await page.locator("#design-summary").textContent();
  let failed = false;
  await page.route("**/api/v1/configurations/*", async (route) => {
    if (route.request().method() === "PATCH" && !failed) {
      failed = true;
      return route.fulfill({ status: 409, contentType: "application/json",
        body: JSON.stringify({ code: "stale_version", message: "העיצוב השתנה בינתיים. טענו את הגרסה העדכנית." }) });
    }
    return route.continue();
  });
  for (let i = 0; i < 2; i++) await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="material"][data-v="walnut"]').click();
  await expect(live(page)).toContainText("העיצוב השתנה");
  await expect(page.locator("#design-summary")).toHaveText(before);
});

test("rotate buttons work without drag", async ({ page }) => {
  await open(page);
  const angle = () => page.evaluate(() => window.__viewer.controls.getAzimuthalAngle());
  const a = await angle();
  await page.getByRole("button", { name: "סיבוב ימינה" }).click();
  await expect.poll(angle).not.toBeCloseTo(a, 2);
  await page.getByRole("button", { name: "הגדלה" }).click();
});

test("designer steps have no axe violations", async ({ page }) => {
  await open(page);
  for (let step = 1; step <= 4; step++) {
    await expectAccessible(page, { exclude: ["canvas"] });
    if (step < 4) await page.locator('[data-act="next"]').click();
  }
});

// What the 3D scene holds right now: one decoration group per wall, apart from the cabinet.
const clothes = (page) => page.evaluate(() => {
  const v = window.__viewer, groups = [], stray = [];
  v.root.traverse((o) => {
    if (o.name === "sample-clothes") groups.push(o);
    if (o.isInstancedMesh && [v.itemGeo.shirt, v.itemGeo.towel, v.itemGeo.hook].includes(o.geometry) && o.parent.name !== "sample-clothes") stray.push(o);
  });
  const count = (geo) => groups.flatMap((g) => g.children).filter((m) => m.geometry === geo).reduce((n, m) => n + m.count, 0);
  return { groups: groups.length, visible: groups.every((g) => g.visible), stray: stray.length,
           shirts: count(v.itemGeo.shirt), hooks: count(v.itemGeo.hook), towels: count(v.itemGeo.towel) };
});

test("sample clothes are hidden until asked for, and change only the view", async ({ page }) => {
  await open(page);
  const btn = page.getByRole("button", { name: "בגדים לדוגמה", exact: true });
  const price = await page.locator("#price .total").textContent();
  const writes = [];
  page.on("request", (r) => { if (["POST", "PATCH", "PUT"].includes(r.method())) writes.push(r.url()); });
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  expect((await clothes(page)).visible).toBe(false);
  await page.evaluate(() => { window.__sameViewer = window.__viewer; });
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  const shown = await clothes(page);
  expect(shown).toMatchObject({ groups: 1, visible: true, stray: 0 });
  expect(shown.shirts).toBeGreaterThan(0);
  expect(shown.hooks).toBe(shown.shirts);
  expect(shown.towels).toBeGreaterThan(0);
  await expect(btn).toHaveCSS("background-color", "rgb(47, 93, 80)");  // the button's color transition has ended
  await expectAccessible(page);
  await page.locator('[data-mode="lines"]').click();
  await expect(btn).toBeDisabled();
  expect((await clothes(page)).visible).toBe(false);
  await page.locator('[data-mode="wood"]').click();
  expect((await clothes(page)).visible).toBe(true);
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  expect((await clothes(page)).visible).toBe(false);
  expect(await page.evaluate(() => window.__sameViewer === window.__viewer)).toBe(true);
  await expect(page.locator("#price .total")).toHaveText(price);
  expect(writes).toEqual([]);
});

test("sample clothes follow the design without duplicates or leaks", async ({ page }) => {
  await open(page);
  await page.locator("#clothes-btn").click();
  const before = await clothes(page);
  await page.locator("#w0").fill("400");
  await page.locator("#w0").press("Tab");
  await expect(page.locator("#design-summary")).toContainText("ברוחב 400");
  const wide = await clothes(page);
  expect(wide).toMatchObject({ groups: 1, visible: true, stray: 0 });
  expect(wide.shirts + wide.towels).toBeGreaterThan(before.shirts + before.towels);
  // Many rebuilds of the same design leave the scene and the GPU memory as they were.
  const { constraints } = await (await page.request.get(`${API}/api/v1/catalog/options`)).json();
  const memory = await page.evaluate(async (c) => {
    const v = window.__viewer;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await frame();
    const start = v.renderer.info.memory.geometries;
    for (let i = 0; i < 20; i++) { v.update(v.data, c); await frame(); }
    return [start, v.renderer.info.memory.geometries];
  }, constraints);
  expect(memory[1]).toBe(memory[0]);
  expect(await clothes(page)).toEqual(wide);
});

test("night lighting toggle changes only the view", async ({ page }) => {
  await open(page);
  const btn = page.getByRole("button", { name: "תאורה", exact: true });
  const price = await page.locator("#price .total").textContent();
  const writes = [], errors = [];
  page.on("request", (r) => { if (["POST", "PATCH", "PUT"].includes(r.method())) writes.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".stage")).toHaveClass(/night/);
  await expect(btn).toHaveCSS("color", "rgb(255, 255, 255)");  // the button's color transition has ended
  await expect(btn).toHaveCSS("background-color", "rgb(47, 93, 80)");
  await expectAccessible(page);
  await page.locator("#doors-btn").click();
  await page.locator('[data-mode="lines"]').click();
  await expect(btn).toBeDisabled();
  await expect(page.locator(".stage")).not.toHaveClass(/night/);
  await page.locator('[data-mode="wood"]').click();
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#price .total")).toHaveText(price);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
