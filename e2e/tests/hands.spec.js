// Hand control (task 27). The library and the camera are stand-ins: a real hand cannot be tested here.
const { test, expect, axeViolations, openTools } = require("./fixtures");

const STUB = `
  const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  hand[0] = { x: 0.5, y: 0.6 };
  [[8, 6], [12, 10], [16, 14], [20, 18]].forEach(([tip, joint]) => { hand[joint] = { x: 0.5, y: 0.46 }; hand[tip] = { x: 0.5, y: 0.54 }; });
  hand[4] = { x: 0.38, y: 0.5 };  // a fist
  export const FilesetResolver = { forVisionTasks: async () => ({}) };
  export const HandLandmarker = { createFromOptions: async () => ({ detectForVideo: () => ({ landmarks: [hand] }), close() { window.closed_ = true; } }) };`;

async function open(page, stub = STUB) {
  const loaded = [];
  page.on("request", (r) => { if (/mediapipe/.test(r.url())) loaded.push(r.url()); });
  await page.route("**/tasks-vision@*/vision_bundle.mjs", (route) => route.fulfill({ contentType: "text/javascript", body: stub, headers: { "Access-Control-Allow-Origin": "*" } }));
  await page.addInitScript(() => {
    window.asked = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      window.asked++;
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [64, 48];
      const g = canvas.getContext("2d");
      setInterval(() => g.fillRect(0, 0, 64, 48), 50);
      window.stream = canvas.captureStream(20);
      return window.stream;
    };
  });
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  return loaded;
}

test("המצלמה והספרייה מופעלות רק אחרי אישור, ונסגרות בכיבוי", async ({ page }) => {
  const loaded = await open(page);
  await openTools(page);
  await page.locator("#hands-btn").click();
  expect(loaded).toEqual([]);
  expect(await page.evaluate(() => window.asked)).toBe(0);

  await page.getByRole("button", { name: "הפעלת המצלמה" }).click();
  await expect(page.locator("#doors-btn")).toHaveText("פתיחת דלתות");  // the fist closed the doors
  expect(loaded.length).toBeGreaterThan(0);

  await page.keyboard.press("Escape");
  await expect(page.locator("#hands-panel")).toBeHidden();
  expect(await page.evaluate(() => window.stream.getTracks().every((t) => t.readyState === "ended") && window.closed_)).toBe(true);
});

test("סירוב למצלמה מציג הודעה ברורה", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("no", "NotAllowedError"); }; });
  await openTools(page);
  await page.locator("#hands-btn").click();
  await page.getByRole("button", { name: "הפעלת המצלמה" }).click();
  await expect(page.locator("#hands-panel [data-status]")).toContainText("אין הרשאה למצלמה");
});

test("axe: חלון השליטה בידיים", async ({ page }) => {
  await open(page);
  await openTools(page);
  await page.locator("#hands-btn").click();
  expect(await axeViolations(page)).toEqual([]);
});

test("שרביט: אצבע על תא פותחת כרטיס עם התוכן שלו, בלי לשנות את העיצוב", async ({ page }) => {
  // Only the index finger is out, pointing at the middle of the view.
  const pointing = STUB.replace("export const FilesetResolver", "hand[6] = { x: 0.5, y: 0.53 }; hand[8] = { x: 0.5, y: 0.5 }; hand[5] = { x: 0.5, y: 0.56 }; hand[4] = { x: 0.3, y: 0.6 };\n  export const FilesetResolver");
  const changes = [];
  page.on("request", (r) => { if (r.method() === "PATCH") changes.push(r.url()); });
  await open(page, pointing);
  await openTools(page);
  await page.locator("#hands-btn").click();
  await page.getByRole("button", { name: "הפעלת המצלמה" }).click();
  await expect(page.locator(".wand-card")).toContainText("תא 2");
  await expect(page.locator(".wand-card")).toContainText("מגירות");
  expect(changes).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.locator(".wand-card")).toHaveCount(0);
});

test("שרביט: הכרטיס מתעדכן ונסגר, גם אחרי שינוי בארון", async ({ page }) => {
  const pointing = STUB.replace("export const FilesetResolver",
    "hand[6] = { x: 0.5, y: 0.53 }; hand[8] = { x: 0.5, y: 0.5 }; hand[5] = { x: 0.5, y: 0.56 }; hand[4] = { x: 0.3, y: 0.6 };\n  export const FilesetResolver");
  await open(page, pointing);
  await openTools(page);
  await page.locator("#hands-btn").click();
  await page.getByRole("button", { name: "הפעלת המצלמה" }).click();
  const card = page.locator(".wand-card");
  await expect(card).toContainText("תא 2");
  await openTools(page);
  await page.locator("#clothes-btn").click();  // a redraw keeps the card
  await expect(card).toContainText("תא 2");
  await page.getByText("חדר ארונות", { exact: true }).click();  // a different structure drops it
  await expect(card).toHaveCount(0);
});

test("אחרי שליטה בידיים אפשר להיכנס לארון והתצוגה ממשיכה לחיות", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  await page.goto("/designer.html?category=walkin");
  await page.locator("#panel h1").waitFor();
  await openTools(page);
  await page.locator("#hands-btn").click();
  await page.getByRole("button", { name: "הפעלת המצלמה" }).click();
  await page.waitForTimeout(500);  // a few frames with a hand in them
  await page.keyboard.press("Escape");
  await page.locator("#walk-btn").click();
  await page.waitForTimeout(1500);
  expect(errors).toEqual([]);
});
