// Task 23: the cat's shelf and its little performance.
import assert from "node:assert/strict";
import test from "node:test";
import { CAT, chooseShelf, poseAt, room, WAKE_SECONDS } from "../js/cat.js";

const shelf = (over = {}) => ({ wall: 0, cell: 0, shelf: 0, x0: 0.018, x1: 0.8, gap: 0.37, depth: 0.57, ...over });

test("the cat lies only where it fits, stretched out as well", () => {
  assert.ok(room(shelf()));
  assert.equal(room(shelf({ gap: CAT.h - 0.001 })), null);
  assert.equal(room(shelf({ depth: CAT.d - 0.001 })), null);
  assert.equal(room(shelf({ x1: 0.018 + CAT.w - 0.001 })), null);
  assert.equal(chooseShelf([shelf({ gap: 0.2 }), shelf({ depth: 0.2 })], 1), null);
  assert.equal(chooseShelf([], 1), null);
});

test("wherever it lies, it stays between the side panels and out of a hidden corner", () => {
  for (let seed = 0; seed < 200; seed++) {
    for (const s of [shelf(), shelf({ x0: 0.8, x1: 1.6 }), shelf({ clear: [0.2, 5] })]) {
      const { x } = chooseShelf([s], seed);
      assert.ok(x - CAT.w / 2 >= Math.max(s.x0, s.clear?.[0] ?? 0) - 1e-9 && x + CAT.w / 2 <= s.x1 + 1e-9);
    }
  }
  assert.equal(room(shelf({ clear: [0.6, 5] })), null);
});

test("the same design keeps its place, and other designs spread over all the shelves", () => {
  const shelves = [0, 1, 2].flatMap((cell) => [0, 1, 2].map((k) => shelf({ cell, shelf: k }))), seen = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const a = chooseShelf(shelves, seed), b = chooseShelf([...shelves].reverse(), seed);
    assert.deepEqual([a.cell, a.shelf, a.x], [b.cell, b.shelf, b.x]);
    seen.add(`${a.cell}:${a.shelf}`);
  }
  assert.equal(seen.size, 9);
});

test("one eye first, then a stretch, then asleep again, without a jump", () => {
  assert.ok(poseAt(0.4).eyes[0] > 0.9 && poseAt(0.4).eyes[1] === 0 && poseAt(0.4).sleep === 1);
  assert.ok(poseAt(1.8).alert > 0.99 && poseAt(2.8).stretch > 0.99);
  const end = poseAt(WAKE_SECONDS);
  assert.ok(end.sleep === 1 && end.eyes[0] === 0 && end.eyes[1] === 0);
  for (let t = 0; t < WAKE_SECONDS; t += 0.02) {
    const a = poseAt(t), b = poseAt(t + 0.02);
    assert.ok(Math.abs(a.sleep + a.alert + a.stretch - 1) < 1e-9);
    for (const k of ["sleep", "alert", "stretch"]) assert.ok(a[k] >= 0 && Math.abs(a[k] - b[k]) < 0.1);
  }
});
