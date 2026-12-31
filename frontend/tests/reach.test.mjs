import test from "node:test";
import assert from "node:assert/strict";
import { cellHeights } from "../js/geometry.js";
import { parseHeight, reachList, reachOf, reachText, tooHigh } from "../js/reach.js";

const c = { panel: 18, drawer_height: 200, hang_height: 1000 };
const design = (height, ...walls) => ({ height, walls: walls.map((cells) => ({ width: 800 * cells.length, cells })) });
const cell = (kind, shelves, drawers = 0) => ({ kind, shelves, drawers });

test("גובה: רק ערכים הגיוניים", () => {
  assert.equal(parseHeight("160"), 160);
  assert.equal(parseHeight(" 165.5 "), 165.5);
  assert.deepEqual([parseHeight("100"), parseHeight("210")], [100, 210]);
  for (const bad of ["", " ", "99", "211", "abc", "-160", "1.6", "1e9"]) assert.equal(parseHeight(bad), null, bad);
});

test("הישג יד: 1.2 מגובה הגוף, והשרפרף מוסיף 30 ס״מ", () => {
  assert.equal(reachOf(160), 1920);
  assert.equal(reachOf(160, true), 2220);
});

test("גובה המדפים: מעל המגירות, ומתחת לאזור התלייה", () => {
  assert.deepEqual(cellHeights(cell("shelves", 1), 2036, c).shelves, [1018]);
  const combo = cellHeights(cell("combo", 1, 2), 2400, c);
  assert.deepEqual([combo.base, combo.shelfTop, combo.rail], [418, 1382, 2302]);
  assert.deepEqual(combo.shelves, [900]);
});

test("המדף העליון גבוה מדי לאדם נמוך, ובהישג יד לאדם גבוה", () => {
  const data = design(2400, [cell("shelves", 4, 2)]);  // top shelf surface: 1998 mm
  assert.deepEqual(tooHigh(data, c, reachOf(160)), [{ wall: 0, cell: 0, kind: "shelf", index: 3, height: 1998 }]);
  assert.deepEqual(tooHigh(data, c, reachOf(167)), []);
});

test("הגבול: מדף בדיוק בגובה היד הוא בהישג יד", () => {
  const data = design(2400, [cell("shelves", 4, 2)]);
  assert.equal(tooHigh(data, c, 1998).length, 0);
  assert.equal(tooHigh(data, c, 1990).length, 1);
});

test("מוט תלייה, כמה קירות, ובלי מדפים", () => {
  const data = design(2400, [cell("hang", 1)], [cell("drawers", 0, 4), cell("shelves", 6)]);
  const items = tooHigh(data, c, reachOf(175));
  assert.deepEqual(items.map((i) => [i.wall, i.cell, i.kind, i.index]), [[0, 0, "rail", 0]]);
  assert.deepEqual(reachList(items, 2), ["קיר 1, תא 1: מוט התלייה, בגובה 230 ס״מ"]);
  assert.equal(tooHigh(data, c, reachOf(100)).filter((i) => i.wall === 1).length, 3);
});

test("ניסוח: יחיד, רבים והכול בהישג יד", () => {
  const shelf = { wall: 0, cell: 1, kind: "shelf", index: 3, height: 1998 }, rail = { ...shelf, kind: "rail" };
  assert.equal(reachText([], 2100), "מגיעים בערך עד 210 ס״מ. כל המדפים ומוטות התלייה בהישג יד.");
  assert.equal(reachText([shelf], 1920), "מגיעים בערך עד 192 ס״מ. מדף אחד גבוה מדי.");
  assert.equal(reachText([shelf, shelf, rail], 1920), "מגיעים בערך עד 192 ס״מ. 2 מדפים ו־מוט תלייה אחד גבוהים מדי.".replace("ו־מוט", "ומוט"));
  assert.equal(reachText([shelf, rail, rail], 1920), "מגיעים בערך עד 192 ס״מ. מדף אחד ו־2 מוטות תלייה גבוהים מדי.");
  assert.deepEqual(reachList([shelf], 1), ["תא 2: מדף 4 מלמטה, בגובה 200 ס״מ"]);
});

test("ההשוואה בס״מ שלמים, כמו שמוצג", () => {
  const data = design(2400, [cell("shelves", 6, 4)]);
  for (let cm = 100; cm <= 210; cm++) for (const i of tooHigh(data, c, reachOf(cm))) assert.ok(Math.round(i.height / 10) > Math.round(reachOf(cm) / 10), `${cm}`);
});

test("תא של מגירות בלבד: לא נטען שהמגירות בהישג יד", () => {
  assert.equal(reachText(tooHigh(design(2400, [cell("drawers", 0, 8)]), c, 1320), 1320), "מגיעים בערך עד 132 ס״מ. כל המדפים ומוטות התלייה בהישג יד.");
});
