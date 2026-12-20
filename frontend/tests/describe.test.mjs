import assert from "node:assert/strict";
import { test } from "node:test";
import { describeChange, describeDesign } from "../js/describe.js";

const M = { oak: "אלון טבעי", walnut: "עץ אגוז" };
const cell = (kind, shelves = 0, drawers = 0) => ({ kind, shelves, drawers });
const base = () => ({ category: "wardrobe", height: 2500, depth: 600, material: "oak", doors: "hinged", handle: "bar", mirror: false,
  walls: [{ width: 2400, cells: [cell("hang", 1), cell("shelves", 4), cell("combo", 1, 2)] }] });

test("summary for single wall", () => {
  const d = describeDesign(base(), M);
  assert.match(d.summary, /240/);
  assert.match(d.summary, /אלון טבעי/);
  assert.equal(d.cells.length, 3);
  assert.ok(d.cells.every((c) => !c.label.includes("קיר")));
  assert.match(d.cells[1].label, /^תא 2: מדפים, 4 מדפים, רוחב 80 ס״מ$/);
});

test("labels include wall for walk-in", () => {
  const data = { ...base(), category: "walkin", walls: [base().walls[0], { width: 1200, cells: [cell("drawers", 3, 4)] }] };
  const d = describeDesign(data, M);
  assert.match(d.cells[0].label, /^קיר 1, תא 1/);
  assert.deepEqual([d.cells[3].wall, d.cells[3].cell], [1, 0]);
  assert.match(d.cells[3].label, /^קיר 2, תא 1/);
});

test("change: material", () => {
  assert.match(describeChange(base(), { ...base(), material: "walnut" }, M), /עץ אגוז/);
});

test("change: none", () => {
  assert.equal(describeChange(base(), base(), M), null);
});

test("change: drawers", () => {
  const next = base();
  next.walls[0].cells[1] = cell("shelves", 4, 2);
  const s = describeChange(base(), next, M);
  assert.match(s, /תא 2/);
  assert.match(s, /2 מגירות/);
});

test("change: dimension", () => {
  assert.match(describeChange(base(), { ...base(), height: 2200 }, M), /גובה.*220/);
});
