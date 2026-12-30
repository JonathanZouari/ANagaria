// The wardrobe that arranges itself: list of belongings, proposal, confirmation, re-check after changes, carpenter's view.
const { test, expect, axeViolations, loginAsAdmin, API } = require("./fixtures");

async function openInterior(page) {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await page.locator('[data-act="next"]').click();
  await expect(page.locator("#panel h1")).toHaveText("פנים");
}
const dialog = (page) => page.getByRole("dialog", { name: "סידור אוטומטי לפי מה שיש לכם" });
const open = (page) => page.getByRole("button", { name: "סדרו לי את הארון" });
const pick = (page, label, level) => dialog(page).getByLabel(label, { exact: true }).selectOption(level);
const section = (page) => page.locator("#fit-section");

test("ממלאים רשימה, רואים הצעה עם מחיר, מאשרים, והתאים מתעדכנים", async ({ page }) => {
  await openInterior(page);
  await open(page).click();
  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);
  await dialog(page).getByRole("button", { name: "הצגת הצעה" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("בחרו כמות לפחות לפריט אחד.");

  await pick(page, "חולצות", "mid");
  await pick(page, "זוגות נעליים", "few");
  await dialog(page).getByRole("button", { name: "הצגת הצעה" }).click();
  await expect(dialog(page).getByRole("heading", { name: "ההצעה שלנו" })).toBeFocused();
  await expect(dialog(page)).toContainText("יש מקום לכל מה שרשמתם.");
  await expect(dialog(page)).toContainText(/המחיר יהיה ₪/);
  await expect(dialog(page)).toContainText("האישור יחליף את החלוקה בכל התאים");
  await expect(page.locator("#sr-live")).toHaveText(/ההצעה מוכנה/);
  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);
  await expect(section(page)).not.toContainText("25 חולצות");  // nothing changed yet

  await dialog(page).getByRole("button", { name: "אישור החלוקה" }).click();
  await expect(section(page)).toContainText("עד 25 חולצות");
  await expect(page.locator("#fit-open")).toBeFocused();
  await expect(page.locator(".cell-label").first()).toContainText("חולצות");
  await expect(page.locator("#describe-body")).toContainText("מה נכנס לכל תא");
  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);
});

test("כשאין מקום מוצג מה חסר, ופתרון מוכן מכניס הכול", async ({ page }) => {
  await openInterior(page);
  await open(page).click();
  for (const s of await dialog(page).locator('select[name^="lv-"]').all()) await s.selectOption("mid");
  await dialog(page).getByRole("button", { name: "הצגת הצעה" }).click();
  await expect(dialog(page)).toContainText("לא מצאנו מקום ל:");
  await dialog(page).getByRole("button", { name: /להרחיב את הארון.*פותר הכול/ }).click();
  await expect(dialog(page)).toContainText("יש מקום לכל מה שרשמתם.");
  await dialog(page).getByRole("button", { name: "אישור החלוקה" }).click();
  await expect(section(page)).toContainText("יש מקום לכל מה שרשמתם.");
});

test("שינוי ידני נבדק שוב, והאזהרה מופיעה גם בסיכום", async ({ page }) => {
  await openInterior(page);
  await open(page).click();
  await pick(page, "חולצות", "few");
  await dialog(page).getByRole("button", { name: "הצגת הצעה" }).click();
  await dialog(page).getByRole("button", { name: "אישור החלוקה" }).click();
  await expect(section(page)).toContainText("עד 10 חולצות");
  await page.locator('[data-act="template"][data-v="shelves"]').click();
  await expect(section(page)).toContainText("לא מצאנו מקום ל: 10 חולצות");
  await expect(page.locator("#sr-live")).toHaveText(/לא מצאנו מקום ל: 10 חולצות/);
  await page.locator('[data-step="4"]').or(page.locator('[data-act="next"]')).first().waitFor();
  await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="next"]').click();
  await expect(page.locator("#panel")).toContainText("לא מצאנו מקום ל: 10 חולצות");
  await expect(page.locator('[data-act="submit"]')).toBeEnabled();
  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);

  await page.locator('[data-step="2"]').click();
  await page.getByRole("button", { name: "הסרת הרשימה מהעיצוב" }).click();
  await expect(open(page)).toBeVisible();
});

test("אפשר לסגור ב-Escape בלי לשנות כלום, והכול עובד במקלדת", async ({ page }) => {
  await openInterior(page);
  await open(page).focus();
  await page.keyboard.press("Enter");
  await dialog(page).getByLabel("חולצות", { exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(open(page)).toBeFocused();
});

test("הצעה של נועה נפתחת לאישור, והעיצוב לא משתנה לפני האישור", async ({ page }) => {
  await openInterior(page);
  await page.route("**/api/v1/agent/chat", async (route) => {
    const { config_id: id } = route.request().postDataJSON();
    const conf = await page.request.get(`${API}/api/v1/configurations/${id}`, { headers: { "X-Guest-Token": route.request().headers()["x-guest-token"] } });
    await route.fulfill({ json: { conversation_id: "c", reply: "ההצעה מוכנה לבדיקה", changed: false, config: await conf.json(),
      proposal: { contents: { items: { shirts: { level: "mid", place: "hang" } }, reserve: "none" } } } });
  });
  await page.getByLabel("הודעה לנועה").fill("יש לי 20 חולצות");
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByRole("heading", { name: "ההצעה שלנו" })).toBeVisible();
  await expect(open(page)).toBeAttached();
  await dialog(page).getByRole("button", { name: "אישור החלוקה" }).click();
  await expect(section(page)).toContainText("עד 25 חולצות");
});

test("הנגר רואה בהזמנה מה הלקוח מתכנן לשים", async ({ page }) => {
  const api = `${API}/api/v1`;
  const user = await (await page.request.post(`${api}/auth/register`, { data: { name: "לקוח ארון", email: `fit${Date.now()}@example.com`, phone: "050-0000000", password: "secret-pass" } })).json();
  const headers = { Authorization: `Bearer ${user.token}` };
  const conf = await (await page.request.post(`${api}/configurations`, { headers, data: {} })).json();
  await page.request.patch(`${api}/configurations/${conf.id}`, { headers, data: { expected_version: 1, op: "arrange",
    args: { contents: { items: { dresses: { level: "few", place: "hang" } }, reserve: "some" } } } });
  const order = await (await page.request.post(`${api}/configurations/${conf.id}/submit`, { headers })).json();
  await loginAsAdmin(page);
  await page.goto(`/admin.html?order=${order.id}`);
  await expect(page.locator("#view")).toContainText("מה הלקוח מתכנן לשים בארון");
  await expect(page.locator("#view")).toContainText("עד 3 שמלות ארוכות");
  expect(await axeViolations(page)).toEqual([]);
});
