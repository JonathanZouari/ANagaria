import { API, expect, test } from "./fixtures.js";
import { expectAccessible } from "./a11y.js";

test("home has no axe violations", async ({ page }) => {
  await page.goto("/index.html");
  await expectAccessible(page);
});

test("catalog has no axe violations", async ({ page }) => {
  await page.goto("/catalog.html");
  await page.locator(".card, .empty, .alert").first().waitFor();
  await expectAccessible(page);
});

test("statement page has no axe violations and the form submits", async ({ page }) => {
  await page.goto("/accessibility.html");
  await expectAccessible(page);
  await page.locator('#a11y-form button[type="submit"]').click();
  await expect(page.locator("#r-name")).toBeFocused();
  await page.locator("#r-name").fill("דנה כהן");
  await page.locator("#r-contact").fill("dana@example.com");
  await page.locator("#r-message").fill("המחיר לא מוקרא בקורא המסך");
  await page.locator('#a11y-form button[type="submit"]').click();
  await expect(page.locator("#a11y-live")).toContainText("התקבלה");
  await expect(page.locator("#r-name")).toHaveValue("");
});

test("admin sees accessibility requests", async ({ page, request }) => {
  await request.post(`${API}/api/v1/accessibility/requests`,
    { data: { name: "בודק", contact: "tester@example.com", message: "בדיקת לשונית הניהול" } });
  const login = await (await request.post(`${API}/api/v1/auth/login`,
    { data: { email: "admin@example.com", password: "admin-pass-123" } })).json();
  await page.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", JSON.stringify(u)); }, [login.token, login.user]);
  await page.goto("/admin.html?tab=a11y");
  await expect(page.locator("#view")).toContainText("בדיקת לשונית הניהול");
});

// A registered customer with a saved design and an order waiting for payment.
async function customerWithOrder(request) {
  const n = Date.now();
  const reg = await (await request.post(`${API}/api/v1/auth/register`,
    { data: { name: "לקוחה", email: `c${n}@example.com`, phone: "050-1234567", password: "secret-pass" } })).json();
  const h = { Authorization: `Bearer ${reg.token}` };
  const conf = await (await request.post(`${API}/api/v1/configurations`, { data: { category: "wardrobe" }, headers: h })).json();
  await request.post(`${API}/api/v1/configurations/${conf.id}/save`, { headers: h });
  const order = await (await request.post(`${API}/api/v1/configurations/${conf.id}/submit`, { headers: h })).json();
  const admin = await (await request.post(`${API}/api/v1/auth/login`, { data: { email: "admin@example.com", password: "admin-pass-123" } })).json();
  const r = await request.post(`${API}/api/v1/admin/orders/${order.id}/review`, { data: { notes: "" }, headers: { Authorization: `Bearer ${admin.token}` } });
  expect(r.ok()).toBe(true);
  return reg;
}

const signIn = (page, reg) => page.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", JSON.stringify(u)); }, [reg.token, reg.user]);

test("account page has no axe violations", async ({ page, request }) => {
  await signIn(page, await customerWithOrder(request));
  await page.goto("/account.html");
  await expect(page.locator("main")).toContainText("ממתין");
  await expectAccessible(page);
});

for (const path of ["/index.html", "/catalog.html", "/account.html", "/accessibility.html"]) {
  test(`reflow at 320px: ${path}`, async ({ page, request }) => {
    if (path === "/account.html") await signIn(page, await customerWithOrder(request));
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path);
    await page.locator("main h1, main h2").first().waitFor();
    const wide = await page.evaluate(() => [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)
      .slice(0, 5).map((el) => `${el.tagName}.${el.className}`));
    expect(wide).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}
