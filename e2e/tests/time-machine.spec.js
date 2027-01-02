// The time machine (task 30): the history on a timeline, playback and a video. Display only.
const { test, expect, axeViolations, openTools } = require("./fixtures");

async function designWithHistory(page) {
  await page.goto("/designer.html?category=wardrobe&step=2");
  await page.locator("#panel h1").waitFor();
  for (const template of ["shelves", "drawers"]) {
    const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
    await page.locator(`[data-act="template"][data-v="${template}"]`).click();
    await saved;
  }
}

test("ציר זמן: מקלדת, ניגון, נעילת עריכה וחזרה להווה", async ({ page }) => {
  await designWithHistory(page);
  const now = await page.locator("#describe-body").textContent();
  const writes = [];
  page.on("request", (r) => { if (r.method() !== "GET" && r.method() !== "OPTIONS") writes.push(r.url()); });

  await openTools(page);
  await page.getByRole("button", { name: "מכונת הזמן" }).click();
  const range = page.getByLabel("ציר הזמן");
  await expect(range).toBeFocused();
  await expect(page.locator("#time-label")).toContainText("גרסה 3");
  await expect(page.locator(".panel")).toHaveAttribute("inert", "");
  expect(await axeViolations(page)).toEqual([]);
  await range.press("Home");
  await expect(page.locator("#time-label")).toContainText("השרטוט הראשון");
  await expect(page.locator("#describe-body")).not.toHaveText(now);
  await page.screenshot({ path: "test-results/time-first.png" });

  await page.getByRole("button", { name: "נגן" }).click();
  await expect(page.locator("#time-label")).toContainText("גרסה 3", { timeout: 5000 });
  await page.keyboard.press("Escape");
  await expect(page.locator("#time-bar")).toBeHidden();
  await expect(page.locator(".panel")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#describe-body")).toHaveText(now);
  expect(writes).toEqual([]);
});

test("הורדת סרטון: נוצר קובץ וידאו שנפתח", async ({ page }) => {
  await designWithHistory(page);
  await openTools(page);
  await page.getByRole("button", { name: "מכונת הזמן" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "הורדת סרטון" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^wardrobe-history\.(mp4|webm)$/);
  const file = await download.path();
  const bytes = require("fs").readFileSync(file);
  expect(bytes.length).toBeGreaterThan(20_000);
  require("fs").copyFileSync(file, `test-results/${download.suggestedFilename()}`);
  const size = await page.evaluate(async ([data, type]) => {
    const video = document.createElement("video");
    video.src = `data:${type};base64,${data}`;
    await new Promise((ok, fail) => { video.onloadeddata = ok; video.onerror = fail; });
    return [video.videoWidth, video.videoHeight];
  }, [bytes.toString("base64"), download.suggestedFilename().endsWith("mp4") ? "video/mp4" : "video/webm"]);
  expect(size[0]).toBeGreaterThan(200);
});

test.describe("בהפחתת תנועה", () => {
  test("אין כפתור ניגון, והציר עובד ידנית", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await designWithHistory(page);
    await openTools(page);
    await page.getByRole("button", { name: "מכונת הזמן" }).click();
    await expect(page.getByRole("button", { name: "נגן" })).toBeHidden();
    await expect(page.locator("#time-label")).toContainText("גרסה 3");
    await page.getByLabel("ציר הזמן").press("Home");
    await expect(page.locator("#time-label")).toContainText("גרסה 1");
  });
});

test("אין שינוי בזמן טעינת ההיסטוריה או צפייה בעבר, ו-Escape בחלון אחר לא סוגר", async ({ page }) => {
  await designWithHistory(page);
  const writes = [];
  page.on("request", (r) => { if (!["GET", "OPTIONS"].includes(r.method())) writes.push(r.url()); });
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route("**/versions", async (route) => { await held; await route.fallback(); });

  await openTools(page);
  await page.getByRole("button", { name: "מכונת הזמן" }).click();
  await expect(page.locator(".panel")).toHaveAttribute("inert", "");
  await expect(page.locator("#issues")).toHaveAttribute("inert", "");
  release();
  await expect(page.locator("#time-bar")).toBeVisible();

  await page.getByRole("button", { name: "נגישות" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#time-bar")).toBeVisible();

  await page.getByRole("button", { name: "הורדת סרטון" }).click();
  await expect(page.getByRole("button", { name: "חזרה להווה" })).toBeFocused();
  await page.getByRole("button", { name: "חזרה להווה" }).click();
  await openTools(page);
  await page.getByRole("button", { name: "מכונת הזמן" }).click();
  await expect(page.getByLabel("ציר הזמן")).toBeEnabled();
  expect(writes).toEqual([]);
});
