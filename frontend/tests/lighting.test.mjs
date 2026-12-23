// Run: node --test frontend/tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import { lightStrips, openShare, sampleItems } from "../js/geometry.js";

const P = 0.018, EPS = 1e-9;
// Same cell geometry as Viewer._wall().
function cell({ iw = 0.76, H = 2.4, depth = 0.6, shelves = 0, drawers = 0, rail = false }) {
  const top = H - P, base = P + drawers * 0.2, shelfTop = rail ? top - 1 : top;
  const ys = Array.from({ length: shelves }, (_, i) => base + ((shelfTop - base) * (i + 1)) / (shelves + 1));
  return { iw, depth, panel: P, base, floor: P, shelves: ys, top, railY: rail ? top - 0.08 : null };
}

test("one strip under every shelf and one under the top board", () => {
  const c = cell({ shelves: 4 }), strips = lightStrips(c);
  assert.equal(strips.length, 5);
  c.shelves.forEach((y, i) => assert.ok(Math.abs(strips[i].top - (y - P / 2)) < EPS));
  assert.equal(strips[4].top, c.top);
});

test("strip length follows the shelf width", () => {
  const len = (iw) => lightStrips(cell({ iw, shelves: 1 }))[0].length;
  assert.ok(Math.abs(len(0.9) - len(0.4) - 0.5) < EPS);
  assert.ok(len(0.264) > 0.2 && len(0.264) < 0.264);
});

test("strips stay inside the cell, clear of clothes, and light a real space", () => {
  for (const iw of [0.264, 0.982]) for (const H of [1.8, 2.8]) for (const depth of [0.35, 0.7])
    for (const shelves of [0, 1, 8]) for (const drawers of [0, 2, 8]) for (const rail of [false, true]) {
      const c = cell({ iw, H, depth, shelves, drawers, rail }), { shirts, towels } = sampleItems(c);
      for (const s of lightStrips(c)) {
        const where = JSON.stringify({ iw, H, depth, shelves, drawers, rail });
        assert.ok(s.length < iw && s.z - s.width / 2 > 0.006 && s.z + s.width / 2 < depth && s.top - s.bottom > 0.02, where);
        const lo = s.y - s.height / 2;
        const free = [...shirts.map((i) => [i.y - i.h, i.y]), ...towels.map((i) => [i.y, i.y + i.h])];
        assert.ok(free.every(([a, b]) => b <= lo + EPS || a >= s.top - EPS), `touches clothes ${where}`);
      }
    }
});

test("open share: closed, open, half, and overlapping sliding doors", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < EPS, `${a} != ${b}`);
  near(openShare(0, 1, []), 1);
  near(openShare(0, 1, [[-0.1, 1.1]]), 0);
  near(openShare(0, 1, [[0.5, 2]]), 0.5);
  near(openShare(0, 1, [[0.4, 0.8], [0, 0.5]]), 0.2);
  near(openShare(1, 2, [[0, 1]]), 1);
});
