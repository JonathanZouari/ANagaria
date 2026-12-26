// Task 6, part 2: live voice and video call with Noa. WebRTC and the microphone are replaced by a scripted fake,
// so the test drives the same events GPT-Live sends (transcripts, a delegation, close). The text agent is scripted
// too; the design changes go through the real server.
const { test, expect, axeViolations, API } = require("./fixtures");

/** Fake media and WebRTC: records what the page sends on the "oai-events" channel and lets the test push events. */
const FAKE_WEBRTC = () => {
  const sent = (window.__sent = []);
  window.__offers = 0;
  const canvasStream = () => {
    const c = Object.assign(document.createElement("canvas"), { width: 320, height: 240 });
    const g = c.getContext("2d");
    g.fillStyle = "#e9e3da"; g.fillRect(0, 0, 320, 240); g.fillStyle = "#8a6236"; g.fillRect(0, 200, 320, 40);
    return c.captureStream(5);
  };
  navigator.mediaDevices.getUserMedia = async (c) => {
    if (c.video) return canvasStream();
    const ctx = new AudioContext();
    return ctx.createMediaStreamDestination().stream;
  };
  window.RTCPeerConnection = class {
    constructor() { this.connectionState = "connecting"; window.__pc = this; }
    addTrack() {}
    addTransceiver() { return { sender: { replaceTrack: async (t) => { window.__videoTrack = t; } } }; }
    createDataChannel() {
      const ch = { readyState: "open", send: (d) => sent.push(JSON.parse(d)), onmessage: null };
      window.__push = (ev) => ch.onmessage({ data: JSON.stringify(ev) });
      return ch;
    }
    async createOffer() { window.__offers++; return { type: "offer", sdp: "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n" }; }
    async setLocalDescription() {}
    async setRemoteDescription(d) { window.__answer = d.sdp; this.connectionState = "connected"; }
    close() { this.connectionState = "closed"; window.__closedPc = true; }
  };
};

const PROPOSAL = (allowed) => ({
  wall: 1, width: { min: 300, max: 320, value: 310, allowed: allowed.width }, height: { min: 250, max: 260, value: 255, allowed: allowed.height },
  depth: { value: 60, seen: false, allowed: allowed.depth }, obstacles: ["שקע חשמל מימין למטה"],
});

async function scriptAgent(page, replies) {
  const calls = [];
  const options = await (await page.request.get(`${API}/api/v1/catalog/options`)).json();
  const allowed = Object.fromEntries(["width", "height", "depth"].map((k) => [k, options.constraints[k].map((v) => v / 10)]));
  await page.route("**/api/v1/agent/chat", async (route) => {
    const req = route.request(), body = req.postDataJSON();
    calls.push(body);
    const conf = await (await page.request.get(`${API}/api/v1/configurations/${body.config_id}`,
      { headers: { "x-guest-token": req.headers()["x-guest-token"] || "" } })).json();
    const r = replies[calls.length - 1](allowed);
    await route.fulfill({ json: { conversation_id: "c1", changed: false, config: conf, proposal: null, choices: null, ...r } });
  });
  return calls;
}

async function config(page) {
  const id = new URL(page.url()).searchParams.get("id");
  const token = await page.evaluate((i) => localStorage.getItem(`guest:${i}`), id);
  return (await page.request.get(`${API}/api/v1/configurations/${id}`, { headers: { "x-guest-token": token || "" } })).json();
}

const sent = (page) => page.evaluate(() => window.__sent);
const push = (page, ev) => page.evaluate((e) => window.__push(e), ev);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(FAKE_WEBRTC);
  await page.route("**/api/v1/live/session", (route) => route.fulfill({ json: { sdp: "v=0\r\ns=answer\r\n", max_seconds: 600 } }));
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await page.getByRole("button", { name: "ברבים" }).click();
});

test("שיחה חיה: תמלול, העברת בקשה לנועה עם תמונה מהמצלמה, כרטיס הערכה ואישור", async ({ page }) => {
  const calls = await scriptAgent(page, [
    (allowed) => ({ reply: "לפי התמונה הגומחה ברוחב 300 עד 320 ס״מ. אשרו או תקנו בכרטיס.", proposal: PROPOSAL(allowed) }),
    () => ({ reply: "המידות עודכנו. הנה שלוש הצעות לגימור." }),
  ]);
  const before = await config(page);

  const sessionReq = page.waitForRequest("**/api/v1/live/session");
  await page.getByRole("button", { name: "שיחה עם נועה בקול ובווידאו" }).click();
  const body = (await sessionReq).postDataJSON();
  expect(body.sdp.startsWith("v=0")).toBe(true);
  expect(body.address).toBe("plural");
  expect(body).not.toHaveProperty("key");
  const bar = page.getByRole("region", { name: "שיחה עם נועה" });
  await expect(bar).toContainText("בשיחה עם נועה");
  await expect(page.getByRole("button", { name: "סיום שיחה" })).toBeFocused();
  await expect(page.locator("#noa-auto")).toHaveCount(0);  // the browser voice is off during a call

  // camera on: the frame track goes to the call
  await page.getByRole("button", { name: "מצלמה" }).click();
  await expect(page.getByRole("button", { name: "כיבוי מצלמה" })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => !!window.__videoTrack)).toBe(true);
  await page.waitForFunction(() => document.querySelector(".call-cam video")?.videoWidth > 0);

  // the two speakers overlap: each keeps its own bubble
  await push(page, { type: "session.input_transcript.delta", delta: "גובה התקרה מאתיים" });
  await push(page, { type: "session.output_transcript.delta", delta: "יופי" });
  await push(page, { type: "session.input_transcript.delta", delta: " שישים, תעריכי את הקיר" });
  await expect(page.locator(".msg.me.live")).toHaveText("גובה התקרה מאתיים שישים, תעריכי את הקיר");
  await expect(page.locator(".msg.noa.live")).toHaveText("יופי");

  // GPT-Live delegates: the text agent gets the customer's words and one camera frame
  await push(page, { type: "session.delegation.created", delegation: { id: "item_1", type: "delegation", target: "client" } });
  const card = page.getByRole("group", { name: "הערכה מהתמונה, לא מדידה" });
  await expect(card).toContainText("בערך 300 עד 320 ס״מ");
  expect(calls[0].message).toContain("[בשיחה קולית]");
  expect(calls[0].message).toContain("גובה התקרה מאתיים שישים, תעריכי את הקיר");
  expect(calls[0].images).toHaveLength(1);
  expect(calls[0].images[0].media_type).toBe("image/jpeg");
  await expect(page.getByRole("img", { name: "תמונה 1 שנשלחה לנועה" })).toBeVisible();
  // the result goes back to the call for Noa to say, tied to the delegation
  await expect.poll(async () => (await sent(page)).find((e) => e.type === "session.commentary.append")).toMatchObject({
    delegation_id: "item_1", content: expect.stringContaining("לפי התמונה הגומחה ברוחב 300 עד 320"),
  });
  expect((await config(page)).version).toBe(before.version);  // nothing changes before approval

  // GPT-Live delegates the same request again with nothing new said: no second agent call, no second frame
  await push(page, { type: "session.delegation.created", delegation: { id: "item_2", type: "delegation", target: "client" } });
  await expect.poll(async () => (await sent(page)).find((e) => e.delegation_id === "item_2")?.content).toContain("אין בקשה חדשה");
  expect(calls).toHaveLength(1);
  await expect(page.locator(".est")).toHaveCount(1);

  expect(await axeViolations(page, { exclude: ["canvas", ".call-cam"] })).toEqual([]);

  // approve on the card: the server's design changes, and the follow-up is spoken in the call
  await card.getByRole("button", { name: "לאשר ולעדכן את הארון" }).click();
  await expect(card).toContainText("המידות עודכנו בארון");
  const after = await config(page);
  expect(after.data.walls[0].width).toBe(3100);
  expect(after.data.height).toBe(2550);
  await expect.poll(async () => (await sent(page)).filter((e) => e.type === "session.commentary.append").length).toBe(3);

  // mute, then hang up
  await page.getByRole("button", { name: "השתקה" }).click();
  await expect(page.getByRole("button", { name: "ביטול השתקה" })).toHaveAttribute("aria-pressed", "true");
  expect((await sent(page)).some((e) => e.type === "session.input_audio.mute")).toBe(true);
  await page.getByRole("button", { name: "סיום שיחה" }).click();
  await push(page, { type: "session.closed", reason: "close_requested" });
  await expect(page.getByRole("button", { name: "שיחה עם נועה בקול ובווידאו" })).toBeFocused();
  expect((await sent(page)).some((e) => e.type === "session.close")).toBe(true);
  expect(await page.evaluate(() => window.__closedPc)).toBe(true);
  await expect(page.locator(".msg.noa").last()).toContainText("השיחה עם נועה הסתיימה");
  await expect(page.locator("#noa-auto")).toHaveCount(1);
});

test("שיחה חיה: כשהשרת לא זמין, מופיעה הודעה ואפשר להמשיך בכתב", async ({ page }) => {
  await page.unroute("**/api/v1/live/session");
  await page.route("**/api/v1/live/session", (route) => route.fulfill({ status: 503,
    json: { code: "live_unavailable", message: "השיחה עם נועה לא זמינה כרגע. אפשר לכתוב לה בצ'אט." } }));
  await page.getByRole("button", { name: "שיחה עם נועה בקול ובווידאו" }).click();
  await expect(page.locator(".msg.err")).toContainText("השיחה עם נועה לא זמינה כרגע");
  await expect(page.getByRole("region", { name: "שיחה עם נועה" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "שיחה עם נועה בקול ובווידאו" })).toBeFocused();
  expect(await page.evaluate(() => window.__closedPc)).toBe(true);  // the half-open connection was released
});

test("שיחה חיה: מקלדת בלבד", async ({ page }) => {
  await page.getByRole("button", { name: "שיחה עם נועה בקול ובווידאו" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "סיום שיחה" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "מצלמה" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "השתקה" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "ביטול השתקה" })).toBeFocused();  // focus survives the redraw
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await push(page, { type: "session.closed", reason: "close_requested" });
  await expect(page.getByRole("button", { name: "שיחה עם נועה בקול ובווידאו" })).toBeFocused();
});

test("צילום: המצלמה נפתחת בחלון עם תצוגה חיה, והתמונה מצטרפת להודעה לנועה", async ({ page }) => {
  await page.getByRole("button", { name: "צילום", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "צילום לנועה" });
  await expect(dlg).toBeVisible();
  await page.waitForFunction(() => document.querySelector(".snap-view")?.videoWidth > 0);
  await expect(dlg.getByRole("button", { name: "צלם" })).toBeFocused();
  expect(await axeViolations(page)).toEqual([]);
  await dlg.getByRole("button", { name: "צלם" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByRole("img", { name: "תמונה 1" })).toBeVisible();
  await expect(page.getByLabel("הודעה לנועה")).toBeFocused();  // ready to add a few words and send
  // Escape closes without a photo
  await page.getByRole("button", { name: "צילום", exact: true }).click();
  await expect(dlg).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(page.locator(".thumbs img")).toHaveCount(1);
});

test("שיחה חיה: כפתור שיחת וידאו ליד הצילום, ו'צלם לנועה' שולח את מה שהמצלמה רואה", async ({ page }) => {
  const calls = await scriptAgent(page, [
    () => ({ reply: "רואה קיר בהיר עם גומחה ושקע מימין. מה גובה התקרה?" }),
  ]);
  await page.getByRole("button", { name: "שיחת וידאו עם נועה" }).click();
  await expect(page.getByRole("region", { name: "שיחה עם נועה" })).toContainText("בשיחה עם נועה");
  await expect(page.getByRole("button", { name: "צלם לנועה" })).toHaveCount(0);  // only with the camera on
  await page.getByRole("button", { name: "מצלמה" }).click();
  await page.waitForFunction(() => document.querySelector(".call-cam video")?.videoWidth > 0);
  await push(page, { type: "session.input_transcript.delta", delta: "זה המקום של הארון" });
  await page.getByRole("button", { name: "צלם לנועה" }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].images).toHaveLength(1);
  expect(calls[0].message).toContain("הלקוח צילם לך עכשיו במצלמה");
  expect(calls[0].message).toContain("זה המקום של הארון");
  await expect(page.getByRole("img", { name: "תמונה 1 שנשלחה לנועה" })).toBeVisible();
  await expect.poll(async () => (await sent(page)).find((e) => e.type === "session.commentary.append")?.content).toContain("מה גובה התקרה");
});
