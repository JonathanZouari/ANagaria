// Hand control (gestures, consent, drawers). The camera is a canvas and the detection worker is a stub that answers with
// window.__hand, so the tests need no camera, no download and no real hand.
const { test, expect, axeViolations } = require("./fixtures");

async function open(page, { library = true, cameraError = null, approved = true } = {}) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(({ library, cameraError, approved }) => {
    if (approved && !sessionStorage.getItem("seeded")) { localStorage.setItem("hands-consent", "yes"); sessionStorage.setItem("seeded", "1"); }
    window.__hand = null;
    window.__frames = window.__asked = 0;
    window.__pose = (pose, x = 0.5) => {
      const at = (dx, dy) => ({ x: x + dx * 0.75, y: 0.8 + dy });
      const p = Array.from({ length: 21 }, () => at(0, 0));
      p[9] = at(0, -0.2); p[5] = at(-0.05, -0.19); p[4] = at(-0.12, -0.19);
      const up = { point: [1, 0, 0, 0], open: [1, 1, 1, 1], fist: [0, 0, 0, 0] }[pose];
      [[8, 6, -0.05], [12, 10, 0], [16, 14, 0.04], [20, 18, 0.08]].forEach(([tip, joint, dx], i) => {
        p[joint] = at(dx, -0.28); p[tip] = at(dx, up[i] ? -0.38 : -0.2);
      });
      return p;
    };
    window.Worker = class {
      postMessage(m) {
        m.bitmap?.close();
        const data = m.type === "load" ? (library ? { type: "ready" } : { type: "error", message: "offline" }) : { type: "hand", hand: window.__hand };
        setTimeout(() => { if (m.type === "frame") window.__frames += 1; this.onmessage?.({ data }); }, 20);
      }
      terminate() {}
    };
    navigator.mediaDevices.getUserMedia = async (want) => {
      window.__asked += 1;
      window.__want = want;
      if (cameraError) throw new DOMException("", cameraError);
      const c = document.createElement("canvas");
      [c.width, c.height] = [160, 120];
      const g = c.getContext("2d");
      setInterval(() => { g.fillStyle = `hsl(${performance.now() % 360} 50% 50%)`; g.fillRect(0, 0, 160, 120); }, 30);
      window.__stream = c.captureStream(30);
      return window.__stream;
    };
  }, { library, cameraError, approved });
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
}
const button = (page) => page.getByRole("button", { name: "שליטה בידיים" });
const status = (page) => page.locator("#hand-cam [data-status]");
const asked = (page) => page.evaluate(() => window.__asked);
const cameraLive = (page) => page.evaluate(() => window.__stream.getTracks().some((t) => t.readyState === "live"));
/** The width label is on the front edge, so it shows which way the front of the wardrobe turned. */
const frontX = async (page) => (await page.locator(".stage canvas + div > div").first().boundingBox()).x;
async function turnOn(page) {
  await button(page).click();
  await expect(status(page)).toHaveText("הרימו יד מול המצלמה");
}
/** Shows a pose and waits until it has settled (the preview names it). */
async function show(page, pose, text) {
  await page.evaluate((p) => { window.__hand = window.__pose(p); }, pose);
  await expect(status(page)).toHaveText(text);
}
/** Moves the pointing finger, one small step for every analysed frame. */
const point = (page, from, to) => page.evaluate(async ([a, b]) => {
  const next = () => new Promise((r) => { const n = window.__frames, t = setInterval(() => { if (window.__frames >= n + 2) { clearInterval(t); r(); } }, 5); });
  window.__hand = window.__pose("point", a);
  await new Promise((r) => setTimeout(r, 400));
  for (let i = 1; i <= 10; i++) { window.__hand = window.__pose("point", a + ((b - a) * i) / 10); await next(); }
  window.__hand = null;
}, [from, to]);

test("המצלמה נפתחת רק אחרי אישור, והאישור נשמר ואפשר לבטל אותו", async ({ page }) => {
  await open(page, { approved: false });
  await button(page).click();
  const dialog = page.getByRole("dialog", { name: "להפעיל את המצלמה?" });
  await expect(dialog).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await button(page).click();
  await dialog.getByRole("button", { name: "לא עכשיו" }).click();
  await expect(button(page)).toBeFocused();
  await expect(button(page)).toHaveAttribute("aria-pressed", "false");
  expect(await asked(page)).toBe(0);

  await button(page).click();
  await dialog.getByRole("button", { name: "אישור והפעלת המצלמה" }).click();
  await expect(status(page)).toHaveText("הרימו יד מול המצלמה");
  expect(await page.evaluate(() => window.__want.audio)).toBe(false);

  await page.reload();  // remembered, but the camera still waits for the button
  await page.locator("#panel h1").waitFor();
  await expect(page.locator("#hand-cam")).toBeHidden();
  expect(await asked(page)).toBe(0);
  await turnOn(page);
  expect(await axeViolations(page)).toEqual([]);

  await page.getByRole("button", { name: "תנועות וביטול אישור" }).click();
  await page.getByRole("button", { name: "ביטול האישור וכיבוי המצלמה" }).click();
  await expect(page.locator("#hand-cam")).toBeHidden();
  expect(await cameraLive(page)).toBe(false);
  await button(page).click();
  await expect(dialog).toBeVisible();
});

test("הארון מסתובב לכיוון האצבע, והעיצוב לא משתנה", async ({ page }) => {
  const edits = [];
  page.on("request", (r) => { if (r.method() === "PATCH") edits.push(r.url()); });
  await open(page);
  await turnOn(page);
  const start = await frontX(page);
  await point(page, 0.6, 0.45);  // the camera is not mirrored: a smaller x is the customer's right
  await expect.poll(() => frontX(page)).toBeGreaterThan(start + 10);
  const right = await frontX(page);
  await point(page, 0.45, 0.6);
  await expect.poll(() => frontX(page)).toBeLessThan(right - 10);
  expect(edits).toEqual([]);
});

test("אגרוף ויד פתוחה: דלתות ואז מגירות. יד פתוחה ואגרוף מוחזק: חזרה", async ({ page }) => {
  await open(page);
  const doors = page.locator("#doors-btn"), drawers = page.locator("#drawers-btn");
  await doors.click();
  await expect(doors).toHaveText("פתיחת דלתות");
  await turnOn(page);
  await show(page, "fist", "אגרוף");
  await show(page, "open", "יד פתוחה");
  await expect(doors).toHaveText("סגירת דלתות");
  await expect(drawers).toHaveText("פתיחת מגירות");
  await show(page, "fist", "אגרוף");
  await show(page, "open", "יד פתוחה");
  await expect(drawers).toHaveText("סגירת מגירות");
  await expect(page.locator("#sr-live")).toContainText("המגירות נפתחו");
  await show(page, "fist", "אגרוף");
  await expect(drawers).toHaveText("פתיחת מגירות");
  await expect(doors).toHaveText("סגירת דלתות");
  await show(page, "open", "יד פתוחה");
  await show(page, "fist", "אגרוף");
  await expect(doors).toHaveText("פתיחת דלתות");
});

test("כפתור המגירות עושה אותו דבר במקלדת", async ({ page }) => {
  await open(page);
  const doors = page.locator("#doors-btn"), drawers = page.locator("#drawers-btn");
  await doors.click();
  await drawers.focus();
  await page.keyboard.press("Enter");  // drawers sit behind the doors, so both open
  await expect(drawers).toHaveText("סגירת מגירות");
  await expect(doors).toHaveText("סגירת דלתות");
  await expect(drawers).toBeFocused();
  await doors.click();
  await expect(drawers).toHaveText("פתיחת מגירות");
});

test("כיבוי ומעבר לכרטיסייה אחרת סוגרים את המצלמה", async ({ page }) => {
  await open(page);
  await turnOn(page);
  await button(page).click();
  await expect(page.locator("#hand-cam")).toBeHidden();
  await expect(button(page)).toHaveAttribute("aria-pressed", "false");
  expect(await cameraLive(page)).toBe(false);
  await turnOn(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator("#hand-cam")).toBeHidden();
  expect(await cameraLive(page)).toBe(false);
});

test("כשהדפדפן חוסם את המצלמה מוצגת הודעה, והכפתור חוזר למצבו", async ({ page }) => {
  await open(page, { cameraError: "NotAllowedError" });
  await button(page).click();
  await expect(page.locator(".toast")).toContainText("הדפדפן חוסם את המצלמה");
  await expect(button(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#hand-cam")).toBeHidden();
});

test("כשזיהוי הידיים לא נטען המצלמה נסגרת", async ({ page }) => {
  await open(page, { library: false });
  await button(page).click();
  await expect(page.locator(".toast")).toContainText("לא הצלחנו לטעון");
  await expect(page.locator("#hand-cam")).toBeHidden();
  expect(await cameraLive(page)).toBe(false);
});

test("מגירות נפתחות רק כשיש להן מקום", async ({ page }) => {
  await open(page);
  const counts = await page.evaluate(async () => {
    const { Viewer } = await import("/js/viewer3d.js");
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:200px;height:150px";
    document.body.append(box);
    const viewer = new Viewer(box, { onCellClick() {} });
    viewer.setMaterials([{ code: "oak", color: "#c89b6d", edge: "#8a6238" }]);
    const c = { panel: 18, drawer_height: 200, hang_height: 1000, shelf_gap: 200, hinged_door_max: 600, sliding_panel_max: 1000 };
    const wall = (width, cells) => ({ width, cells: Array.from({ length: cells }, () => ({ kind: "drawers", shelves: 0, drawers: 1 })) });
    const count = (doors, walls, category = "wardrobe") => {
      viewer.update({ height: 2400, depth: 600, material: "oak", handle: "bar", mirror: false, category, doors, walls }, c, {});
      return viewer.drawers.map((d) => `${d.wall}:${d.x0.toFixed(1)}`);
    };
    return { none: count("none", [wall(1800, 2)]), sliding: count("sliding", [wall(1800, 2)]),
             hinged: count("hinged", [wall(1800, 2)]), walkin: count("none", [wall(3000, 5), wall(1800, 3)], "walkin") };
  });
  expect(counts.none).toHaveLength(2);
  expect(counts.sliding).toEqual(["0:0.9"]);          // the open panel covers the other half
  expect(counts.hinged.length).toBeLessThanOrEqual(2);
  expect(counts.walkin.filter((d) => d.startsWith("0:"))).toHaveLength(4);  // the corner one faces the side wall
});
