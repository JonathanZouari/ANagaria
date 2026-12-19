import { test } from "node:test";
import assert from "node:assert/strict";
import { comparisonRows, toggleSelection } from "../js/catalog-compare.mjs";

test("selection allows up to three distinct models and removal", () => {
  let selected = new Set();
  for (const id of [1, 2, 3, 4]) selected = toggleSelection(selected, id);
  assert.deepEqual([...selected], [1, 2, 3]);
  assert.deepEqual([...toggleSelection(selected, 2)], [1, 3]);
});

test("differences use values and preserve unavailable prices", () => {
  const template = { walls: [{ width: 1800 }], height: 2400, depth: 600, material: "oak", doors: "hinged" };
  const rows = comparisonRows([
    { template, price: { available: true, total: 1000, currency: "ILS" } },
    { template: { ...template, doors: "sliding" }, price: { available: false } },
  ]);
  assert.equal(rows.find(r => r.key === "width").different, false);
  assert.equal(rows.find(r => r.key === "doors").different, true);
  assert.deepEqual(rows.find(r => r.key === "price").values, [[1000, "ILS"], null]);
});
