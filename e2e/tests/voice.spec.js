// View commands (task 26). The test server runs with AI switched off, so everything here happens in the browser.
const { test, expect, axeViolations } = require("./fixtures");

async function open(page) {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
}

const say = async (page, text) => {
  await page.locator("#chat-in").fill(text);
  await page.locator("#chat-in").press("Enter");
};

test("פקודות תצוגה רצות מיד, בלי לפנות לנועה ובלי לשנות את העיצוב", async ({ page }) => {
  const toNoa = [];
  page.on("request", (r) => { if (r.url().includes("/agent/chat") || r.method() === "PATCH") toNoa.push(r.url()); });
  await open(page);

  await say(page, "תסגור דלתות");
  await expect(page.locator("#doors-btn")).toHaveText("פתיחת דלתות");
  await say(page, "ארון, תיפתח!");
  await expect(page.locator("#doors-btn")).toHaveText("סגירת דלתות");
  await say(page, "לילה");
  await expect(page.locator("#light-btn")).toHaveAttribute("aria-pressed", "true");
  await say(page, "יום");
  await expect(page.locator("#light-btn")).toHaveAttribute("aria-pressed", "false");
  expect(toNoa).toEqual([]);
});

test("מופע הקסם מתחיל בקול, נעצר בכפתור ומחזיר את המצב", async ({ page }) => {
  await open(page);
  await say(page, "תעשה לי קסם");
  await expect(page.locator("#magic-btn")).toHaveText("עצירת המופע");
  await expect(page.locator("#light-btn")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#magic-btn").click();
  await expect(page.locator("#magic-btn")).toHaveText("✨ מופע קסם");
  await expect(page.locator("#light-btn")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#magic-caption")).toBeHidden();
});

test("כשהאנימציות כבויות אין מופע, רק לילה ודלתות פתוחות", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.locator("#magic-btn").click();
  await expect(page.locator("#magic-btn")).toHaveText("✨ מופע קסם");
  await expect(page.locator("#light-btn")).toHaveAttribute("aria-pressed", "true");
});

test("axe: הכפתורים החדשים", async ({ page }) => {
  await open(page);
  expect(await axeViolations(page)).toEqual([]);
});

test("כפתור הדלתות בזמן המופע עושה מה שכתוב עליו, ומצב קווים חוזר", async ({ page }) => {
  await open(page);
  await page.locator('[data-mode="lines"]').click();
  await page.locator("#magic-btn").click();
  await expect(page.locator("#doors-btn")).toHaveText("פתיחת דלתות");
  await page.locator("#doors-btn").click();
  await expect(page.locator("#magic-btn")).toHaveText("✨ מופע קסם");
  await expect(page.locator("#doors-btn")).toHaveText("סגירת דלתות");
  await expect(page.locator('[data-mode="lines"]')).toHaveAttribute("aria-pressed", "true");
});

test("אחרי פקודה מוקלדת הפוקוס נשאר בשדה", async ({ page }) => {
  await open(page);
  await say(page, "תסתובב");
  await expect(page.locator("#chat-in")).toBeFocused();
  await expect(page.locator("#chat-in")).toHaveValue("");
});
