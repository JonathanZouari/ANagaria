globalThis.window = {};
import assert from "node:assert/strict";
import test from "node:test";
const { author, changes } = await import("../js/history.js");

const cell = (kind, shelves = 0, drawers = 0) => ({ kind, shelves, drawers });
const base = { category: "wardrobe", height: 2400, depth: 600, material: "oak", doors: "hinged", mirror: false, handle: "bar",
               walls: [{ width: 2400, cells: [cell("hang", 1), cell("shelves", 4, 2), cell("combo", 1, 2)] }] };
const cells = (...list) => ({ ...base, walls: [{ width: 2400, cells: list }] });

test("sizes and appearance", () => {
  assert.deepEqual(changes(base, { ...base, height: 2300, doors: "sliding", mirror: true }),
    ["הגובה השתנה מ-240 ל-230 ס״מ", "דלתות הזזה", "נוספה דלת מראה"]);
  assert.deepEqual(changes(base, { ...base, material: "white" }, { white: "לבן מט" }), ["חומר: לבן מט"]);
  assert.deepEqual(changes(base, { ...base, material: "gone" }), ["חומר: כבר לא בקטלוג"]);
});

test("one cell is told exactly, a whole new inside as one change", () => {
  const [a, b, c] = base.walls[0].cells;
  assert.deepEqual(changes(base, cells(a, { ...b, drawers: 4 }, c)), ["בתא 2 מגירות: 4 (היו 2)"]);
  assert.deepEqual(changes(base, cells(cell("shelves", 6), b, c)), ["תא 1: מדפים"]);
  assert.deepEqual(changes(base, cells(cell("drawers"), cell("drawers"), cell("drawers"))), ["החלוקה הפנימית השתנתה"]);
});

test("a different number of cells or walls does not break the comparison", () => {
  const narrow = { ...base, walls: [{ width: 1600, cells: base.walls[0].cells.slice(0, 2) }] };
  assert.deepEqual(changes(base, narrow), ["הרוחב השתנה מ-240 ל-160 ס״מ", "תאים: 2 (היו 3)"]);
  const walkin = { ...base, category: "walkin", walls: [base.walls[0], base.walls[0]] };
  assert.deepEqual(changes(base, walkin), ["סוג: חדר ארונות", "קירות: 2 (היה 1)"]);
});

test("no visible change still says something", () => assert.deepEqual(changes(base, { ...base }), ["בלי שינוי שרואים"]));

test("the author depends on who is reading", () => {
  assert.deepEqual(["create", "manual", "agent", "admin"].map((s) => author(s, false)), ["אתם", "אתם", "נועה", "הנגר"]);
  assert.deepEqual(["manual", "agent", "admin"].map((s) => author(s, true)), ["הלקוח", "נועה", "אתם"]);
});
