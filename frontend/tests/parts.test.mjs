import assert from "node:assert/strict";
import { test } from "node:test";
import { allPieces, describe, findPiece, partBox } from "../js/parts.js";

const c = { panel: 18, drawer_height: 220, hang_height: 1000, sliding_panel_max: 900,
  cutlist: { back: { thickness: 5 }, drawer_box: { thickness: 15 }, drawer_bottom: { thickness: 5 }, slide_gap: 13,
    drawer_box_clearance: 50, drawer_back_clearance: 20, door_gap: 3 } };
const data = { height: 2400, depth: 600, doors: "hinged", walls: [{ width: 1800, cells: [
  { kind: "shelves", shelves: 3, drawers: 0 }, { kind: "drawers", shelves: 0, drawers: 2 }] }] };
const p = (kind, cell = null, index = 0) => ({ kind, wall: 0, cell, index });
const inside = ({ at, size }) => at.every((v, i) => v - size[i] / 2 >= -1 && (i === 2 || v + size[i] / 2 <= [1800, 2400][i] + 1));

test("every kind of board lands inside the wardrobe", () => {
  for (const kind of ["side", "top", "bottom", "back", "partition", "door"]) assert.ok(inside(partBox(data, c, p(kind))), kind);
  assert.ok(inside(partBox(data, c, p("shelf", 0, 2))));
  for (const kind of ["drawer_front", "drawer_left", "drawer_right", "drawer_back", "drawer_bottom"]) {
    assert.ok(inside(partBox(data, c, p(kind, 1, 1))), kind);
  }
});

test("neighbouring boards have their own places", () => {
  assert.ok(partBox(data, c, p("shelf", 0, 1)).at[1] > partBox(data, c, p("shelf", 0, 0)).at[1]);
  assert.ok(partBox(data, c, p("drawer_front", 1, 1)).at[1] > partBox(data, c, p("drawer_front", 1, 0)).at[1]);
  assert.ok(partBox(data, c, p("drawer_left", 1)).at[0] < partBox(data, c, p("drawer_right", 1)).at[0]);
});

test("codes are listed in reading order and typed codes are forgiven", () => {
  const pieces = allPieces({ boards: [{ pieces: [{ code: "W1-C1-SH1", kind: "shelf", wall: 0, cell: 0, index: 0 }] },
    { pieces: [{ code: "W1-SIDE1", kind: "side", wall: 0, cell: null, index: 0 }] }] });
  assert.deepEqual(pieces.map((x) => x.code), ["W1-SIDE1", "W1-C1-SH1"]);
  assert.equal(findPiece(pieces, " w1 c1 sh1 ").code, "W1-C1-SH1");
  assert.equal(findPiece(pieces, "W9-TOP"), null);
});

test("the place is said in words", () => {
  assert.equal(describe(data, p("shelf", 0, 1)), "תא 1 משמאל, מדף 2 מלמטה");
  assert.equal(describe(data, p("drawer_back", 1, 0)), "תא 2 משמאל, מגירה 1 מלמטה, גב");
});
