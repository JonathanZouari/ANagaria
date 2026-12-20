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
