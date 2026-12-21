// Night lighting suite. Test IDs match docs/night-lighting/STD.md (LIGHT-01 .. LIGHT-10).
// The 3D stage (#stage) exposes data-light (on|off), data-light-level and data-light-inside (0..1) that follow the animation.
import { test, expect, API } from "./fixtures.js";
import AxeBuilder from "@axe-core/playwright";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];
const scan = async (page) => (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations;
const report = (v) => v.map((x) => `${x.id} (${x.impact}): ${x.help}\n   ${x.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("\n   ")}`).join("\n");

async function openDesigner(page, step = 1) {
  await page.goto(`/designer.html?category=wardrobe${step > 1 ? `&step=${step}` : ""}`);
  await page.locator("#panel h1").waitFor();
  await page.locator("#stage canvas").first().waitFor();
  await page.locator("#alt-desc table").waitFor({ state: "attached" });
  await expect(page.locator("#stage")).toHaveAttribute("data-light", /^(on|off)$/);
}

const stage = (page) => page.locator("#stage");
const level = async (page) => Number(await stage(page).getAttribute("data-light-level"));
const inside = async (page) => Number(await stage(page).getAttribute("data-light-inside"));
const lightBtn = (page) => page.locator("#light-btn");
const settle = async (page, want) => {  // wait until the light animation has finished
  await expect.poll(() => level(page), { timeout: 10000 }).toBeCloseTo(want, 1);
  await page.waitForTimeout(200);
};
const settleInside = async (page, want) => expect.poll(() => inside(page), { timeout: 10000 }).toBeCloseTo(want, 1);

// Clicks `sel` inside the page and records [level, inside] on every animation frame for `ms` milliseconds.
const clickAndSample = (page, sel, ms) => page.evaluate(({ sel, ms }) => new Promise((done) => {
  const st = document.querySelector("#stage"), out = [];
  const read = () => [Number(st.dataset.lightLevel), Number(st.dataset.lightInside), performance.now()];
  document.querySelector(sel).click();
  out.push(read());
  const t0 = performance.now();
  const tick = () => { out.push(read()); performance.now() - t0 < ms ? requestAnimationFrame(tick) : done(out); };
  requestAnimationFrame(tick);
}), { sel, ms });
const isIntermediate = (v) => v > 0.05 && v < 0.95;
// Frame timing: on a loaded machine one frame can take longer than the whole animation, which makes it unobservable.
// A run is "usable" only when no gap between frames in its first second exceeds 250 ms.
const usable = (run) => { const t0 = run[0][2]; const ts = run.map((r) => r[2]).filter((t) => t - t0 <= 1000); return ts.length >= 4 && ts.every((t, k) => k === 0 || t - ts[k - 1] <= 250); };
// Repeats a toggling action (each run flips the state) until `need` usable runs have been seen; returns usable runs and all runs.
async function usableRuns(page, sel, ms, need, maxRuns = 10) {
  const all = [], ok = [];
  for (let k = 0; k < maxRuns && ok.length < need; k++) { const r = await clickAndSample(page, sel, ms); all.push(r); if (usable(r)) ok.push({ k, r }); await page.waitForTimeout(1200); }
  return { ok, all };
}

// Decodes a PNG screenshot of the stage inside the page: mean luminance (0..255) and the number of bright warm (LED-like) pixels.
async function pixels(page) {
  const png = (await page.locator("#stage canvas").first().screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext("2d"); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, warm = 0;
    for (let i = 0; i < d.length; i += 4) {
      sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      if (d[i] > 200 && d[i] - d[i + 2] > 60 && d[i] >= d[i + 1]) warm++;
    }
    return { mean: sum / (d.length / 4), warm };
  }, png);
}

test("LIGHT-01: the lighting switch is off by default, toggles on and off, and aria-pressed follows", async ({ page }) => {
  // The switch is the feature: state must be visible to the user and to assistive technology.
  await openDesigner(page);
  const btn = page.getByRole("button", { name: "תאורת לילה" });
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await expect(stage(page)).toHaveAttribute("data-light", "off");
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect(stage(page)).toHaveAttribute("data-light", "on");
  await expect(page.locator("#announce")).toHaveText("תאורת לילה הופעלה");
  await settle(page, 1);
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await expect(stage(page)).toHaveAttribute("data-light", "off");
  await expect(page.locator("#announce")).toHaveText("תאורת לילה כובתה");
  await settle(page, 0);
});

test("LIGHT-01: lighting is off again after a reload (not remembered)", async ({ page }) => {
  // Plan decision 5: off by default, not remembered.
  await openDesigner(page);
  await lightBtn(page).click();
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.locator("#stage canvas").first().waitFor();
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "false");
  await expect(stage(page)).toHaveAttribute("data-light", "off");
});

test("LIGHT-02: the switch can be reached and operated with the keyboard only", async ({ page }) => {
  // Keyboard users must be able to use every control; focus must stay on the switch after it re-renders.
  await openDesigner(page);
  await page.locator("#doors-btn").focus();
  await page.keyboard.press("Tab");
  await expect(lightBtn(page)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(lightBtn(page)).toBeFocused();
  await expect(stage(page)).toHaveAttribute("data-light", "on");
  await page.keyboard.press("Enter");
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "false");
  await expect(lightBtn(page)).toBeFocused();
  const outline = await lightBtn(page).evaluate((e) => { e.focus(); const s = getComputedStyle(e); return [s.outlineStyle, parseFloat(s.outlineWidth)]; });
  expect(outline[0]).not.toBe("none");
  expect(outline[1]).toBeGreaterThan(0);
});

test("LIGHT-03: with lighting on the stage is clearly darker and the warm LED strips are visible", async ({ page }) => {
  // The point of the feature: a dim room with glowing LEDs, compared to the same view with lighting off.
  await openDesigner(page);
  await settle(page, 0);
  const off = await pixels(page);
  await lightBtn(page).click();
  await settle(page, 1);
  await settleInside(page, 1);
  const on = await pixels(page);
  test.info().annotations.push({ type: "pixels", description: `off mean=${off.mean.toFixed(1)} warm=${off.warm}; on mean=${on.mean.toFixed(1)} warm=${on.warm}` });
  expect(on.mean, `mean luminance off=${off.mean} on=${on.mean}`).toBeLessThan(off.mean * 0.75);
  // In a room that is dimmed to ~15% only an emissive strip or glow can still be this bright and this warm.
  expect(on.warm, `bright warm pixels in the dimmed scene: ${on.warm}`).toBeGreaterThanOrEqual(30);
  await lightBtn(page).click();
  await settle(page, 0);
  const back = await pixels(page);
  expect(Math.abs(back.mean - off.mean), "turning lighting off restores the original look").toBeLessThan(off.mean * 0.1 + 2);
});

test("LIGHT-04: the light inside follows the doors gradually, in both directions", async ({ page }) => {
  // Requirement: when a door opens the light inside turns on gradually (and fades as the doors close).
  await openDesigner(page, 3);
  await page.locator('[data-act="doors"][data-v="hinged"]').click();
  await expect(page.locator('[data-act="doors"][data-v="hinged"]')).toHaveAttribute("aria-pressed", "true");
  await lightBtn(page).click();
  await settle(page, 1);
  await settleInside(page, 1);            // doors start open
  // Each run flips the doors (close, open, close, ...). Only runs with steady frames can show a gradual change.
  const { ok, all } = await usableRuns(page, "#doors-btn", 2500, 4);
  expect(ok.length, `runs with steady frames: ${ok.length} of ${all.length}; the machine is too busy to observe the animation`).toBeGreaterThanOrEqual(2);
  for (const { k, r } of ok) {
    const closing = k % 2 === 0, inner = r.map((x) => x[1]);
    expect(inner.some(isIntermediate), `run ${k} (${closing ? "closing" : "opening"}): inside light passes through intermediate values; frames [level,inside,t]: ${JSON.stringify(r.map((x) => [x[0], x[1], Math.round(x[2] - r[0][2])]))}`).toBe(true);
    expect(r.at(-1)[1], `run ${k} end state`)[closing ? "toBeLessThan" : "toBeGreaterThan"](closing ? 0.1 : 0.9);
    expect(r.at(-1)[0], "room stays in night mode").toBeGreaterThan(0.9);
    for (let j = 1; j < inner.length; j++) expect(closing ? inner[j] - inner[j - 1] : inner[j - 1] - inner[j], "monotonic").toBeLessThanOrEqual(0.02);
  }
  expect(ok.some(({ k }) => k % 2 === 0) && ok.some(({ k }) => k % 2 === 1), "both directions observed").toBe(true);
});

test("LIGHT-04: with no doors the inside light follows the room light at once", async ({ page }) => {
  // Plan decision 4: no doors means nothing to wait for, the inside light is immediate.
  await openDesigner(page, 3);
  await page.locator('[data-act="doors"][data-v="none"]').click();
  await expect(page.locator('[data-act="doors"][data-v="none"]')).toHaveAttribute("aria-pressed", "true");
  await settle(page, 0);
  const { ok, all } = await usableRuns(page, "#light-btn", 2500, 2);
  expect(ok.length, `runs with steady frames: ${ok.length} of ${all.length}`).toBeGreaterThanOrEqual(1);
  for (const r of all) for (const [l, i] of r) expect(i, `inside ${i} must equal level ${l}`).toBeCloseTo(l, 1);
  expect(ok.some(({ r }) => r.some(([l]) => isIntermediate(l))), "the room itself fades smoothly").toBe(true);
});

test("LIGHT-04: closed doors keep the inside dark even when lighting is switched on afterwards", async ({ page }) => {
  // Doors closed means the light inside must not shine through, whatever the order of the clicks.
  await openDesigner(page, 3);
  await page.locator('[data-act="doors"][data-v="hinged"]').click();
  await page.locator("#doors-btn").click();
  await expect(page.locator("#doors-btn")).toHaveText("פתיחת דלתות");
  await lightBtn(page).click();
  await settle(page, 1);
  expect(await inside(page)).toBeLessThan(0.1);
});

test("LIGHT-05: the lines view is never lit, and the lighting returns with the wood view", async ({ page }) => {
  // Plan decision 3: the technical drawing must stay readable; it must look the same with the switch on or off.
  await openDesigner(page);
  await page.locator('[data-mode="lines"]').click();
  await expect(page.locator('[data-mode="lines"]')).toHaveAttribute("aria-pressed", "true");
  await settle(page, 0);
  const linesOff = await pixels(page);
  await lightBtn(page).click();
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1500);
  await expect(stage(page)).toHaveAttribute("data-light", "off");
  expect(await level(page)).toBeLessThan(0.05);
  const linesOn = await pixels(page);
  expect(Math.abs(linesOn.mean - linesOff.mean), "lines view looks the same with the switch on").toBeLessThan(2);
  await page.locator('[data-mode="wood"]').click();
  await settle(page, 1);
  await expect(stage(page)).toHaveAttribute("data-light", "on");
});

test("LIGHT-06: the lighting state survives design changes, doors toggling and moving between steps", async ({ page }) => {
  // Every edit re-renders the panel and the 3D view; the user's choice of lighting must not be reset by that.
  await openDesigner(page, 1);
  await lightBtn(page).click();
  await settle(page, 1);
  await page.locator("#h").fill("230");
  await page.locator("#h").press("Tab");
  await expect(page.locator("#alt-desc")).toContainText("230");
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(stage(page)).toHaveAttribute("data-light", "on");
  await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="next"]').click();
  await page.locator('[data-act="material"]').nth(1).click();
  await expect(page.locator('[data-act="material"]').nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.locator("#doors-btn").click();
  await page.locator("#doors-btn").click();
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(stage(page)).toHaveAttribute("data-light", "on");
  expect(await level(page)).toBeGreaterThan(0.9);
  await page.locator('[data-act="prev"]').click();
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
});

test("LIGHT-07: with prefers-reduced-motion the switch changes at once, without intermediate frames", async ({ page }) => {
  // Task criterion: the animation is off under prefers-reduced-motion.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDesigner(page, 3);
  await page.locator('[data-act="doors"][data-v="hinged"]').click();
  const on = await clickAndSample(page, "#light-btn", 1500);
  expect(on[0][0], "level is already final in the same task as the click, before any frame").toBeGreaterThan(0.9);
  for (const [l, i] of on) { expect(isIntermediate(l), `level ${l} must not be intermediate`).toBe(false); expect(isIntermediate(i), `inside ${i} must not be intermediate`).toBe(false); }
  expect(on.at(-1)[0]).toBeGreaterThan(0.9);
  const closing = await clickAndSample(page, "#doors-btn", 1500);
  for (const [, i] of closing) expect(isIntermediate(i), `inside ${i} must not be intermediate`).toBe(false);
  expect(closing.at(-1)[1]).toBeLessThan(0.1);
  const off = await clickAndSample(page, "#light-btn", 1500);
  for (const [l] of off) expect(isIntermediate(l), `level ${l} must not be intermediate`).toBe(false);
  expect(off.at(-1)[0]).toBeLessThan(0.1);
});

test("LIGHT-07: the site's 'stop animations' setting also makes the switch instant", async ({ page }) => {
  // Visitors can stop motion from the accessibility panel, not only from the operating system.
  await openDesigner(page, 1);
  await page.locator("[data-a11y-open]").first().click();
  await page.locator('[data-opt="motion"]').click();
  await expect(page.locator("html")).toHaveClass(/a11y-motion/);
  await page.keyboard.press("Escape");
  const samples = await clickAndSample(page, "#light-btn", 1500);
  expect(samples[0][0], "level is already final before any frame").toBeGreaterThan(0.9);
  for (const [l] of samples) expect(isIntermediate(l), `level ${l} must not be intermediate`).toBe(false);
  expect(samples.at(-1)[0]).toBeGreaterThan(0.9);
});

test("LIGHT-07: without reduced motion the same switch does animate (control for the tests above)", async ({ page }) => {
  // Proves the instant result above comes from the setting and not from a broken sampler.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesigner(page, 1);
  const first = await clickAndSample(page, "#light-btn", 300);
  expect(first[0][0], "level is not final in the same task as the click").toBeLessThan(0.1);
  await settle(page, 1);
  const { ok, all } = await usableRuns(page, "#light-btn", 2500, 1);
  expect(ok.length, `runs with steady frames: ${ok.length} of ${all.length}`).toBeGreaterThanOrEqual(1);
  expect(ok[0].r.some(([l]) => isIntermediate(l))).toBe(true);
});

for (const scheme of ["light", "dark"]) {
  test.describe(`LIGHT-08 · ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test(`LIGHT-08: axe finds no violations with lighting on · ${scheme}`, async ({ page }) => {
      // The changed page must stay accessible in the state the feature adds.
      await openDesigner(page, 1);
      await lightBtn(page).click();
      await settle(page, 1);
      const v = await scan(page);
      expect(v, report(v)).toEqual([]);
    });

    test(`LIGHT-08: stage hint text keeps contrast of at least 4.5:1 over the dimmed scene · ${scheme}`, async ({ page }) => {
      // The stage turns dark at night; light-on-dark text must not become dark-on-dark. Measured against the real pixels behind the hint.
      await openDesigner(page, 1);
      await lightBtn(page).click();
      await settle(page, 1);
      const hint = page.locator(".stage .hint");
      const box = await hint.boundingBox();
      const color = await hint.evaluate((e) => getComputedStyle(e).color);
      await hint.evaluate((e) => { e.style.visibility = "hidden"; });
      const png = (await page.screenshot({ clip: box })).toString("base64");
      await hint.evaluate((e) => { e.style.visibility = ""; });
      const ratio = await page.evaluate(async ({ b64, color }) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const bmp = await createImageBitmap(blob);
        const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
        const g = c.getContext("2d"); g.drawImage(bmp, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        const lum = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
        const fg = color.match(/[\d.]+/g).slice(0, 3).map(Number);
        const lf = lum(...fg);
        let worst = Infinity;  // contrast against the brightest background pixel behind the text (worst case for light text)
        for (let i = 0; i < d.length; i += 4) {
          const lb = lum(d[i], d[i + 1], d[i + 2]);
          const r = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
          worst = Math.min(worst, r);
        }
        return worst;
      }, { b64: png, color });
      expect(ratio, `hint colour ${color}`).toBeGreaterThanOrEqual(4.5);
    });

    test(`LIGHT-08: the switch label has contrast of at least 4.5:1 and the button is at least 24px · ${scheme}`, async ({ page }) => {
      // New control: same rules as the other tool buttons.
      await openDesigner(page, 1);
      await lightBtn(page).click();
      const info = await lightBtn(page).evaluate((e) => {
        const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
        const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
        const s = getComputedStyle(e), r = e.getBoundingClientRect();
        const [a, b] = [lum(parse(s.color)), lum(parse(s.backgroundColor))].sort((x, y) => y - x);
        return { ratio: (a + 0.05) / (b + 0.05), w: r.width, h: r.height };
      });
      expect(info.ratio).toBeGreaterThanOrEqual(4.5);
      expect(info.w).toBeGreaterThanOrEqual(24);
      expect(info.h).toBeGreaterThanOrEqual(24);
    });
  });
}

test("LIGHT-08: no horizontal scroll at 320px, with lighting on, and the switch stays reachable", async ({ page }) => {
  // Narrow screens must not break because of the extra button.
  await page.setViewportSize({ width: 320, height: 640 });
  await openDesigner(page, 1);
  await lightBtn(page).scrollIntoViewIfNeeded();
  await lightBtn(page).click();
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  const covered = await page.evaluate(() => {
    const b = document.querySelector("#light-btn"), r = b.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(top === b || b.contains(top));
  });
  expect(covered, "the switch is not covered by another element").toBe(false);
});

test("LIGHT-08: the stage tool buttons including the switch are not covered at 1100 to 1440px", async ({ page }) => {
  // Existing regression (TOOLS-01) must still hold with the new button in the row.
  for (const width of [1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await openDesigner(page, 1);
    const covered = await page.evaluate(() => [...document.querySelectorAll(".stage .tools button, .stage .tools summary")].filter((b) => {
      const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(top === b || b.contains(top));
    }).map((b) => b.textContent.trim() || b.dataset.cam));
    expect(covered, `${width}px`).toEqual([]);
  }
});

test("LIGHT-09: switching the lighting sends no design operation and changes neither price nor design text", async ({ page }) => {
  // Plan decision 6: a view setting only. Price is computed on the server; the design must not change.
  await openDesigner(page, 1);
  await expect(page.locator("#price")).not.toHaveText("");
  const before = { price: await page.locator("#price").innerText(), desc: await page.locator("#alt-desc").innerText() };
  const calls = [];
  page.on("request", (r) => { if (r.url().startsWith(API) && r.method() !== "GET") calls.push(`${r.method()} ${r.url()}`); });
  const gets = [];
  page.on("request", (r) => { if (r.url().startsWith(API) && r.method() === "GET" && /price|quote|ops|apply/i.test(r.url())) gets.push(r.url()); });
  for (let k = 0; k < 3; k++) { await lightBtn(page).click(); await page.waitForTimeout(300); }
  await page.locator('[data-mode="lines"]').click();
  await lightBtn(page).click();
  await page.waitForTimeout(500);
  expect(calls, "no mutating API call").toEqual([]);
  expect(gets, "no price or operation request").toEqual([]);
  expect(await page.locator("#price").innerText()).toBe(before.price);
  expect(await page.locator("#alt-desc").innerText()).toBe(before.desc);
  expect(page.url()).not.toMatch(/light|night/i);
});

// Full-frame pixel comparison of two PNG buffers, decoded in the page. Returns the number of pixels differing by more than 2 in any channel.
async function diffPixels(page, a, b) {
  return page.evaluate(async ([a64, b64]) => {
    const load = async (x) => { const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${x}`)).blob()); const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; const g = c.getContext("2d"); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
    const [p, q] = [await load(a64), await load(b64)];
    if (p.width !== q.width || p.height !== q.height) return -1;
    let n = 0;
    for (let i = 0; i < p.data.length; i += 4) if (Math.abs(p.data[i] - q.data[i]) > 2 || Math.abs(p.data[i + 1] - q.data[i + 1]) > 2 || Math.abs(p.data[i + 2] - q.data[i + 2]) > 2) n++;
    return n;
  }, [a.toString("base64"), b.toString("base64")]);
}
const shot = async (page) => (await stage(page).screenshot({ animations: "disabled" }));

test("LIGHT-11: with the light off the default 3D view is unchanged after switching on and off again", async ({ page }) => {
  // Requirement: no LED strips or glow in the default view; the feature must leave no trace when off.
  await openDesigner(page, 1);
  await settle(page, 0);
  await page.waitForTimeout(1500);   // let door opening and camera finish
  const before = await shot(page);
  const before2 = await shot(page);
  expect(await diffPixels(page, before, before2), "control: the view is stable between two shots").toBe(0);
  await lightBtn(page).click();
  await settle(page, 1);
  await settleInside(page, 1);
  expect(await diffPixels(page, before, await shot(page)), "control: lighting on really changes the view").toBeGreaterThan(1000);
  await lightBtn(page).click();
  await settle(page, 0);
  await settleInside(page, 0);
  await page.waitForTimeout(500);
  const after = await shot(page);
  expect(await diffPixels(page, before, after), "pixels that differ before the first switch-on and after switching on and off").toBe(0);
});

test("LIGHT-12: in the lines view the toggle announces that the light shows in the wood view, and returning to wood shows it lit", async ({ page }) => {
  // The user must not think the switch is broken when nothing happens in the technical drawing.
  await openDesigner(page, 1);
  await page.locator('[data-mode="lines"]').click();
  await expect(page.locator('[data-mode="lines"]')).toHaveAttribute("aria-pressed", "true");
  await lightBtn(page).click();
  await expect(page.locator("#announce")).toHaveText("תאורת הלילה תוצג במבט עץ");
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-mode="wood"]').click();
  await settle(page, 1);
  await expect(stage(page)).toHaveAttribute("data-light", "on");
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  const px = await pixels(page);
  expect(px.warm, "LED strips are visible after returning to wood").toBeGreaterThanOrEqual(30);
});

test("LIGHT-13: lighting works on a walk-in design without errors and the stage state is correct", async ({ page }) => {
  // Walk-in rooms have several walls and a different 3D layout; the feature must not throw there.
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("/designer.html?category=walkin");
  await page.locator("#panel h1").waitFor();
  await page.locator("#stage canvas").first().waitFor();
  await expect(stage(page)).toHaveAttribute("data-light", "off");
  await lightBtn(page).click();
  await expect(lightBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(stage(page)).toHaveAttribute("data-light", "on");
  await settle(page, 1);
  expect(await inside(page)).toBeGreaterThanOrEqual(0);
  expect(await inside(page)).toBeLessThanOrEqual(1);
  const px = await pixels(page);
  expect(px.warm, "LED strips visible in the walk-in").toBeGreaterThanOrEqual(10);
  await page.locator("#doors-btn").click().catch(() => {});
  await page.locator('[data-act="walls"], [data-act="next"]').first().click().catch(() => {});
  await lightBtn(page).click();
  await expect(stage(page)).toHaveAttribute("data-light", "off");
  await settle(page, 0);
  expect(errors, errors.join("\n")).toEqual([]);
});

// ---- LIGHT-10: performance, measured. Method: requestAnimationFrame counted over a fixed window. ----
const fpsWindow = (page, ms) => page.evaluate((ms) => new Promise((done) => {
  let n = 0; const t0 = performance.now();
  const tick = (t) => { n++; t - t0 < ms ? requestAnimationFrame(tick) : done((n - 1) / ((t - t0) / 1000)); };
  requestAnimationFrame(tick);
}), ms);

test("LIGHT-10: frame rate with lighting on stays within 10% of lighting off (relative measurement)", async ({ page }, testInfo) => {
  // Task criterion: no FPS drop. Headless software rendering makes absolute FPS unreliable, so only the on/off ratio is judged.
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openDesigner(page, 1);   // doors open: worst case, the inside light and glow are at full strength
  const WINDOW = 3000, ROUNDS = 7;
  await fpsWindow(page, 1500);   // warm-up
  const off = [], on = [];
  for (let r = 0; r < ROUNDS; r++) {   // alternate off / on so drift in machine load hits both equally
    if (await lightBtn(page).getAttribute("aria-pressed") === "true") { await lightBtn(page).click(); await settle(page, 0); }
    off.push(await fpsWindow(page, WINDOW));
    await lightBtn(page).click(); await settle(page, 1);
    on.push(await fpsWindow(page, WINDOW));
  }
  const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const mOff = median(off), mOn = median(on), ratio = mOn / mOff;
  const gl = await page.evaluate(() => { const c = document.createElement("canvas").getContext("webgl"); const e = c && c.getExtension("WEBGL_debug_renderer_info"); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : "unknown"; });
  const summary = `renderer=${gl}; window=${WINDOW}ms x ${ROUNDS} alternating rounds; off fps=[${off.map((v) => v.toFixed(1))}] median ${mOff.toFixed(1)}; on fps=[${on.map((v) => v.toFixed(1))}] median ${mOn.toFixed(1)}; ratio on/off=${ratio.toFixed(3)}`;
  testInfo.annotations.push({ type: "fps", description: summary });
  console.log(`LIGHT-10 ${summary}`);
  expect(mOff, "sanity: the page renders frames at all").toBeGreaterThan(1);
  expect(ratio, summary).toBeGreaterThanOrEqual(0.9);
});
