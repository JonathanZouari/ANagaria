// Task 20: a day in ten seconds.
const { test, expect, axeViolations } = require("./fixtures");

const slider = (page) => page.getByRole("slider", { name: "שעה ביממה" });
const label = (page) => page.locator("#day-label");
const play = (page) => page.locator("#day-play");
const light = (page) => page.locator("#light-btn");
const canvas = (page) => page.locator(".stage canvas");
const shot = async (page, name) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}.png` }); };

async function open(page, { still = true, category = "wardrobe" } = {}) {
  if (still) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/designer.html?category=${category}`);
  await page.locator("#panel h1").waitFor();
}

test("המחוון במקלדת: רבע שעה, שעה, התחלה וסוף, והשעה מוכרזת", async ({ page }) => {
  await open(page);
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "12:00, צהריים");
  await slider(page).focus();
  for (const [key, text] of [["ArrowUp", "12:15, צהריים"], ["PageUp", "13:15, אחר הצהריים"], ["PageDown", "12:15, צהריים"], ["ArrowDown", "12:00, צהריים"],
                             ["Home", "06:00, זריחה"], ["End", "22:00, לילה, שעת הקסם"]]) {
    await page.keyboard.press(key);
    await expect(slider(page)).toHaveAttribute("aria-valuetext", text);
    await expect(label(page)).toHaveText(text);
  }
  await expect(slider(page)).toBeFocused();
  await expect(light(page)).toHaveAttribute("aria-pressed", "true");  // the night light is on in the dark
});

test("קיצורי הדרך משנים את האור, וחזרה לצהריים מחזירה את התאורה", async ({ page }) => {
  await open(page);
  await shot(page, "day-start");
  const seen = new Set();
  for (const [name, text] of [["בוקר", "07:00, זריחה"], ["שקיעה", "18:30, שקיעה"], ["לילה", "21:00, לילה, שעת הקסם"], ["צהריים", "12:00, צהריים"]]) {
    await page.locator("#day-moments").getByRole("button", { name }).click();
    await expect(label(page)).toHaveText(text);
    await expect(page.locator("#sr-live")).toHaveText(text);
    await page.waitForTimeout(150);
    await shot(page, `day-${name === "בוקר" ? "morning" : name === "שקיעה" ? "sunset" : name === "לילה" ? "night" : "noon"}`);
    seen.add((await canvas(page).screenshot()).toString("base64"));
  }
  expect(seen.size).toBe(4);
});

test("תאורה והמחוון לא סותרים: לילה, וחזרה לשעה שהייתה", async ({ page }) => {
  await open(page);
  await slider(page).fill("16");
  await light(page).click();
  await expect(label(page)).toHaveText("21:00, לילה, שעת הקסם");
  await expect(page.locator(".stage")).toHaveClass(/night/);
  await light(page).click();
  await expect(label(page)).toHaveText("16:00, אחר הצהריים");
  await expect(light(page)).toHaveAttribute("aria-pressed", "false");
});

test("הפעלת יממה: עשר שניות מבוקר עד לילה", async ({ page }) => {
  await open(page, { still: false });
  await play(page).click();
  await expect(play(page)).toHaveText("עצירה");
  const t0 = Date.now(), seen = [];
  while (await play(page).textContent() === "עצירה" && Date.now() - t0 < 15_000) {
    seen.push(Number(await slider(page).inputValue()));
    expect(await page.evaluate(() => document.querySelector("#day-label").textContent.split(", ")[1] === document.querySelector("#day-hour").getAttribute("aria-valuetext").split(", ")[1])).toBe(true);
    await page.waitForTimeout(200);
  }
  const ms = Date.now() - t0;
  expect(ms).toBeGreaterThan(8500);
  expect(ms).toBeLessThan(12_500);
  expect(seen[0]).toBeLessThan(8);
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  await expect(label(page)).toHaveText("22:00, לילה, שעת הקסם");
  await expect(page.locator("#sr-live")).toHaveText(/היממה הסתיימה/);
  await light(page).click();  // back to the hour chosen before the automatic day, not stuck at dusk
  await expect(light(page)).toHaveAttribute("aria-pressed", "false");
  await expect(label(page)).toHaveText("12:00, צהריים");
});

test("הפעלת יממה: עוצרים בלחיצה או בנגיעה במחוון", async ({ page }) => {
  await open(page, { still: false });
  await play(page).click();
  await page.waitForTimeout(1500);
  await play(page).click();
  await expect(play(page)).toHaveText("הפעלת יממה");
  await expect(page.locator("#sr-live")).toHaveText(/נעצר בשעה/);
  const at = await label(page).textContent();
  await page.waitForTimeout(500);
  await expect(label(page)).toHaveText(at);
  await play(page).click();
  await slider(page).focus();
  await page.keyboard.press("End");
  await expect(play(page)).toHaveText("הפעלת יממה");
  await expect(label(page)).toHaveText(/22:00/);
});

test("כשהאנימציות כבויות אין הפעלה אוטומטית, והמחוון עובד", async ({ page }) => {
  await open(page);
  await expect(play(page)).toBeHidden();
  await expect(page.locator(".day-spark")).toBeHidden();
  await slider(page).fill("18");
  await expect(label(page)).toHaveText("18:00, שעת הזהב");
});

test("עצירת אנימציות מתפריט הנגישות באמצע היממה עוצרת אותה", async ({ page }) => {
  await open(page, { still: false });
  await play(page).click();
  await page.waitForTimeout(600);
  await expect(play(page)).toBeFocused();
  await page.evaluate(() => document.documentElement.classList.add("a11y-calm"));
  await expect(play(page)).toBeHidden();
  await expect(slider(page)).toBeFocused();
  const at = await label(page).textContent();
  await page.waitForTimeout(400);
  await expect(label(page)).toHaveText(at);
});

test("איך זה נבנה עם כרטיס שגיאה: הכיתוב לא נמתח על הארון", async ({ page }) => {
  await open(page);
  const height = await page.evaluate(() => {
    document.querySelector("#issues").innerHTML = '<div class="issue-card">בדיקה</div>';
    const stage = document.querySelector("#build-stage");
    stage.hidden = false;
    stage.textContent = "גוף הארון";
    return stage.getBoundingClientRect().height;
  });
  expect(height).toBeLessThan(80);
});

test("קווים ומידות: בלי מחוון, והשעה נשמרת לחזרה", async ({ page }) => {
  await open(page);
  await page.locator('[data-mode="lines"]').click();
  await expect(page.locator("#day-bar")).toBeHidden();
  await page.addStyleTag({ content: "#light-btn { visibility: hidden }" });  // its pressed look is meant to differ
  const plain = await canvas(page).screenshot();
  await page.locator('[data-mode="wood"]').click();
  await slider(page).fill("21");
  await page.locator('[data-mode="lines"]').click();
  await expect(page.locator(".stage")).not.toHaveClass(/night|sky/);
  await expect.poll(async () => Buffer.compare(await canvas(page).screenshot(), plain)).toBe(0);
  await page.locator('[data-mode="wood"]').click();
  await expect(label(page)).toHaveText(/21:00/);
});

test("שינוי בעיצוב לא מאפס את השעה, והשעה לא נשלחת לשרת", async ({ page }) => {
  const sent = [];
  await open(page);
  page.on("request", (r) => { if (r.method() !== "GET") sent.push(r.postData()); });
  await slider(page).fill("18");
  expect(sent).toEqual([]);
  await page.locator('[data-dim="height"]').fill("220");
  await page.locator('[data-dim="height"]').press("Tab");
  await expect(page.locator("#describe-body")).toContainText("220");
  await expect(label(page)).toHaveText(/18:00/);
  expect(sent.join()).not.toContain("hour");
});

test("תמונת השיתוף זהה בכל שעה", async ({ page }) => {
  await open(page);
  const same = await page.evaluate(async () => {
    const { Viewer } = await import("/js/viewer3d.js");
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:400px;height:300px";
    document.body.append(box);
    const viewer = new Viewer(box, { onCellClick() {} });
    viewer.setMaterials([{ code: "oak", color: "#c89b6d", edge: "#8a6238" }]);
    const wall = { width: 1800, cells: [{ kind: "hang", shelves: 1, drawers: 0 }, { kind: "shelves", shelves: 4, drawers: 2 }] };
    viewer.update({ category: "wardrobe", height: 2400, depth: 600, material: "oak", handle: "bar", mirror: false, doors: "hinged", walls: [wall] },
      { panel: 18, drawer_height: 200, hang_height: 1000, sliding_panel_max: 1000 });
    const take = () => viewer.snapshot(400, 300).toDataURL();
    const noon = take();
    viewer.setSky(true);
    return [7, 18, 21].map((h) => { viewer.setHour(h); const ok = take() === noon; return ok && viewer.hour === h && viewer.sky.group.visible; });
  });
  expect(same).toEqual([true, true, true]);
});

for (const colorScheme of ["light", "dark"]) {
  test(`axe: שקיעה ולילה (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await open(page, { category: "walkin" });
    for (const hour of ["18.5", "21"]) {
      await slider(page).fill(hour);
      await page.waitForTimeout(150);
      await shot(page, `axe-${colorScheme}-${hour}`);
      expect(await axeViolations(page)).toEqual([]);
    }
  });
}
