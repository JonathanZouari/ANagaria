// "Surprise me" (task 28), against the real backend and its validation.
const { test, expect, axeViolations, API } = require("./fixtures");

const open = async (page) => { await page.goto("/designer.html?category=wardrobe"); await page.locator("#panel h1").waitFor(); };
const current = (page) => page.evaluate(async (api) => {
  const id = new URLSearchParams(location.search).get("id");
  return (await fetch(`${api}/api/v1/configurations/${id}`, { headers: { "X-Guest-Token": localStorage.getItem(`guest:${id}`) } })).json();
}, API);

test("כל הגרלה עוברת את בדיקות התקינות של השרת, בחדרים שונים", async ({ page }) => {
  await open(page);
  const bad = await page.evaluate(async (api) => {
    const { pickDesign, diffOps } = await import("./js/surprise.js");
    const call = async (path, method = "GET", body, token) => (await fetch(`${api}/api/v1${path}`, { method,
      headers: { "Content-Type": "application/json", ...(token ? { "X-Guest-Token": token } : {}) }, body: body && JSON.stringify(body) })).json();
    const options = await call("/catalog/options");
    const rooms = [["wardrobe", {}], ["wardrobe", { depth: 350 }], ["wardrobe", { height: 1800, width: 600 }], ["wardrobe", { height: 2800, width: 4000 }], ["walkin", {}]];
    const failures = [];
    for (const [category, dims] of rooms) {
      let view = await call("/configurations", "POST", { category });
      const token = view.guest_token, id = view.id;
      const change = async (op, args) => { view = await call(`/configurations/${id}`, "PATCH", { expected_version: view.version, op, args }, token); };
      if (category === "walkin") await change("set_category", { category, walls: 3 });
      if (Object.keys(dims).length) await change("set_dimensions", dims);
      for (let spin = 0; spin < 6; spin++) {
        for (const [op, args] of diffOps(view.data, pickDesign(view.data, options.constraints, options.materials))) await change(op, args);
        if (view.issues.length || !view.quote.available) failures.push({ category, dims, issues: view.issues.map((i) => i.message) });
      }
    }
    return failures;
  }, API);
  expect(bad).toEqual([]);
});

test("לחיצה מגרילה, שומרת על המידות, ואפשר לחזור לקודם", async ({ page }) => {
  await open(page);
  const before = (await current(page)).data;
  await page.locator("#surprise-btn").click();
  await expect(page.locator(".surprise-card")).toContainText("יצא לכם");
  const after = (await current(page)).data;
  expect(after.material).not.toBe(before.material);
  expect([after.height, after.depth, after.walls[0].width]).toEqual([before.height, before.depth, before.walls[0].width]);
  expect(await axeViolations(page)).toEqual([]);

  await page.getByRole("button", { name: "עוד סיבוב" }).click();  // no question about its own result
  await expect(page.locator(".surprise-card")).toContainText("יצא לכם");
  await page.getByRole("button", { name: "חזרה לקודם" }).click();
  await expect(page.locator(".surprise-card")).toHaveCount(0);
  expect((await current(page)).data).toEqual(before);
});

test("כשכבר יש עיצוב, שואלים לפני שמחליפים", async ({ page }) => {
  await open(page);
  await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="material"]').nth(1).click();
  await expect.poll(async () => (await current(page)).version).toBe(2);
  const mine = (await current(page)).data;
  await page.locator("#surprise-btn").click();
  await expect(page.getByRole("heading", { name: "להחליף את העיצוב?" })).toBeVisible();
  await page.getByRole("button", { name: "ביטול" }).click();
  expect((await current(page)).data).toEqual(mine);
});

test("בזמן ההגרלה אי אפשר לערוך, והמיקוד חוזר לכרטיס", async ({ page }) => {
  await open(page);
  await page.locator("#surprise-btn").click();
  await expect(page.locator("#panel")).toHaveAttribute("inert", "");
  await expect(page.locator(".surprise-card")).toContainText("יצא לכם");
  await expect(page.locator("#panel")).not.toHaveAttribute("inert", "");
  await expect(page.getByRole("button", { name: "עוד סיבוב" })).toBeFocused();
});
