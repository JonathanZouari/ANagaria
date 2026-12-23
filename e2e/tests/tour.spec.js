// Guided tours (frontend/js/tour.js): first visit, skip, keyboard, accessibility, server memory and feature tours.
const { test, expect, axeViolations, API } = require("./fixtures");

test.use({ tours: true });

const DESIGNER = "/designer.html?category=wardrobe";
const tour = (page) => page.locator(".tour-tip");

async function signUp(page) {
  const n = Date.now() + Math.random().toString(36).slice(2, 6);
  const res = await page.request.post(`${API}/api/v1/auth/register`, {
    data: { name: "לקוח הדרכה", email: `tour-${n}@example.com`, phone: "050-0000000", password: "secret-pass" } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  await page.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", u); }, [token, JSON.stringify(user)]);
  return token;
}

test("הסיור נפתח בכניסה הראשונה, עובר במקלדת, ולא חוזר", async ({ page }) => {
  await page.goto(DESIGNER);
  const dialog = page.getByRole("dialog", { name: "ארבעה שלבים" });
  await expect(dialog).toBeVisible();
  await expect(page.locator("#tour-count")).toHaveText("1 מתוך 6");
  await expect(tour(page).getByRole("button", { name: "הבא" })).toBeFocused();
  await expect(page.locator("#sr-live")).toContainText("ארבעה שלבים");

  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#tour-title")).toHaveText("רוצים לראות שוב?");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#tour-title")).toHaveText("שמירה");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");  // Tab stays inside the bubble
  await expect(page.locator(".tour-tip :focus")).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("button", { name: "סיום" }).press("Enter");
  await expect(tour(page)).toHaveCount(0);

  await page.reload();
  await page.locator("#panel h1").waitFor();
  await expect(tour(page)).toHaveCount(0);
  await page.getByRole("button", { name: "הדרכה" }).click();  // can be opened again on purpose
  await expect(page.getByRole("dialog", { name: "ארבעה שלבים" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "הדרכה" })).toBeFocused();
});

test("דילוג סוגר את הסיור לתמיד", async ({ page }) => {
  await page.goto("/catalog.html");
  await page.getByRole("button", { name: "דלג על ההדרכה" }).click();
  await expect(tour(page)).toHaveCount(0);
  await page.reload();
  await page.locator("#results > *").first().waitFor();
  await expect(tour(page)).toHaveCount(0);
});

test("axe: הסיור פתוח, בבית ובמעצב", async ({ page }) => {
  await page.goto("/index.html");
  await expect(tour(page)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.goto(DESIGNER);
  await expect(page.getByRole("dialog", { name: "ארבעה שלבים" })).toBeVisible();
  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);
});

test("משתמש מחובר לא רואה שוב את הסיור, גם בדפדפן אחר", async ({ page, browser }) => {
  const token = await signUp(page);
  await page.goto("/start.html");
  await page.getByRole("button", { name: "דלג על ההדרכה" }).click();
  await expect.poll(async () => (await (await page.request.get(`${API}/api/v1/tours/seen`,
    { headers: { Authorization: `Bearer ${token}` } })).json()).seen).toContain("start-1");

  const other = await browser.newContext();  // a fresh browser: nothing in localStorage
  const p2 = await other.newPage();
  await p2.route("**/js/env.js", (r) => r.fulfill({ contentType: "application/javascript", body: `window.APP_CONFIG = { apiUrl: "${API}" };` }));
  await p2.addInitScript((t) => localStorage.setItem("token", t), token);
  const asked = p2.waitForResponse((r) => r.url().endsWith("/tours/seen"));
  await p2.goto("/start.html");
  await asked;
  await expect(p2.locator(".tour-tip")).toHaveCount(0);
  await other.close();
});

test("סיור פיצ'ר חדש מוצג רק למי שכבר עבר את הסיור הכללי", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("tours", JSON.stringify({ seen: ["designer-1"] }));
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.goto(DESIGNER);
  await expect(page.getByRole("dialog", { name: "חדש: הגדרות נגישות" })).toBeVisible();
  await page.getByRole("button", { name: "סיום" }).click();
  await page.reload();
  await page.locator("#panel h1").waitFor();
  await expect(tour(page)).toHaveCount(0);
});
