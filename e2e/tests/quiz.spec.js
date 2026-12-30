// "Which wardrobe are you?" quiz (task 32): every result opens in the designer as a valid design that matches its preview.
const { test, expect, axeViolations, API } = require("./fixtures");

const RESULTS = [["minimal", "המינימליסטית"], ["shoes", "אספן הנעליים"], ["chair", "מלכת הכיסא"], ["star", "כוכב המסלול"]];
const answerAll = async (page, key) => {
  for (let n = 1; n <= 5; n++) {
    await expect(page.locator("#quiz-count")).toHaveText(`שאלה ${n} מתוך 5`);
    await page.locator(`[data-pick="${key}"]`).click();
  }
};

for (const [key, name] of RESULTS) {
  test(`${name}: מהחידון למעצב`, async ({ page }) => {
    await page.goto("/quiz.html");
    await answerAll(page, key);
    await expect(page.locator("#quiz-title")).toContainText(name);
    await expect(page.locator("#quiz-title")).toBeFocused();
    expect(await axeViolations(page)).toEqual([]);
    const design = await page.evaluate(async (k) => (await import("/js/quiz-data.js")).RESULTS[k].design, key);

    await page.locator("[data-open]").click();
    await page.waitForURL(/designer\.html\?id=/);
    await expect(page.locator("#panel h1")).toHaveText("מידות");
    const view = await page.evaluate(async (api) => {
      const id = new URLSearchParams(location.search).get("id");
      const res = await fetch(`${api}/api/v1/configurations/${id}`, { headers: { "X-Guest-Token": localStorage.getItem(`guest:${id}`) } });
      return res.json();
    }, API);
    expect(view.data).toMatchObject(design);
    expect(view.issues).toEqual([]);
    expect(view.quote.available).toBe(true);
  });
}

test("מקלדת בלבד, חזרה לשאלה קודמת והתחלה מחדש", async ({ page }) => {
  await page.goto("/quiz.html");
  await page.locator("[data-pick]").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#quiz-title")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-pick]").first()).toBeFocused();
  await page.locator("[data-back]").press("Enter");
  await expect(page.locator("#quiz-count")).toHaveText("שאלה 1 מתוך 5");
  await expect(page.locator('[data-pick="minimal"]')).toHaveAttribute("aria-pressed", "true");
  await answerAll(page, "star");
  await page.locator("[data-restart]").press("Enter");
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
});

test("שגיאת שרת מוצגת, ואפשר לנסות שוב", async ({ page }) => {
  await page.goto("/quiz.html");
  await answerAll(page, "minimal");
  await page.route("**/api/v1/configurations", (route) => route.abort());
  await page.locator("[data-open]").click();
  await expect(page.getByRole("alert")).toContainText("אין חיבור לשרת");
  await expect(page.locator("[data-open]")).toBeEnabled();
  await page.unroute("**/api/v1/configurations");
  await page.locator("[data-open]").click();
  await page.waitForURL(/designer\.html\?id=/);
});

test("במצב כהה ובטלפון: בלי גלילה לרוחב ועם ניגודיות תקינה", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/start.html");
  await page.getByRole("link", { name: "חידון: איזה ארון אתם?" }).click();
  await page.locator("[data-pick]").first().waitFor();
  expect(await axeViolations(page)).toEqual([]);
  await answerAll(page, "star");
  expect(await axeViolations(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
