// Wood and light baked in Blender (design/blender/wood.py): the files exist, stay small, load in the designer,
// and the designer still works without them.
const { test, expect } = require("./fixtures");

const FILES = { "wood-grain.jpg": 200, "wood-normal.jpg": 80, "wood-rough.jpg": 60, "studio-env.jpg": 60, "floor-shadow.png": 60 };  // KB

test("קובצי Blender קיימים ונשארים בתקציב", async ({ request }) => {
  let total = 0;
  for (const [name, kb] of Object.entries(FILES)) {
    const res = await request.get(`/img/${name}`);
    expect(res.status(), name).toBe(200);
    const size = (await res.body()).length;
    expect(size, name).toBeLessThanOrEqual(kb * 1024);
    total += size;
  }
  expect(total).toBeLessThanOrEqual(400 * 1024);
});

test("המעצב טוען את העץ והתאורה מ-Blender, בלי שגיאות", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const loaded = Object.keys(FILES).map((name) => page.waitForResponse((r) => r.url().endsWith(`/img/${name}`) && r.ok()));
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await Promise.all(loaded);
  await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="next"]').click();
  for (const code of ["walnut", "white"]) await page.locator(`[data-act="material"][data-v="${code}"]`).click();
  await page.getByRole("button", { name: "קווים ומידות" }).click();
  await page.getByRole("button", { name: "עץ", exact: true }).click();
  expect(errors).toEqual([]);
});

test("בלי קובצי Blender המעצב ממשיך לעבוד עם העץ הקודם", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/\/img\/(wood-|studio-env|floor-shadow)/, (route) => route.abort());
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await page.locator('[data-act="next"]').click();
  await expect(page.locator("#panel h1")).toHaveText("פנים");
  await expect(page.locator(".stage canvas")).toBeVisible();
  expect(errors).toEqual([]);
});
