import { expect, test } from "./fixtures.js";
import { expectAccessible } from "./a11y.js";

const open = async (page, category = "wardrobe") => {
  await page.goto(`/designer.html?category=${category}`);
  await expect(page.locator("#design-desc .desc-cells button").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__viewer.doorT)).toBe(1);
};
const build = (page) => page.getByRole("button", { name: "איך זה נבנה", exact: true });
const skip = (page) => page.getByRole("button", { name: "דלג", exact: true });
const running = (page) => page.evaluate(() => Boolean(window.__viewer.assembly));

// Every object in the scene: which it is, where it is, whether it shows, and with which material.
const scene = (page) => page.evaluate(() => {
  const out = [];
  window.__viewer.root.traverse((o) => out.push([o.uuid, o.visible, o.position.toArray(), o.quaternion.toArray(), o.material?.uuid ?? null]));
  return out;
});

test("parts arrive in order, in 2 to 4 seconds, and end exactly where they were", async ({ page }) => {
  await open(page);
  const before = await scene(page), price = await page.locator("#price .total").textContent();
  const writes = [], errors = [];
  page.on("request", (r) => { if (["POST", "PATCH", "PUT"].includes(r.method())) writes.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(skip(page)).toBeHidden();
  const seen = page.evaluate(async () => {  // which kinds have started, frame by frame
    const v = window.__viewer, order = [], frame = () => new Promise(requestAnimationFrame);
    while (!v.assembly) await frame();
    const t0 = performance.now();
    let moved = false, faded = false;
    while (v.assembly) {
      for (const p of v.assembly.parts) {
        if (p.objs[0].visible && !order.includes(p.kind)) order.push(p.kind);
        if (p.objs[0].visible && p.objs[0].position[p.axis] !== p.home[0]) moved = true;
        if (p.fades) faded = true;
      }
      await frame();
    }
    return { order, moved, faded, seconds: (performance.now() - t0) / 1000 };
  });
  await build(page).focus();
  await page.keyboard.press("Enter");
  await expect(skip(page)).toBeFocused();
  await expect(build(page)).toBeDisabled();
  const result = await seen;
  expect(result.order).toEqual(["body", "partition", "shelf", "drawer", "door"]);
  expect(result).toMatchObject({ moved: true, faded: true });
  expect(result.seconds).toBeGreaterThan(1.9);
  expect(result.seconds).toBeLessThan(4.1);
  await expect(skip(page)).toBeHidden();
  await expect(build(page)).toBeFocused();
  expect(await scene(page)).toEqual(before);
  await expect(page.locator("#price .total")).toHaveText(price);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test("skip finishes at once, and replay adds nothing", async ({ page }) => {
  await open(page);
  await page.locator("#clothes-btn").click();
  await page.getByRole("button", { name: "תאורה", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__viewer.lightT)).toBe(1);
  const before = await scene(page);
  const geometries = () => page.evaluate(() => window.__viewer.renderer.info.memory.geometries);
  const memory = await geometries();
  for (let i = 0; i < 3; i++) {
    await build(page).click();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__viewer.assemble())).toBe(false);  // one at a time
    if (i === 0) await expectAccessible(page);
    await skip(page).click();
    expect(await running(page)).toBe(false);
    expect(await scene(page)).toEqual(before);
    await expect(skip(page)).toBeHidden();
  }
  expect(await geometries()).toBe(memory);
});

test("changing the design cancels the assembly and shows the new cabinet", async ({ page }) => {
  await open(page);
  await build(page).click();
  await page.locator("#w0").fill("300");
  await page.locator("#w0").press("Tab");
  await expect(page.locator("#design-summary")).toContainText("ברוחב 300");
  expect(await running(page)).toBe(false);
  await expect(skip(page)).toBeHidden();
  const parts = await page.evaluate(() => {
    const solid = [];
    window.__viewer.root.traverse((o) => { if (o.userData.solid) solid.push(o.visible && !o.material.transparent); });
    return solid;
  });
  expect(parts.length).toBeGreaterThan(0);
  expect(parts.every(Boolean)).toBe(true);
});

test("an open walk-in has no door step, and the drawing view has no assembly", async ({ page }) => {
  await open(page, "walkin");
  await build(page).click();
  expect(await page.evaluate(() => window.__viewer.assembly.steps)).not.toContain("door");
  await page.locator('[data-mode="lines"]').click();
  expect(await running(page)).toBe(false);
  await expect(build(page)).toBeDisabled();
});

test("reduced motion: parts appear in place, without moving or fading", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const before = await scene(page);
  await build(page).click();
  const still = await page.evaluate(async () => {
    const v = window.__viewer;
    let ok = true, frames = 0;
    while (v.assembly) {
      ok &&= v.assembly.parts.every((p) => !p.fades && p.objs.every((o, i) => o.position[p.axis] === p.home[i]));
      frames++;
      await new Promise(requestAnimationFrame);
    }
    return ok && frames > 10;
  });
  expect(still).toBe(true);
  expect(await scene(page)).toEqual(before);
});

test("sliding doors come back exactly, open or closed", async ({ page }) => {
  await open(page);
  for (let i = 0; i < 2; i++) await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="doors"][data-v="sliding"]').click();
  await expect(page.locator("#design-summary")).toContainText("דלתות הזזה");
  for (const target of [1, 0]) {
    await expect.poll(() => page.evaluate(() => window.__viewer.doorT)).toBe(target);
    const before = await scene(page);
    await build(page).click();
    await page.evaluate(() => window.__viewer._stepAssembly(3.2));  // the doors are on their way in
    await skip(page).click();
    expect(await scene(page)).toEqual(before);
    if (target) await page.locator("#doors-btn").click();
  }
});
