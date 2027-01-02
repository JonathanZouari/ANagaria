// Task 34: a QR sticker for every board, and the page a scan opens.
const path = require("path");
const { test, expect, axeViolations, loginAsAdmin, API } = require("./fixtures");

const JSQR = path.join(__dirname, "..", "vendor", "jsQR.js");
const CUSTOMER = { name: "לקוחה לדוגמה", phone: "050-1234567", password: "secret-pass-1" };
let n = 0;

/** A walk-in closet with drawers, submitted and approved, through the API. Returns the order id. */
async function approvedOrder(request) {
  const json = async (res) => { expect(res.ok(), await res.text()).toBeTruthy(); return res.json(); };
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const me = await json(await request.post(`${API}/api/v1/auth/register`,
    { data: { ...CUSTOMER, email: `stickers-${Date.now()}-${++n}@example.com` } }));
  let conf = await json(await request.post(`${API}/api/v1/configurations`, { data: { category: "walkin" }, headers: auth(me.token) }));
  conf = await json(await request.patch(`${API}/api/v1/configurations/${conf.id}`,
    { data: { expected_version: conf.version, op: "apply_template", args: { name: "mixed" } }, headers: auth(me.token) }));
  const order = await json(await request.post(`${API}/api/v1/configurations/${conf.id}/submit`, { data: { expected_version: conf.version }, headers: auth(me.token) }));
  const admin = await json(await request.post(`${API}/api/v1/auth/login`,
    { data: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD } }));
  await json(await request.post(`${API}/api/v1/admin/orders/${order.id}/review`, { data: {}, headers: auth(admin.token) }));
  return order.id;
}

/** Reads a QR the way a phone would: from the pixels on the screen. */
async function decode(page, locator) {
  const png = (await locator.screenshot()).toString("base64");
  if (!(await page.evaluate(() => !!window.jsQR))) await page.addScriptTag({ path: JSQR });
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width * 3;
    c.height = img.height * 3;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, c.width, c.height);
    return window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data ?? null;
  }, png);
}

const lit = (page) => page.locator("#stage");

test("מדבקות: אחת לכל לוח, QR שנקרא, בלי פרטי לקוח, ודף A4 לכל 24", async ({ page }) => {
  const id = await approvedOrder(page.request);
  await loginAsAdmin(page);
  await page.goto(`/admin.html?order=${id}&cutlist=1`);
  await page.getByRole("link", { name: "מדבקות QR" }).click();
  const stickers = page.locator(".sticker:not(.blank)");
  await expect(stickers.first()).toBeVisible();
  const cut = await page.evaluate(async ([api, order]) => (await fetch(`${api}/api/v1/admin/orders/${order}/cutlist`,
    { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })).json(), [API, id]);
  await expect(stickers).toHaveCount(cut.board_count);

  for (const i of [0, Math.floor(cut.board_count / 2), cut.board_count - 1]) {
    const code = await stickers.nth(i).getAttribute("data-code");
    const url = new URL(await decode(page, stickers.nth(i).locator("svg")));
    expect(url.pathname).toBe("/admin.html");
    expect(Object.fromEntries(url.searchParams)).toEqual({ order: String(id), v: String(cut.version), r: String(cut.constraints_version), part: code });
  }
  await expect(page.locator(".sheets")).not.toContainText(CUSTOMER.name);
  expect(await axeViolations(page)).toEqual([]);

  const pdfPages = async () => (await page.pdf({ preferCSSPageSize: true })).toString("latin1").match(/\/Type\s*\/Page\b/g).length;
  await expect(page.locator(".sheet")).toHaveCount(Math.ceil(cut.board_count / 24));
  expect(await pdfPages()).toBe(Math.ceil(cut.board_count / 24));
  const size = await stickers.first().boundingBox();  // 70 × 37 mm at 96 dpi
  expect(Math.round(size.width)).toBe(265);
  expect(Math.round(size.height)).toBe(140);

  await page.evaluate(() => { document.documentElement.dataset.size = "1.3"; });  // large text must not enlarge the labels
  expect(await pdfPages()).toBe(Math.ceil(cut.board_count / 24));
  await page.evaluate(() => { delete document.documentElement.dataset.size; });

  await page.getByLabel("המדבקה הפנויה הראשונה בדף").fill("23");  // a half used sheet
  await expect(page.locator(".sticker.blank")).toHaveCount(22);
  await expect(page.locator(".sheet")).toHaveCount(Math.ceil((cut.board_count + 22) / 24));
  expect(await pdfPages()).toBe(Math.ceil((cut.board_count + 22) / 24));
});

test("סריקה: רק לנגר, נפתחת על החלק, מגירה, הרכבה שנשמרת ומדבקה ישנה", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });  // the endless sparkle would keep the axe helper waiting
  const id = await approvedOrder(page.request);
  const scan = `/admin.html?order=${id}&v=1&r=1&part=W1-SIDE1`;
  await page.goto(scan);
  await expect(page.getByText("האזור הזה לנגר בלבד")).toBeVisible();
  await expect(page.locator("#stage")).toHaveCount(0);

  await loginAsAdmin(page);
  await page.goto(`/admin.html?order=${id}&cutlist=1`);
  const version = (await page.getByRole("heading", { name: /רשימת חיתוך/ }).textContent()).match(/גרסה (\d+)/)[1];
  const rules = (await page.getByText(/כללי מידות: גרסה/).textContent()).match(/גרסה (\d+)/)[1];
  const url = (code, v = version) => `/admin.html?order=${id}&v=${v}&r=${rules}&part=${code}`;

  await page.goto(url("W1-SIDE1"));
  await expect(lit(page)).toHaveAttribute("data-code", "W1-SIDE1");
  await expect(page.locator("#stage canvas")).toBeVisible();
  await expect(page.locator("#part-where")).toContainText("בצד שמאל");
  await expect(page.locator("main")).not.toContainText(CUSTOMER.name);
  await expect(page.locator("main")).not.toContainText(CUSTOMER.phone);

  await page.getByRole("button", { name: "סימון כהורכב" }).click();
  await expect(page.locator("#progress-text")).toContainText("הורכבו 1 מתוך");
  await page.reload();
  await expect(page.locator("#progress-text")).toContainText("הורכבו 1 מתוך");
  await page.getByRole("button", { name: "הבא" }).click();
  await expect(lit(page)).not.toHaveAttribute("data-code", "W1-SIDE1");
  expect(page.url()).toContain(`part=${await lit(page).getAttribute("data-code")}`);

  await page.getByLabel("קוד החלק").fill("w9 top");
  await page.getByRole("button", { name: "הצגת החלק" }).click();
  await expect(page.getByText("אין חלק עם הקוד הזה")).toBeVisible();
  const drawer = await page.evaluate(async ([api, order]) => {
    const cut = await (await fetch(`${api}/api/v1/admin/orders/${order}/cutlist`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })).json();
    return cut.boards.flatMap((b) => b.pieces).find((p) => p.kind === "drawer_back")?.code;
  }, [API, id]);
  await page.getByLabel("קוד החלק").fill(drawer);
  await page.getByRole("button", { name: "הצגת החלק" }).click();
  await expect(lit(page)).toHaveAttribute("data-code", drawer);
  await expect(page.locator("#part-where")).toContainText("מגירה 1 מלמטה, גב");
  expect(await axeViolations(page)).toEqual([]);

  await page.goto(url("W1-SIDE1", Number(version) + 1));
  await expect(page.getByRole("alert").first()).toContainText("יש להדפיס מדבקות חדשות");
  await expect(page.locator("#stage")).toHaveCount(0);
  await page.goto(url("W1-C99-SH1"));
  await expect(page.getByRole("alert").first()).toContainText("לא קיים");
});

test("טלפון, מצב כהה: כל החלקים הורכבו והארון מתעורר", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 812 });
  const id = await approvedOrder(page.request);
  await loginAsAdmin(page);
  await page.goto(`/admin.html?order=${id}&cutlist=1`);
  const codes = await page.evaluate(async ([api, order]) => {
    const cut = await (await fetch(`${api}/api/v1/admin/orders/${order}/cutlist`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })).json();
    localStorage.setItem(`nagaria-assembled-${order}-${cut.version}`, JSON.stringify(cut.boards.flatMap((b) => b.pieces).slice(1).map((p) => p.code)));
    return { first: cut.boards[0].pieces[0].code, v: cut.version, r: cut.constraints_version };
  }, [API, id]);
  await page.goto(`/admin.html?order=${id}&v=${codes.v}&r=${codes.r}&part=${codes.first}`);
  await page.getByRole("button", { name: "סימון כהורכב" }).click();
  await expect(page.locator("#progress-text")).toContainText("הארון התעורר");
  await expect(page.locator("#stage.alive")).toBeVisible();
  await expect(page.locator(".sparkle")).toBeHidden();  // no movement for those who asked for none
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  expect(await axeViolations(page)).toEqual([]);
  await page.screenshot({ path: "test-results/part-phone.png", fullPage: true });
});
