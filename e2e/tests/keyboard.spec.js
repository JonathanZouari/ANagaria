// Keyboard and screen-reader behaviour that axe cannot check.
const { test, expect, API } = require("./fixtures");

test("קישור דילוג מעביר את הפוקוס לתוכן הראשי", async ({ page }) => {
  await page.goto("/index.html");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "דילוג לתוכן הראשי" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test("במעצב, הפוקוס נשאר על הכפתור אחרי שינוי, וקורא המסך שומע את המחיר", async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  const next = page.locator('[data-act="next"]');
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#panel h1")).toHaveText("פנים");
  await expect(next).toBeFocused();
  await expect(page.locator("#sr-live")).toHaveText(/שלב 2 מתוך 4/);

  await page.locator('[data-act="cell"][data-cell="0"]').click();
  const more = page.getByRole("button", { name: "עוד מגירות" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#sr-live")).toHaveText(/המחיר עודכן/);
  await expect(more).toBeFocused();
});

test("את התלת-ממד אפשר להפעיל במקלדת, ויש לו תיאור בטקסט", async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  const stage = page.locator(".stage");
  await stage.focus();
  await expect(stage).toBeFocused();
  for (const key of ["ArrowLeft", "ArrowUp", "+", "-", "0"]) await page.keyboard.press(key);
  await expect(stage).toBeFocused();  // keys were handled on the stage, focus did not move
  await page.getByText("תיאור הארון בטקסט").click();
  await expect(page.locator("#describe-body")).toContainText("מידות");
});

test("דיאלוג שומר את הפוקוס בפנים ונסגר ב-Escape", async ({ page }) => {
  await page.goto("/index.html");
  const opener = page.getByRole("button", { name: "נגישות" });
  await opener.click();
  const dialog = page.getByRole("dialog");
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("פנייה בנושא נגישות: שגיאות, שליחה, והופעה אצל הנגר", async ({ page, request }) => {
  await page.goto("/accessibility.html");
  await page.getByRole("button", { name: "שליחת הפנייה" }).click();
  await expect(page.getByRole("alert")).toContainText("אימייל או טלפון");
  await expect(page.getByLabel("שם")).toBeFocused();

  await page.getByLabel("שם").fill("בודקת נגישות");
  await page.getByLabel("טלפון").fill("050-1234567");
  await page.getByLabel("מה קרה?").fill("כפתור בלי תווית בעמוד הקטלוג");
  await page.getByRole("button", { name: "שליחת הפנייה" }).click();
  await expect(page.locator("#f-done")).toBeFocused();
  await expect(page.locator("#f-done")).toContainText("הפנייה התקבלה");

  const login = await request.post(`${API}/api/v1/auth/login`, {
    data: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD } });
  const { token } = await login.json();
  const list = await (await request.get(`${API}/api/v1/admin/accessibility`, { headers: { Authorization: `Bearer ${token}` } })).json();
  expect(list.some((r) => r.message === "כפתור בלי תווית בעמוד הקטלוג" && r.status === "open")).toBe(true);
});
