// Task 6: "צלמו לי את הקיר". Noa is scripted here (AI is off in e2e); the design changes go through the real server.
const zlib = require("zlib");
const { test, expect, axeViolations, API } = require("./fixtures");

/** A small real PNG (grey wall with a lighter niche) so the browser can decode and shrink it. */
function wallPng(w = 64, h = 48) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = [0];
    for (let x = 0; x < w; x++) { const niche = x > 12 && x < 52 && y > 6 && y < 40; row.push(...(niche ? [240, 236, 228] : [200, 194, 186])); }
    rows.push(Buffer.from(row));
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}

const PROPOSAL = (allowed) => ({
  wall: 1, width: { min: 230, max: 250, value: 240, allowed: allowed.width }, height: { min: 245, max: 255, value: 250, allowed: allowed.height },
  depth: { value: 60, seen: false, allowed: allowed.depth }, obstacles: ["שקע חשמל בצד ימין למטה"],
});

/** Script Noa: each call gets the next reply; the config in the answer is the server's real current state. */
async function scriptNoa(page, replies) {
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

test.beforeEach(async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
});

test("צילום הקיר: נועה מציעה מידות כהערכה, והארון משתנה רק אחרי אישור", async ({ page }) => {
  const calls = await scriptNoa(page, [
    (allowed) => ({ reply: "רואה גומחה בהירה עם שקע בצד ימין. אלה הערכות מהתמונה, לא מדידה. אשרו או תקנו לפני שאשנה.", proposal: PROPOSAL(allowed) }),
    () => ({ reply: "מעולה. שלוש הצעות שיתאימו לקיר:", choices: [
      { label: "אגוז כהה", appearance: { material: "walnut" } }, { label: "בלי ידיות", appearance: { handle: "push" } }] }),
  ]);
  const before = await config(page);

  await page.getByRole("button", { name: "ברבים" }).click();
  await page.locator("#noa-file").setInputFiles({ name: "wall.png", mimeType: "image/png", buffer: wallPng() });
  await expect(page.getByRole("img", { name: "תמונה 1" })).toBeVisible();
  await page.getByRole("button", { name: "שליחה" }).click();

  const card = page.getByRole("group", { name: "הערכה מהתמונה, לא מדידה" });
  await expect(card).toContainText("בערך 230 עד 250 ס״מ");
  await expect(card).toContainText("שקע חשמל");
  expect(calls[0].images).toHaveLength(1);
  expect(calls[0].images[0].media_type).toBe("image/jpeg");
  expect(calls[0].address).toBe("plural");
  expect((await config(page)).version).toBe(before.version);  // an estimate changes nothing

  expect(await axeViolations(page, { exclude: ["canvas"] })).toEqual([]);

  await card.getByRole("button", { name: "לתקן" }).click();
  const width = card.getByLabel("רוחב (ס״מ)");
  await expect(width).toBeFocused();
  await width.fill("235");
  await card.getByRole("button", { name: "לאשר את המידות" }).click();
  await expect(card).toContainText("המידות עודכנו בארון");
  await expect.poll(async () => (await config(page)).data.walls[0].width).toBe(2350);
  expect((await config(page)).data.height).toBe(2500);

  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1].message).toContain("אישרתי את המידות: רוחב 235");
  await page.getByRole("button", { name: "אגוז כהה" }).click();
  await expect(page.getByRole("button", { name: "אגוז כהה" })).toHaveAttribute("aria-pressed", "true");
  expect((await config(page)).data.material).toBe("walnut");
});

test("ביטול ההצעה משאיר את הארון כמו שהיה, ותמונה אפשר להסיר לפני שליחה", async ({ page }) => {
  await scriptNoa(page, [(allowed) => ({ reply: "אלה הערכות מהתמונה.", proposal: PROPOSAL(allowed) })]);
  const before = await config(page);
  const png = { name: "wall.png", mimeType: "image/png", buffer: wallPng() };
  await page.locator("#noa-file").setInputFiles([png, png]);
  await page.getByRole("button", { name: "הסרת תמונה 2" }).click();
  await expect(page.locator(".thumbs img")).toHaveCount(1);
  await page.getByRole("button", { name: "שליחה" }).click();
  await page.getByRole("button", { name: "לבטל" }).click();
  await expect(page.getByText("בוטל. הארון לא השתנה.")).toBeVisible();
  expect((await config(page)).version).toBe(before.version);
});
