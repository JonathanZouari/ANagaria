import { expect, test } from "@playwright/test";

const TEXT = [["ink", "bg"], ["ink", "sf"], ["mut", "bg"], ["mut", "sf"], ["grt", "bg"], ["grt", "grs"], ["on", "gr"],
              ["bad", "bg"], ["ink", "bads"], ["oakt", "bg"], ["oakt", "sf"]];
const UI = [["focus", "bg"], ["focus", "sf"], ["focus", "stage"], ["field", "bg"]];

for (const scheme of ["light", "dark"]) {
  test(`token contrast (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/index.html");
    const failures = await page.evaluate(([text, ui]) => {
      const css = getComputedStyle(document.documentElement);
      const probe = document.createElement("i");
      document.body.append(probe);
      const rgb = (name) => {
        const v = css.getPropertyValue(`--${name}`).trim();
        if (!v) throw new Error(`missing token --${name}`);
        probe.style.color = v;
        return getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map(Number);
      };
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ratio = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const out = [];
      for (const [a, b] of text) { const r = ratio(a, b); if (r < 4.5) out.push(`${a}/${b} ${r.toFixed(2)} < 4.5`); }
      for (const [a, b] of ui) { const r = ratio(a, b); if (r < 3) out.push(`${a}/${b} ${r.toFixed(2)} < 3`); }
      return out;
    }, [TEXT, UI]);
    expect(failures).toEqual([]);
  });
}
