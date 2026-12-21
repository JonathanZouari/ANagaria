import { API, expect, test } from "./fixtures.js";
import { expectAccessible } from "./a11y.js";

const STATUSES = ["SUBMITTED", "REVISION_PENDING_CUSTOMER", "PAYMENT_PENDING", "PAID"];
const col = (page, status) => page.locator(`.board-col[data-status="${status}"]`);

async function expectCounts(page, counts) {
  for (const [i, s] of STATUSES.entries()) {
    await expect(col(page, s).locator("h2 .badge")).toHaveText(`${counts[i]} הזמנות`);
    await expect(col(page, s).locator(".order-card")).toHaveCount(counts[i]);
  }
}

// Three real orders (two submitted, one approved), shown as the only ones, on known dates.
async function openBoard(page, request, query = "") {
  const post = async (path, data, token) => {
    const r = await request.post(`${API}/api/v1${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    expect(r.ok(), path).toBe(true);
    return r.json();
  };
  const admin = await post("/auth/login", { email: "admin@example.com", password: "admin-pass-123" });
  const user = await post("/auth/register", { name: "דנה <b>כהן</b>", email: `board${Date.now()}@example.com`, phone: "050-1234567", password: "secret-pass" });
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const conf = await post("/configurations", { category: "wardrobe" }, user.token);
    await post(`/configurations/${conf.id}/save`, {}, user.token);
    ids.push((await post(`/configurations/${conf.id}/submit`, {}, user.token)).id);
  }
  await post(`/admin/orders/${ids[2]}/review`, { notes: "" }, admin.token);
  const dates = ["2026-11-01T10:00:00", "2026-11-15T10:00:00", "2026-11-15T10:00:00"];
  await page.route(/\/admin\/orders(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const list = (await response.json()).filter((o) => ids.includes(o.id)).map((o) => ({ ...o, created_at: dates[ids.indexOf(o.id)] }));
    await route.fulfill({ response, json: list });
  });
  await page.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", JSON.stringify(u)); }, [admin.token, admin.user]);
  await page.goto(`/admin.html${query}`);
  return ids;
}

test("board is the default and counts every status, also zero", async ({ page, request }) => {
  const [first] = await openBoard(page, request);
  await expectCounts(page, [2, 0, 1, 0]);
  await expect(col(page, "SUBMITTED").locator("h2")).toContainText("בבדיקת הנגר");
  const card = page.locator(`.order-card[href="admin.html?order=${first}"]`);
  await expect(card).toContainText(`הזמנה ${first}`);
  await expect(card).toContainText("דנה <b>כהן</b>");
  await expect(card.locator(".price")).toHaveText(/₪[\d,]+/);
  await expect(card.locator("time")).toHaveText("1.11.2026");
});

test("date filter updates the counts and can be cleared", async ({ page, request }) => {
  await openBoard(page, request);
  await page.getByLabel("מתאריך").fill("2026-11-02");
  await expectCounts(page, [1, 0, 1, 0]);
  await page.getByLabel("עד תאריך").fill("2026-11-14");
  await expectCounts(page, [0, 0, 0, 0]);
  await page.getByLabel("עד תאריך").fill("2026-11-01");
  await expect(page.locator("#range-err")).toBeVisible();
  await page.getByRole("button", { name: "ניקוי סינון" }).click();
  await expectCounts(page, [2, 0, 1, 0]);
  await expect(page.locator("#range-err")).toBeHidden();
  await expect(page.getByLabel("מתאריך")).toHaveValue("");
});

test("a card opens the order, and going back keeps the filter, which can still be cleared", async ({ page, request }) => {
  const ids = await openBoard(page, request);
  await page.getByLabel("מתאריך").fill("2026-11-02");
  await page.locator(`.order-card[href="admin.html?order=${ids[1]}"]`).click();
  await expect(page.getByRole("heading", { name: `הזמנה ${ids[1]}` })).toBeVisible();
  await expect(page.locator("[data-approve]")).toBeVisible();
  await page.goBack();
  await expectCounts(page, [1, 0, 1, 0]);
  await page.getByRole("button", { name: "ניקוי סינון" }).click();
  await expectCounts(page, [2, 0, 1, 0]);
});

test("switching to the table and back", async ({ page, request }) => {
  await openBoard(page, request);
  await page.getByRole("link", { name: "תצוגת טבלה" }).click();
  await expect(page.locator("table.spec tr")).toHaveCount(4);
  await page.locator("#view .chips").getByRole("link", { name: "ממתין לתשלום" }).click();
  await expect(page.locator("table.spec tr")).toHaveCount(2);
  await page.getByRole("link", { name: "תצוגת לוח" }).click();
  await expectCounts(page, [2, 0, 1, 0]);
});

for (const colorScheme of ["light", "dark"]) {
  test(`board has no axe violations and fits a phone (${colorScheme})`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme });
    await openBoard(page, request);
    await expectCounts(page, [2, 0, 1, 0]);
    await expectAccessible(page, { exclude: ["#tabs"] });  // the admin tabs are task 19
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}
