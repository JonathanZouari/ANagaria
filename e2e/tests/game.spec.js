// Carpenter's Tetris (task 33): a whole level by keyboard, refusal of an overlap, dragging, and a phone.
const { test, expect, axeViolations } = require("./fixtures");

// The known three-star layout for the first level: [part name, board, x, y, turned], in millimetres.
const SMALL = [["דופן", 0, 900, 790, 0], ["דופן", 0, 0, 790, 0], ["תקרה", 0, 0, 395, 0], ["תקרה", 0, 764, 0, 0],
  ["מדף", 0, 764, 395, 0], ["מדף", 0, 0, 0, 0], ["מדף", 0, 1528, 0, 1]];

async function playByKeyboard(page, [name, , x, y, turned]) {
  await page.locator("#tray button", { hasText: name }).first().press("Enter");
  const held = page.locator(".piece.held");
  await expect(held).toBeFocused();
  if (turned) await page.keyboard.press("r");
  for (const [key, mm] of [["ArrowRight", x], ["ArrowDown", y]]) {
    for (let i = 0; i < Math.floor(mm / 100); i++) await page.keyboard.press(`Shift+${key}`);
    for (let i = 0; i < Math.round((mm % 100) / 10); i++) await page.keyboard.press(key);
  }
  await page.keyboard.press("Enter");
  await expect(held).toHaveCount(0);
}

test("טטריס: רמה שלמה במקלדת, שלושה כוכבים ושיא אישי", async ({ page }) => {
  await page.goto("/start.html");
  await page.getByRole("link", { name: "טטריס של נגרים" }).click();
  await expect(page).toHaveURL(/game\.html/);
  expect(await axeViolations(page)).toEqual([]);
  for (const part of SMALL) await playByKeyboard(page, part);
  await expect(page.getByRole("img", { name: "3 מתוך 3 כוכבים" })).toBeVisible();
  await expect(page.locator("#result")).toContainText("שיא אישי חדש");
  expect(await axeViolations(page)).toEqual([]);
  await page.setViewportSize({ width: 375, height: 812 });  // turning to a narrow screen redraws the boards
  await expect(page.locator("#result")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.screenshot({ path: "test-results/game-done.png", fullPage: true });
  await page.reload();
  await expect(page.locator("#best")).toContainText("השיא שלכם");
});

test("טטריס: חלק לא מונח על חלק אחר, ו-Escape ו-Delete מחזירים", async ({ page }) => {
  await page.goto("/game.html");
  await playByKeyboard(page, SMALL[5]);
  await page.locator("#tray button", { hasText: "דופן" }).press("Enter");
  await page.keyboard.press("Enter");  // on top of the shelf
  await expect(page.locator(".piece.held.bad")).toHaveCount(1);
  await expect(page.locator("#progress")).toContainText("הונחו 1 מתוך 7");
  await page.keyboard.press("Delete");
  await expect(page.locator(".piece")).toHaveCount(1);
  await page.locator(".piece").press("Enter");  // pick the placed part up again
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Escape");
  await expect(page.locator(".piece")).toHaveAttribute("aria-label", /0 ס״מ לאורך, 0 ס״מ לרוחב/);
});

test("טטריס: גרירה בעכבר מניחה, וגרירה אל מחוץ ללוח מחזירה", async ({ page }) => {
  await page.goto("/game.html");
  const chip = page.locator("#tray button", { hasText: "דופן" });
  const board = await page.locator("[data-board='0']").boundingBox();
  const drag = async (x, y) => {
    await chip.scrollIntoViewIfNeeded();
    const c = await chip.boundingBox();
    await page.mouse.move(c.x + 10, c.y + 10);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 8 });
    await page.mouse.up();
  };
  await drag(5, 5);
  await expect(page.locator(".piece")).toHaveCount(0);
  await drag(board.x + board.width * 0.2, board.y + board.height * 0.2);
  await expect(page.locator(".piece:not(.held)")).toHaveCount(1);
});

test("טטריס: בטלפון כהה הלוחות עומדים, בלי גלילה לרוחב, ונגיעה מניחה", async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, colorScheme: "dark", baseURL: info.project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/game.html");
  await page.locator("#tray button", { hasText: "דופן" }).tap();
  await expect(page.locator(".piece.held")).toHaveCount(1);
  const board = await page.locator("[data-board='1']").boundingBox();
  expect(board.height).toBeGreaterThan(board.width);
  await page.locator("[data-board='1'] .wood").tap({ position: { x: board.width * 0.7, y: board.height * 0.7 } });
  await expect(page.locator("[data-board='1'] .piece:not(.held)")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(await axeViolations(page)).toEqual([]);
  await page.screenshot({ path: "test-results/game-phone.png" });
  await context.close();
});

test("טטריס: מגע אמיתי גורר חלק מונח בלי לגלול, ואצבע שנייה לא מניחה", async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, baseURL: info.project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/game.html");
  await page.locator("#tray button", { hasText: "מדף" }).tap();
  const board = page.locator("[data-board='0']");
  await board.scrollIntoViewIfNeeded();
  await page.locator("[data-board='0'] .wood").tap({ position: { x: 220, y: 240 } });  // clear of the held part
  const piece = page.locator(".piece");
  await expect(piece).toHaveCount(1);
  const from = await piece.boundingBox(), scroll = await page.evaluate(() => scrollY);
  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  await touch("touchStart", from.x + 20, from.y + 20);
  for (let i = 1; i <= 8; i++) await touch("touchMove", from.x + 20 + i * 12, from.y + 20 + i * 12);
  await page.evaluate(() => dispatchEvent(new PointerEvent("pointerup", { pointerId: 999 })));  // another finger
  await expect(page.locator(".piece.held")).toHaveCount(1);
  await touch("touchEnd");
  await expect(page.locator(".piece:not(.held)")).toHaveCount(1);
  expect((await page.locator(".piece").boundingBox()).x).toBeGreaterThan(from.x + 40);
  expect(await page.evaluate(() => scrollY)).toBe(scroll);
  await context.close();
});

test("טטריס: לחיצה של קורא מסך וכפתורי הזזה, והתוצאה חוזרת אחרי ביטול", async ({ page }) => {
  await page.goto("/game.html");
  for (const part of SMALL) await playByKeyboard(page, part);
  await page.locator(".piece").first().evaluate((el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await expect(page.locator(".piece.held")).toHaveCount(1);
  await expect(page.locator("#result")).toBeHidden();
  const down = page.getByRole("button", { name: "הזזה למטה 5 ס״מ" });
  await down.click();
  await expect(down).toBeFocused();
  await page.locator(".piece.held").press("Escape");
  await expect(page.locator("#result")).toBeVisible();
});
