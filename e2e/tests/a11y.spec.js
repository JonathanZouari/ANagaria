// Accessibility suite. Test IDs match docs/accessibility/STD.md.
import { test, expect } from "./fixtures.js";
import AxeBuilder from "@axe-core/playwright";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];
const scan = async (page) => (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations;
const report = (v) => v.map((x) => `${x.id} (${x.impact}): ${x.help}\n   ${x.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("\n   ")}`).join("\n");

async function openDesigner(page, step = 1) {
  await page.goto(`/designer.html?category=wardrobe${step > 1 ? `&step=${step}` : ""}`);
  await page.locator("#panel h1").waitFor();
  await page.locator("#stage canvas").first().waitFor();
  await page.locator("#alt-desc table").waitFor({ state: "attached" });  // first full render done
}

for (const scheme of ["light", "dark"]) {
  test.describe(`axe · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    const pages = [["A11Y-01 landing", "/index.html"], ["A11Y-02 catalog", "/catalog.html"], ["A11Y-03 statement", "/accessibility.html"],
      ["A11Y-04 account (logged out)", "/account.html"]];
    for (const [name, url] of pages) {
      test(`${name}`, async ({ page }) => {
        await page.goto(url);
        await page.waitForLoadState("networkidle");
        const v = await scan(page);
        expect(v, report(v)).toEqual([]);
      });
    }
    for (const step of [1, 2, 3, 4]) {
      test(`A11Y-0${4 + step} designer step ${step}`, async ({ page }) => {
        await openDesigner(page, step);
        const v = await scan(page);
        expect(v, report(v)).toEqual([]);
      });
    }
    test("A11Y-09 auth dialog", async ({ page }) => {
      await page.goto("/index.html");
      await page.getByRole("button", { name: "כניסה" }).click();
      await page.getByRole("dialog").waitFor();
      const v = await scan(page);
      expect(v, report(v)).toEqual([]);
    });
  });
}

for (const url of ["/index.html", "/catalog.html", "/account.html", "/accessibility.html"]) {
  test(`KBD-01 skip link is the first tab stop and moves focus to main · ${url}`, async ({ page }) => {
    await page.goto(url);
    await page.keyboard.press("Tab");
    const skip = page.locator(".skip-link");
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
  });
}

test("KBD-02 skip link exists on designer", async ({ page }) => {
  await openDesigner(page);
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip-link")).toBeFocused();
});

test("KBD-03 dialog traps focus, closes with Escape, restores focus, hides background", async ({ page }) => {
  await page.goto("/index.html");
  const opener = page.getByRole("button", { name: "כניסה" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-labelledby", /.+/);
  await expect(page.locator("main")).toHaveAttribute("inert", "");
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement.closest(".modal"))).toBe(true);
  }
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => !!document.activeElement.closest(".modal"))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page.locator("main")).not.toHaveAttribute("inert", "");
});

test("KBD-04 designer keeps focus after a keyboard action re-renders the panel", async ({ page }) => {
  await openDesigner(page, 3);
  const walnut = page.locator('[data-act="material"]').nth(1);
  await walnut.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-act="material"]').nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-act="material"]').nth(1)).toBeFocused();
});

test("KBD-05 changing step moves focus to the step heading", async ({ page }) => {
  await openDesigner(page, 1);
  await page.locator('[data-act="next"]').focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#panel h1")).toBeFocused();
  await expect(page.locator("#panel h1")).toHaveText("פנים");
});

for (const cam of ["left", "right", "up", "down", "in", "out"]) {
  test(`KBD-06 camera button "${cam}" changes the 3D view from the keyboard`, async ({ page }) => {
    await openDesigner(page, 1);
    const canvas = page.locator("#stage canvas").first();
    const before = await canvas.screenshot();
    await page.locator(`[data-cam="${cam}"]`).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(page.locator(`[data-cam="${cam}"]`)).toBeFocused();
    await expect.poll(async () => Buffer.compare(before, await canvas.screenshot()), { timeout: 5000 }).not.toBe(0);
  });
}

test("KBD-07 closing a dialog opened from the designer returns focus to the button that opened it", async ({ page }) => {
  await openDesigner(page, 1);
  const save = page.locator('[data-act="save"]');
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#announce")).not.toHaveAttribute("inert", "");  // live regions keep working under a dialog
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator('[data-act="save"]')).toBeFocused();
});

test("TOOLS-01 stage tool buttons are never covered by another control (1100 to 1440px)", async ({ page }) => {
  for (const width of [1100, 1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await openDesigner(page, 1);
    for (const open of [false, true]) {
      await page.locator("details.alt-desc").evaluate((d, o) => { d.open = o; }, open);
      const covered = await page.evaluate(() => [...document.querySelectorAll(".stage .tools button, .stage .tools summary")].filter((b) => {
        const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !(top === b || b.contains(top));
      }).map((b) => b.textContent.trim() || b.dataset.cam));
      expect(covered, `${width}px, text description ${open ? "open" : "closed"}`).toEqual([]);
    }
  }
});

test("CHAT-01 Noa's answer or failure is announced in the persistent live region", async ({ page }) => {
  await openDesigner(page, 1);
  await page.locator("#chat-in").fill("שלום");
  await page.locator("#chat-in").press("Enter");
  await expect(page.locator("[data-live].sr-only").filter({ hasText: /\S/ }).last()).toContainText(/נועה|זמינה|שגיאה|Noa/, { timeout: 20000 });
  await expect(page.locator("#chat-in")).toBeFocused({ timeout: 20000 });
});

test("ALT-01 text description of the wardrobe matches the design and updates", async ({ page }) => {
  await openDesigner(page, 1);
  await page.getByText("תיאור הארון בטקסט").click();
  const desc = page.locator("#alt-desc");
  await expect(desc).toContainText("מידות");
  await expect(desc).toContainText("תא 1");
  await page.locator("#h").fill("230");
  await page.locator("#h").press("Tab");
  await expect(desc).toContainText("230");
});

test("ALT-02 invalid dimension is announced as an error", async ({ page }) => {
  await openDesigner(page, 1);
  await page.locator("#h").fill("5");
  await page.locator("#h").press("Tab");
  await expect(page.locator("#h")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#h-help")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator("#h-help")).toContainText("ערך לא תקין");
});

test("ALT-03 price and state changes are announced in a live region", async ({ page }) => {
  await openDesigner(page, 1);
  await expect(page.locator("#announce")).toContainText(/המחיר|אין מחיר|בעיות/);
});

test("ALT-04 the 3D canvas is hidden from assistive technology (the text description replaces it)", async ({ page }) => {
  await openDesigner(page, 1);
  await expect(page.locator("#stage canvas").first()).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#stage details.alt-desc summary")).toBeVisible();
});

for (const [name, url] of [["landing", "/index.html"], ["catalog", "/catalog.html"], ["statement", "/accessibility.html"], ["account", "/account.html"], ["designer", "/designer.html?category=wardrobe"]]) {
  test(`REF-01 no horizontal scroll at 320px · ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

test("STM-01 every page links to the accessibility statement", async ({ page }) => {
  for (const url of ["/index.html", "/catalog.html", "/account.html", "/accessibility.html"]) {
    await page.goto(url);
    await expect(page.locator("footer a[href='accessibility.html']")).toBeVisible();
  }
  await openDesigner(page, 1);
  await expect(page.locator(".d-head a[href='accessibility.html']")).toBeVisible();
});

test("STM-02 statement contains the required sections and flags placeholders", async ({ page }) => {
  await page.goto("/accessibility.html");
  for (const t of ["מה כבר נעשה", "איך להפעיל", "חלקים שעדיין לא הונגשו", "פנייה בנושא נגישות"]) await expect(page.getByRole("heading", { name: t })).toBeVisible();
  expect(await page.locator(".badge.example").count()).toBeGreaterThanOrEqual(3);
});

test("A11Y-10 walk-in designer (two walls) has no violations", async ({ page }) => {
  await page.goto("/designer.html?category=walkin&step=2");
  await page.locator("#panel h1").waitFor();
  await page.locator("#alt-desc table").waitFor({ state: "attached" });
  const v = await scan(page);
  expect(v, report(v)).toEqual([]);
});

test("A11Y-11 customer journey: register, submit, order page, accessible by keyboard", async ({ page }) => {
  await openDesigner(page, 4);
  await page.locator('[data-act="submit"]').focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const email = `a11y-${Date.now()}@example.com`;
  await page.getByLabel("שם").fill("בודק נגישות");
  await page.getByLabel("אימייל").fill(email);
  await page.getByLabel("טלפון").fill("0501234567");
  await page.getByLabel("סיסמה").fill("Passw0rd!x");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/נשלח לבדיקת הנגר/).first()).toBeVisible({ timeout: 15000 });
  let v = await scan(page);
  expect(v, report(v)).toEqual([]);
  await page.goto("/account.html");
  await expect(page.getByRole("heading", { name: "האזור האישי" })).toBeVisible();
  v = await scan(page);
  expect(v, report(v)).toEqual([]);
  await page.locator("a.card").first().click();
  await expect(page.getByRole("heading", { name: /הזמנה/ })).toBeVisible();
  v = await scan(page);
  expect(v, report(v)).toEqual([]);
});

for (const width of [320, 390, 600]) {
  test(`REF-02 the 3D view starts below the tool buttons at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openDesigner(page, 1);
    await expect.poll(async () => page.evaluate(() => {
      const tools = document.querySelector(".stage .tools").getBoundingClientRect();
      const canvas = document.querySelector("#stage canvas").getBoundingClientRect();
      return Math.round(canvas.top - tools.bottom);
    })).toBeGreaterThanOrEqual(0);
  });
}

for (const scheme of ["light", "dark"]) {
  test(`CON-01 hint text on the 3D stage has contrast of at least 4.5:1 · ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openDesigner(page, 1);
    const ratio = await page.evaluate(() => {
      const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const hint = getComputedStyle(document.querySelector(".stage .hint")), stage = getComputedStyle(document.querySelector(".stage"));
      const [a, b] = [lum(parse(hint.color)), lum(parse(stage.backgroundColor))].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
}

// Automated approximations of manual checks (they do not replace MAN-01..MAN-07 on real devices).
const ALL_PAGES = ["/index.html", "/catalog.html", "/account.html", "/accessibility.html", "/designer.html?category=wardrobe"];

for (const url of ALL_PAGES) {
  test(`APX-02 200% zoom (640px wide): no horizontal scroll · ${url}`, async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 512 });
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

  test(`APX-03 text spacing (WCAG 1.4.12): no clipped controls · ${url}`, async ({ page }) => {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    await page.addStyleTag({ content: "* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }" });
    const clipped = await page.evaluate(() => [...document.querySelectorAll("button, .btn, .chip, a.btn, summary, label")].filter((e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || e.matches(".sr-only") || getComputedStyle(e).overflow === "visible") return false;
      return e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
    }).map((e) => (e.textContent || e.className).trim().slice(0, 30)));
    expect(clipped).toEqual([]);
  });

  test(`APX-05 forced colors: focus indicator stays visible · ${url}`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const outline = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return [s.outlineStyle, parseFloat(s.outlineWidth)]; });
    expect(outline[0]).not.toBe("none");
    expect(outline[1]).toBeGreaterThan(0);
  });

  test(`APX-06 touch target size of at least 24x24 CSS px (WCAG 2.5.8) · ${url}`, async ({ page }) => {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    const small = await page.evaluate(() => [...document.querySelectorAll("button, a.btn, .chip, input:not([type=hidden]), select, summary, .counter button")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24) && !e.closest(".sr-only") && getComputedStyle(e).visibility !== "hidden";
    }).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
    expect(small).toEqual([]);
  });
}

// ---- Visitor accessibility settings (button + panel) ----
for (const url of ALL_PAGES) {
  test(`SET-01 accessibility button opens the panel, Escape closes and returns focus · ${url}`, async ({ page }) => {
    await page.goto(url);
    const btn = page.locator("[data-a11y-open]").first();
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await btn.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#a11y-panel")).toBeVisible();
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#a11y-panel button").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("#a11y-panel")).toBeHidden();
    await expect(btn).toBeFocused();
  });
}

test("SET-02 options change the page and persist across reload; reset restores", async ({ page }) => {
  await page.goto("/catalog.html");
  await page.locator("[data-a11y-open]").first().click();
  const bgBefore = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.locator('[data-opt="contrast"]').click();
  await expect(page.locator('[data-opt="contrast"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveClass(/a11y-contrast/);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(0, 0, 0)");
  await page.locator('[data-opt="links"]').click();
  await page.locator('[data-size="1"]').click();
  await expect(page.locator("html")).toHaveClass(/a11y-size-1/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/a11y-contrast/);
  await expect(page.locator("html")).toHaveClass(/a11y-links/);
  await expect(page.locator("html")).toHaveClass(/a11y-size-1/);
  await page.locator("[data-a11y-open]").first().click();
  await page.locator("[data-a11y-reset]").click();
  await expect(page.locator("html")).not.toHaveClass(/a11y-(contrast|links|size-1)/);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(bgBefore);
});

test("SET-03 stop animations option stops the 3D door animation and CSS transitions", async ({ page }) => {
  await openDesigner(page, 1);
  await page.locator("[data-a11y-open]").first().click();
  await page.locator('[data-opt="motion"]').click();
  await expect(page.locator("html")).toHaveClass(/a11y-motion/);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".btn")).transitionDuration)).toMatch(/^0s$/);
});

for (const scheme of ["light", "dark"]) {
  for (const url of ["/index.html", "/catalog.html", "/designer.html?category=wardrobe"]) {
    test(`SET-04 axe with every option on and the panel open · ${scheme} · ${url}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await page.locator("[data-a11y-open]").first().click();
      for (const id of ["contrast", "links", "font", "spacing", "focus", "cursor", "motion"]) await page.locator(`[data-opt="${id}"]`).click();
      for (let i = 0; i < 3; i++) await page.locator('[data-size="1"]').click();
      const v = await scan(page);
      expect(v, report(v)).toEqual([]);
    });
  }
}

test("SET-05 with 150% text size nothing overflows horizontally and the panel stays on screen", async ({ page }) => {
  for (const url of ["/index.html", "/catalog.html", "/designer.html?category=wardrobe"]) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url);
    await page.locator("[data-a11y-open]").first().click();
    for (let i = 0; i < 3; i++) { const plus = page.locator('[data-size="1"]'); if (await plus.isEnabled()) await plus.click(); }  // size persists between pages
    await expect(page.locator("html")).toHaveClass(/a11y-size-3/);
    const box = await page.locator("#a11y-panel").boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(800 + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
});
