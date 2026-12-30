// Time machine: walks through saved versions of the design without changing it.
const { test, expect, axeViolations } = require("./fixtures");

const box = (page) => page.getByRole("region", { name: "מכונת הזמן" });
const slider = (page) => page.getByRole("slider", { name: "גרסה של העיצוב" });

/** A new design with two edits: narrower, then sliding doors (versions 1 to 3). */
async function designWithHistory(page) {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  const saved = () => page.waitForResponse((r) => r.request().method() === "PATCH" && r.ok());
  let done = saved();
  await page.locator('[data-dim="width"]').first().fill("200");
  await page.keyboard.press("Tab");
  await done;
  await page.locator("#stepper button").nth(0).waitFor();
  done = saved();
  await page.evaluate(() => {  // the appearance step is reached the same way a customer reaches it
    document.querySelector('[data-act="next"]').click();
    document.querySelector('[data-act="next"]').click();
    document.querySelector('[data-act="doors"][data-v="sliding"]').click();
  });
  await done;
}

test("מקלדת: פתיחה, מעבר בין גרסאות וחזרה, בלי לשנות את העיצוב", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await designWithHistory(page);
  const writes = [];
  page.on("request", (r) => { if (["PATCH", "PUT", "DELETE"].includes(r.method())) writes.push(r.url()); });
  const button = page.getByRole("button", { name: "מכונת הזמן" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(slider(page)).toBeFocused();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /גרסה 3 מתוך 3.*דלתות הזזה/);
  await expect(page.locator(".panel")).toHaveAttribute("inert", "");
  await expect(page.getByRole("button", { name: "שמירת תמונה" })).toBeDisabled();
  const now = await page.locator(".stage canvas").screenshot();

  await page.keyboard.press("Home");
  await expect(box(page)).toContainText("כאן התחיל העיצוב");
  await expect(page.locator("#describe-body")).toContainText("240 × 240 × 60");
  expect((await page.locator(".stage canvas").screenshot()).equals(now)).toBe(false);
  await page.getByRole("slider").press("End");
  await expect(page.locator("#describe-body")).toContainText("200 × 240 × 60");

  await page.keyboard.press("Escape");
  await expect(box(page)).toBeHidden();
  await expect(button).toBeFocused();
  await expect(page.locator(".panel")).not.toHaveAttribute("inert", "");
  expect(writes).toEqual([]);
});

test("הסרטון עובר על כל הגרסאות, מחשיך בסוף וחוזר לעיצוב הנוכחי", async ({ page }) => {
  await designWithHistory(page);
  await page.getByRole("button", { name: "מכונת הזמן" }).click();
  await box(page).getByRole("button", { name: "נגן סרטון" }).click();
  await expect(page.locator("#film-caption")).toContainText("כאן התחיל העיצוב");
  await expect(page.locator(".stage .tools")).toBeHidden();
  await expect(page.locator("#film-caption")).toContainText("גרסה 1 מתוך 3");
  await expect(box(page).getByRole("button", { name: "עצירה" })).toBeVisible();
  await expect(page.locator("#film-caption")).toContainText("הרוחב השתנה מ-240 ל-200");
  await expect(page.locator("#film-caption")).toContainText("גרסה 3 מתוך 3");
  await expect(page.locator("#film-caption")).toContainText("וזה הארון שלכם");
  await expect(page.locator(".stage")).toHaveClass(/dusk/);
  await expect(box(page).getByRole("button", { name: "נגן סרטון" })).toBeVisible();
  await expect(page.locator(".stage")).not.toHaveClass(/filming|dusk/);
  await expect(page.locator(".stage .tools")).toBeVisible();
});

test("עצירה באמצע וסגירה תוך כדי סרטון מחזירות את התצוגה הרגילה", async ({ page }) => {
  await designWithHistory(page);
  await page.getByRole("button", { name: "מכונת הזמן" }).click();
  await box(page).getByRole("button", { name: "נגן סרטון" }).click();
  await box(page).getByRole("button", { name: "עצירה" }).click();
  await expect(page.locator("#film-caption")).toBeHidden();
  await expect(box(page)).toBeVisible();
  await box(page).getByRole("button", { name: "נגן סרטון" }).click();
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeHidden();
  await expect(page.locator(".stage")).not.toHaveClass(/filming/);
  await expect(page.locator(".panel")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#describe-body")).toContainText("200 × 240 × 60");
});

test("הורדת הסרטון: קובץ MP4 שלם", async ({ page }) => {
  await designWithHistory(page);
  const h264 = await page.evaluate(async () => typeof VideoEncoder === "function"
    && (await VideoEncoder.isConfigSupported({ codec: "avc1.640028", width: 1080, height: 1080 })).supported);
  test.skip(!h264, "אין מקודד H.264 בדפדפן הזה");
  await page.getByRole("button", { name: "מכונת הזמן" }).click();
  const saved = page.waitForEvent("download");
  await box(page).getByRole("button", { name: "הורדת הסרטון" }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toBe("hanagaria-film.mp4");
  const bytes = require("fs").readFileSync(await file.path());
  expect(bytes.subarray(4, 8).toString()).toBe("ftyp");
  expect(bytes.length).toBeGreaterThan(100_000);
});

test("עיצוב חדש: יש הודעה ולא נפתח ציר ריק", async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await page.getByRole("button", { name: "מכונת הזמן" }).click();
  await expect(page.getByText("עוד אין שינויים בעיצוב הזה").first()).toBeVisible();
  await expect(box(page)).toBeHidden();
});

for (const colorScheme of ["light", "dark"]) {
  test(`נגישות של ציר הזמן (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await designWithHistory(page);
    await page.getByRole("button", { name: "מכונת הזמן" }).click();
    await expect(slider(page)).toBeFocused();
    expect(await axeViolations(page)).toEqual([]);
  });
}
