// Live call with Noa: the provider side (WebRTC peer, microphone, /agent/live) is faked in the page, so nothing is billed.
const { test, expect, axeViolations, API } = require("./fixtures");

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };

/** Fakes the devices and the peer connection. In the page: rtc.emit(event), rtc.sent, rtc.tracks. */
async function fakeRtc(page, { mic = true } = {}) {
  await page.addInitScript((micAllowed) => {
    const rtc = window.rtc = { sent: [], tracks: [], closed: false, emit: (m) => rtc.dc.onmessage({ data: JSON.stringify(m) }) };
    navigator.mediaDevices.getUserMedia = async (want) => {
      if (want.audio && !micAllowed) throw new DOMException("denied", "NotAllowedError");
      const stream = want.video ? document.createElement("canvas").captureStream() : new AudioContext().createMediaStreamDestination().stream;
      rtc.tracks.push(...stream.getTracks());
      return stream;
    };
    window.RTCPeerConnection = class extends EventTarget {
      iceGatheringState = "complete";
      addTrack() {}
      addTransceiver() { return { sender: { replaceTrack: async (t) => { rtc.video = t; } } }; }
      createDataChannel() { return rtc.dc = { readyState: "open", send: (m) => {
        rtc.sent.push(JSON.parse(m));
        if (JSON.parse(m).type === "session.close") setTimeout(() => rtc.emit({ type: "session.closed" }), 50);
      } }; }
      async createOffer() { return { type: "offer", sdp: "v=0 fake browser offer" }; }
      async setLocalDescription(d) { this.localDescription = d; }
      async setRemoteDescription() { setTimeout(() => rtc.emit({ type: "session.started" }), 50); }
      close() { rtc.closed = true; }
    };
  }, mic);
}

/** Fakes the live endpoints. The returned object is what the server reports; change it during the test. */
async function fakeServer(page, start = {}) {
  const server = { state: "active", reason: null, version: 1, warnings: 0, starts: [] };
  await page.route("**/api/v1/agent/live", (route) => {
    if (route.request().method() === "POST") server.starts.push(route.request().postDataJSON());
    const json = route.request().method() === "POST"
      ? start.json || { id: "call1", sdp: "answer", conversation_id: "conv1", max_seconds: 180 } : { enabled: true, max_seconds: 180 };
    return route.fulfill({ status: route.request().method() === "POST" ? start.status || 200 : 200, json, headers: cors });
  });
  await page.route("**/api/v1/agent/live/call1", (route) => route.fulfill({ json: { ...server, starts: undefined }, headers: cors }));
  return server;
}

const say = (page, who, delta, start_ms, end_ms) => page.evaluate((m) => window.rtc.emit(m),
  { type: `session.${who === "me" ? "input" : "output"}_transcript.delta`, delta, start_ms, end_ms });

async function call(page) {
  await page.goto("/designer.html");
  await page.getByRole("button", { name: "שיחה חיה" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "התחלת שיחה" }).click();
}

test("without a provider key there is no call button and writing works", async ({ page }) => {
  const answered = page.waitForResponse("**/api/v1/agent/live");
  await page.goto("/designer.html");
  await answered;
  await expect(page.locator("#chat-in")).toBeEnabled();
  await expect(page.getByRole("button", { name: "שיחה חיה" })).toHaveCount(0);
});

test("nothing is recorded or sent before the customer agrees", async ({ page }) => {
  await fakeRtc(page);
  const server = await fakeServer(page);
  await page.goto("/designer.html");
  await page.getByRole("button", { name: "שיחה חיה" }).click();
  const dialog = page.getByRole("dialog", { name: "שיחה חיה עם נועה" });
  await expect(dialog).toContainText("OpenAI");
  expect(await axeViolations(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "שיחה חיה" })).toBeFocused();
  expect(server.starts).toEqual([]);
  expect(await page.evaluate(() => window.rtc.tracks.length)).toBe(0);
});

test("captions of both sides show during the call and stay after it", async ({ page }) => {
  await fakeRtc(page);
  const server = await fakeServer(page);
  await call(page);
  await expect(page.getByRole("button", { name: "סיום שיחה" })).toBeFocused();
  await expect(page.getByRole("timer")).toHaveText(/^2:5\d|3:00$/);
  await expect(page.locator("#chat-in")).toBeDisabled();
  await say(page, "me", "ומה הרו", 0, 900);
  await say(page, "noa", "אני", 800, 1000);
  await say(page, "me", "חב? <b>x</b>", 900, 1200);
  await say(page, "noa", " רואה חלון", 1000, 1300);
  await expect(page.locator(".msg.me")).toHaveText("ומה הרוחב? <b>x</b>");
  await expect(page.locator(".msg.noa").last()).toHaveText("אני רואה חלון");
  expect(await axeViolations(page)).toEqual([]);

  await page.getByRole("button", { name: "סיום שיחה" }).click();
  server.state = "ended"; server.reason = "customer";
  await expect(page.locator(".msg.note")).toContainText("השיחה הסתיימה");
  await expect(page.locator(".msg.me")).toHaveText("ומה הרוחב? <b>x</b>");
  await expect(page.locator("#chat-in")).toBeEnabled();
  expect(await page.evaluate(() => window.rtc.closed && window.rtc.tracks.every((t) => t.readyState === "ended"))).toBe(true);
});

test("a change made by Noa appears in the designer during the call", async ({ page }) => {
  await fakeRtc(page);
  const server = await fakeServer(page);
  await call(page);
  await expect(page.getByRole("button", { name: "סיום שיחה" })).toBeEnabled();
  // Same path as the server's tool: the design moves to version 2 behind the page's back.
  const id = new URL(page.url()).searchParams.get("id");
  const headers = { "X-Guest-Token": await page.evaluate((configId) => localStorage.getItem(`guest:${configId}`), id) };
  const res = await page.request.patch(`${API}/api/v1/configurations/${id}`, { headers,
    data: { expected_version: 1, op: "set_dimensions", args: { width: 2400, wall: 0 } } });
  expect(res.ok()).toBeTruthy();
  server.version = 2;
  await expect(page.locator('[data-dim="width"]')).toHaveValue("240");
  await expect(page.locator(".live")).toBeVisible();
});

test("the camera is off until asked for, and closes with the call", async ({ page }) => {
  await fakeRtc(page);
  await fakeServer(page);
  await call(page);
  const cam = page.getByRole("button", { name: "פתיחת מצלמה" });
  await expect(cam).toBeEnabled();
  expect(await page.evaluate(() => window.rtc.tracks.map((t) => t.kind))).toEqual(["audio"]);
  await cam.press("Enter");
  await expect(page.locator(".live video")).toBeVisible();
  const off = page.getByRole("button", { name: "סגירת מצלמה" });
  await expect(off).toHaveAttribute("aria-pressed", "true");
  expect(await axeViolations(page)).toEqual([]);
  await off.click();
  await expect(page.locator(".live video")).toBeHidden();
  expect(await page.evaluate(() => [window.rtc.video, window.rtc.tracks[1].readyState])).toEqual([null, "ended"]);
});

test("going off topic once shows a written warning, one time, and the call goes on", async ({ page }) => {
  await fakeRtc(page);
  const server = await fakeServer(page);
  await call(page);
  await expect(page.getByRole("button", { name: "סיום שיחה" })).toBeEnabled();
  server.warnings = 1;
  await expect(page.locator(".msg.note")).toContainText("בפעם הבאה היא תסתיים");
  await expect(page.locator("#sr-live")).toContainText("בפעם הבאה");
  await page.waitForResponse("**/agent/live/call1");
  await page.waitForResponse("**/agent/live/call1");
  await expect(page.locator(".msg.note")).toHaveCount(1);
  await expect(page.locator(".live")).toBeVisible();
});

for (const [reason, words] of [["off_topic", "רק לארונות ולנגרות"], ["time_limit", "הזמן של השיחה נגמר"], ["silence", "לא שמענו אתכם"], ["connection", "השיחה נותקה"]]) {
  test(`the server ends the call: ${reason}`, async ({ page }) => {
    await fakeRtc(page);
    const server = await fakeServer(page);
    await call(page);
    await expect(page.getByRole("button", { name: "סיום שיחה" })).toBeEnabled();
    server.state = "ended"; server.reason = reason;
    await expect(page.locator(".msgs .msg").last()).toContainText(words);
    await expect(page.locator("#sr-live")).toContainText(words);
    await expect(page.getByRole("button", { name: "שיחה חיה" })).toBeFocused();
  });
}

test("no microphone: a Hebrew explanation, and nothing is billed", async ({ page }) => {
  await fakeRtc(page, { mic: false });
  const server = await fakeServer(page);
  await call(page);
  await expect(page.locator(".msg.err")).toContainText("אין גישה למיקרופון");
  await expect(page.locator("#chat-in")).toBeEnabled();
  expect(server.starts).toEqual([]);
});

test("daily quota reached: the server's message, microphone released", async ({ page }) => {
  await fakeRtc(page);
  await fakeServer(page, { status: 429, json: { code: "live_quota", message: "השיחות החיות להיום נגמרו. אפשר להמשיך לכתוב לנועה." } });
  await call(page);
  await expect(page.locator(".msg.err")).toContainText("להיום נגמרו");
  expect(await page.evaluate(() => window.rtc.tracks[0].readyState)).toBe("ended");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });
  const box = (page, selector) => page.locator(selector).boundingBox();

  test("the designer fits the screen, and Noa opens over the panel with the wardrobe in view", async ({ page }) => {
    await page.goto("/designer.html");
    await expect(page.locator("#panel h1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    const stage = await box(page, ".stage"), panel = await box(page, ".panel");
    expect(stage.height).toBeGreaterThan(180);
    expect(panel.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
    const small = await page.locator("button:visible, input:visible, select:visible, summary:visible").evaluateAll((all) =>
      all.filter((el) => el.type !== "checkbox" && el.type !== "radio" && el.getBoundingClientRect().height < 43.5).map((el) => el.outerHTML.slice(0, 80)));
    expect(small).toEqual([]);
    expect(await axeViolations(page)).toEqual([]);

    await page.getByRole("button", { name: "פתיחת הצ'אט עם נועה" }).click();
    const chat = await box(page, ".chat");
    expect(chat.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
    await expect(page.locator("#chat-in")).toBeInViewport();
    expect(await axeViolations(page)).toEqual([]);
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`a call with the camera keeps captions and buttons in view (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await fakeRtc(page);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "wakeLock", { value: { request: async () => { window.awake = true; return { release: async () => { window.awake = false; } }; } } });
      });
      const server = await fakeServer(page);
      await page.goto("/designer.html");
      await page.getByRole("button", { name: "פתיחת הצ'אט עם נועה" }).click();
      await page.getByRole("button", { name: "שיחה חיה" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "התחלת שיחה" }).click();
      await page.getByRole("button", { name: "פתיחת מצלמה" }).click();
      await say(page, "noa", "אני רואה את הקיר. לפי הערכה הוא ברוחב של שלושה מטרים בערך.", 0, 900);
      await say(page, "me", "כן, בערך.", 2500, 3000);
      await expect(page.locator(".live video")).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".msg.me")).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: "סיום שיחה" })).toBeInViewport({ ratio: 1 });
      expect((await box(page, ".msgs")).height).toBeGreaterThan(150);
      expect(await axeViolations(page)).toEqual([]);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/call-${colorScheme}.png` });
      expect(await page.evaluate(() => window.awake)).toBe(true);
      await page.getByRole("button", { name: "סיום שיחה" }).click();
      server.state = "ended"; server.reason = "customer";
      await expect(page.locator(".msg.note")).toContainText("השיחה הסתיימה");
      expect(await page.evaluate(() => window.awake)).toBe(false);
    });
  }
});
