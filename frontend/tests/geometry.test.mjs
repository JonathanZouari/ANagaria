// Run: node --test frontend/tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleItems, SHIRT_COLORS, TOWEL_COLORS } from "../js/geometry.js";

const P = 0.018, EPS = 1e-9;

// Same cell geometry as Viewer._wall().
function cell({ iw = 0.76, H = 2.4, depth = 0.6, shelves = 0, drawers = 0, rail = false, seed = 0 }) {
  const top = H - P, base = P + drawers * 0.2, shelfTop = rail ? top - 1 : top;
  const ys = Array.from({ length: shelves }, (_, i) => base + ((shelfTop - base) * (i + 1)) / (shelves + 1));
  return { iw, depth, panel: P, base, shelves: ys, top, railY: rail ? top - 0.08 : null, seed };
}
const shirtBox = (s) => {
  const a = Math.abs(s.turn), hx = (s.d * Math.cos(a) + s.w * Math.sin(a)) / 2, hz = (s.w * Math.cos(a) + s.d * Math.sin(a)) / 2;
  return [s.x - hx, s.x + hx, s.y - s.h, s.y, s.z - hz, s.z + hz];
};
const towelBox = (t) => [t.x - t.w / 2, t.x + t.w / 2, t.y, t.y + t.h, t.z - t.d / 2, t.z + t.d / 2];
const overlap = (a, b) => [0, 2, 4].every((i) => a[i] < b[i + 1] - EPS && b[i] < a[i + 1] - EPS);

test("items never touch the cabinet or each other, across the allowed sizes", () => {
  let checked = 0;
  for (const iw of [0.264, 0.4, 0.6, 0.982]) for (const H of [1.8, 2.4, 2.8]) for (const depth of [0.35, 0.55, 0.7])
    for (const shelves of [0, 1, 4, 8]) for (const drawers of [0, 2, 4, 8]) for (const rail of [false, true]) {
      const c = cell({ iw, H, depth, shelves, drawers, rail, seed: shelves });
      const { shirts, towels } = sampleItems(c);
      const boards = c.shelves.map((y) => [-iw / 2, iw / 2, y - P / 2, y + P / 2, 0.02, depth - 0.02]);
      if (rail) boards.push([-iw / 2, iw / 2, c.railY - 0.012, c.railY + 0.012, depth / 2 - 0.012, depth / 2 + 0.012]);
      const items = [...shirts.map(shirtBox), ...towels.map(towelBox)];
      const where = JSON.stringify({ iw, H, depth, shelves, drawers, rail });
      items.forEach((b, i) => {
        assert.ok(b[0] >= -iw / 2 && b[1] <= iw / 2 && b[2] >= c.base - EPS && b[3] <= c.top && b[4] >= 0.006 && b[5] <= depth - 0.02 + EPS, `outside ${where}`);
        assert.ok(!boards.some((x) => overlap(b, x)), `hits a board ${where}`);
        assert.ok(!items.slice(i + 1).some((x) => overlap(b, x)), `items overlap ${where}`);
        checked++;
      });
    }
  assert.ok(checked > 1000);
});

test("a wider cell holds more shirts and towels", () => {
  const count = (iw) => { const r = sampleItems(cell({ iw, shelves: 2, rail: true })); return [r.shirts.length, r.towels.length]; };
  const [s1, t1] = count(0.4), [s2, t2] = count(0.9);
  assert.ok(s2 > s1 && t2 > t1);
});

test("shirts need a rail, towels need a shelf, and shallow cells get no shirts", () => {
  assert.equal(sampleItems(cell({ shelves: 3 })).shirts.length, 0);
  assert.equal(sampleItems(cell({ rail: true })).towels.length, 0);
  assert.equal(sampleItems(cell({ rail: true, depth: 0.35 })).shirts.length, 0);
});

test("the same cell always gives the same items", () => {
  const c = cell({ shelves: 3, rail: true, seed: 2 });
  assert.deepEqual(sampleItems(c), sampleItems(c));
});

test("clothes use several neutral colors", () => {
  for (const list of [SHIRT_COLORS, TOWEL_COLORS]) {
    assert.ok(new Set(list).size >= 4);
    for (const hex of list) {
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      assert.ok(Math.max(...rgb) - Math.min(...rgb) <= 48, `${hex} is not neutral`);
    }
  }
});
