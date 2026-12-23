import { API, expect, test } from "./fixtures.js";

const mockAgent = async (page) => {
  await page.route("**/api/v1/agent/chat", async (route) => {
    const body = route.request().postDataJSON();
    const view = await (await page.request.get(`${API}/api/v1/configurations/${body.config_id}`, {
      headers: { "X-Guest-Token": await page.evaluate((id) => localStorage.getItem(`guest:${id}`), body.config_id) } })).json();
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ reply: "הוספתי 2 מגירות", conversation_id: "t", config: view }) });
  });
};

test("reply appended to log, focus kept", async ({ page }) => {
  await mockAgent(page);
  await page.goto("/designer.html?category=wardrobe");
  const log = page.getByRole("log");
  await expect(log).toBeVisible();
  await expect(page.locator(".listening")).toBeHidden();  // shown only while recording
  const before = await log.locator(".msg").count();
  await page.locator("#chat-in").fill("שלום");
  await page.locator("#chat-in").press("Enter");
  await expect(log.locator(".msg.noa").last()).toContainText("הוספתי");
  await expect(page.locator("#chat-in")).toBeFocused();
  expect(await log.locator(".msg").count()).toBe(before + 2);
  await expect(log).not.toHaveAttribute("aria-live", /.*/);
});

test("no speech recognition", async ({ page }) => {
  await page.addInitScript(() => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; });
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#chat [data-mic]").click();
  await expect(page.locator("#a11y-live")).toContainText("לא תומך");
  await expect(page.locator("#chat-in")).toBeFocused();
});

test("collapse toggle exposes state", async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("[data-collapse]").click();
  const expand = page.locator("[data-expand]");
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expand.click();
  await expect(page.locator("#chat-in")).toBeFocused();
  await expect(page.locator("[data-collapse]")).toHaveAttribute("aria-expanded", "true");
});

test("read-aloud and speech rate are used and remembered", async ({ page }) => {
  await page.addInitScript(() => {
    window.spoken = [];
    window.speechSynthesis.speak = (u) => window.spoken.push({ text: u.text, rate: u.rate });
  });
  await mockAgent(page);
  await page.goto("/designer.html?category=wardrobe");
  const ask = async () => {
    const replies = page.locator(".msgs .msg.noa"), before = await replies.count();
    await page.locator("#chat-in").fill("שלום");
    await page.locator("#chat-in").press("Enter");
    await expect(replies).toHaveCount(before + 1);
    await expect(page.locator("#chat-in")).toHaveAttribute("aria-busy", "false");
  };
  await ask();
  expect(await page.evaluate(() => window.spoken)).toEqual([]);  // typed messages stay silent by default
  await page.getByLabel("הקראת תשובות").check();
  await page.getByLabel("מהירות דיבור").selectOption("1.5");
  await ask();
  expect(await page.evaluate(() => window.spoken)).toEqual([{ text: "הוספתי 2 מגירות", rate: 1.5 }]);
  await page.reload();
  await expect(page.getByLabel("הקראת תשובות")).toBeChecked();
  await expect(page.getByLabel("מהירות דיבור")).toHaveValue("1.5");
});
