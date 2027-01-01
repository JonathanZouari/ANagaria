import test from "node:test";
import assert from "node:assert/strict";
import { BOARD, fits, overlaps, percent, snap, stars, waste } from "../js/game-logic.js";
import { expand, LEVELS } from "../js/game-data.js";

const at = (x, y, w, h, board = 0) => ({ board, x, y, w, h });

test("חלקים צמודים אינם חופפים, חלקים חופפים כן, ולוחות שונים לעולם לא", () => {
  const a = at(0, 0, 500, 300);
  assert.equal(overlaps(a, at(500, 0, 500, 300)), false);
  assert.equal(overlaps(a, at(499, 299, 10, 10)), true);
  assert.equal(overlaps(a, at(0, 0, 500, 300, 1)), false);
});

test("חלק לא יוצא מהלוח", () => {
  assert.equal(fits(at(BOARD.w - 100, 0, 100, 100), []), true);
  for (const p of [at(-1, 0, 10, 10), at(0, -1, 10, 10), at(BOARD.w - 99, 0, 100, 100), at(0, BOARD.h - 99, 100, 100)]) {
    assert.equal(fits(p, []), false);
  }
});

test("הצמדה לקצה ולשכן בטווח של 3 ס״מ בלבד", () => {
  const neighbour = at(0, 0, 595, 395);
  assert.deepEqual(snap(at(610, 20, 100, 100), [neighbour]), at(595, 0, 100, 100));
  assert.deepEqual(snap(at(1000, 600, 100, 100), [neighbour]), at(1000, 600, 100, 100));
  assert.equal(snap(at(2320, 0, 100, 100), []).x, BOARD.w - 100);
});

test("חישוב הפחת: לוח אחד נספר עד החלק הרחוק ביותר", () => {
  assert.equal(waste([]), 0);
  assert.equal(waste([at(0, 0, 1000, BOARD.h)]), 0);
  assert.equal(waste([at(0, 0, 1000, BOARD.h / 2)]), 0.5);
  assert.ok(waste([at(0, 0, 500, 500), at(1500, 0, 500, 500)]) > waste([at(0, 0, 500, 500), at(500, 0, 500, 500)]));
});

test("בכמה לוחות רק זה שמגיע הכי פחות רחוק נספר חלקית, בכל סדר", () => {
  const full = at(0, 0, BOARD.w, BOARD.h), partly = at(0, 0, 610, BOARD.h);
  assert.equal(waste([full, { ...partly, board: 1 }]), 0);
  assert.equal(waste([{ ...full, board: 1 }, partly]), 0);
});

test("כוכבים לפי האחוז שמוצג", () => {
  assert.deepEqual([0, 0.15, 0.1501, 0.151, 0.25, 0.26].map(stars), [3, 3, 3, 2, 2, 1]);
  assert.equal(percent(0.12345), 12.3);
});

// A known layout per level: [part, board, x, y, turned]. It proves three stars can be reached.
const SOLUTIONS = {
  small: [[0,0,900,790,0],[1,0,0,790,0],[2,0,0,395,0],[3,0,764,0,0],[4,0,764,395,0],[5,0,0,0,0],[6,0,1528,0,1]],
  hang: [[0,0,0,0,0],[1,0,0,595,0],[2,1,0,595,0],[3,1,1164,595,0],[4,1,0,0,0],[5,2,0,0,0],[6,2,573,595,0],[7,2,573,0,0],[8,2,0,595,0]],
  drawers: [[0,0,0,495,0],[1,0,0,0,0],[2,1,0,495,0],[3,1,1164,495,0],[4,1,0,0,0],[5,2,0,0,1],[6,2,495,573,1],[7,2,0,573,1],[8,2,990,573,1],[9,2,990,0,1],[10,2,495,0,1],[11,1,0,990,0],[12,0,2200,573,1],[13,0,0,990,0],[14,0,573,990,0],[15,0,2200,0,1],[16,0,2000,0,1],[17,0,1146,990,0],[18,0,2000,573,1]],
};

for (const level of LEVELS) {
  test(`${level.name}: יש סידור חוקי של כל החלקים עם 3 כוכבים`, () => {
    const parts = expand(level), solution = SOLUTIONS[level.id], placed = [];
    assert.deepEqual(solution.map(([id]) => id).sort((a, b) => a - b), parts.map((p) => p.id));
    for (const [id, board, x, y, turned] of solution) {
      const { w, h } = parts[id];
      const p = at(x, y, turned ? h : w, turned ? w : h, board);
      assert.ok(board < level.boards && fits(p, placed), `part ${id}`);
      placed.push(p);
    }
    assert.equal(stars(waste(placed)), 3, `${percent(waste(placed))}%`);
  });
}
