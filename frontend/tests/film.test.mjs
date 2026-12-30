globalThis.window = {};
import assert from "node:assert/strict";
import test from "node:test";
const { blend, chapterIndexes, filmSeconds, MAX_CHAPTERS, moment } = await import("../js/film.js");
const { captionLines } = await import("../js/history.js");

const cell = { kind: "shelves", shelves: 4, drawers: 0 };
const design = (width, extra = {}) => ({ category: "wardrobe", height: 2400, depth: 600, material: "oak", doors: "hinged", walls: [{ width, cells: [cell] }], ...extra });

test("a short history keeps every version, a long one keeps the first and the last", () => {
  assert.deepEqual(chapterIndexes(3), [0, 1, 2]);
  const long = chapterIndexes(300);
  assert.equal(long.length, MAX_CHAPTERS);
  assert.equal(new Set(long).size, MAX_CHAPTERS);
  assert.deepEqual([long[0], long.at(-1)], [0, 299]);
  assert.ok(filmSeconds(MAX_CHAPTERS) < 30);
});

test("sizes slide, the rest is already the new version", () => {
  const mid = blend(design(2400), design(1600, { material: "white", height: 2600 }), 0.5);
  assert.deepEqual([mid.walls[0].width, mid.height, mid.material], [2000, 2500, "white"]);
  const target = design(1600);
  assert.equal(blend(design(2400), target, 1), target);
});

test("a wardrobe that becomes a walk-in closet is cut, not stretched", () => {
  const walkin = { ...design(2400), category: "walkin", walls: [design(1).walls[0], design(1).walls[0]] };
  assert.equal(blend(design(2400), walkin, 0.3), walkin);
});

test("the film goes through every chapter, turns to night only at the end, and stops", () => {
  const seen = [];
  for (let t = 0; t < filmSeconds(4); t += 0.05) {
    const m = moment(t, 4);
    if (seen.at(-1) !== m.i) seen.push(m.i);
    if (!m.finale) assert.equal(m.night, 0);
    assert.equal(m.done, false);
  }
  assert.deepEqual(seen, [0, 1, 2, 3]);
  assert.equal(moment(filmSeconds(4) + 0.01, 4).done, true);
});

test("a caption never has more than two lines", () => {
  assert.deepEqual(captionLines(["א"]), ["א"]);
  assert.deepEqual(captionLines(["א", "ב", "ג"]), ["א", "ועוד 2 שינויים"]);
});
