// Task 22: which doors and drawers can be open together, and the sounds they make.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anyDoor, arrange, cellParts, drawerBlock, setAll, sync, toggleDoor, toggleDrawer, touchText, whisperingDrawer } from "../js/openings.js";
import { soundsOf, voices } from "../js/sounds.js";

const c = { panel: 18, drawer_height: 200, sliding_panel_max: 1000 };
const cells = (n, drawers = 2) => Array.from({ length: n }, () => ({ kind: "shelves", shelves: 2, drawers }));
const design = (doors, width = 1800, n = 3, walls = 1) => ({ doors, height: 2400, depth: 600, walls: Array.from({ length: walls }, () => ({ width, cells: cells(n) })) });

test("one hinged door moves alone, and closing it puts its own drawers in", () => {
  const d = design("hinged");
  let s = setAll(d, c, false);
  s = toggleDoor(s, d, c, 0, 1).state;
  assert.deepEqual(s.doors, [[0, 1, 0]]);
  s = toggleDrawer(s, d, c, 0, 1, 0).state;
  s = toggleDrawer(s, d, c, 0, 2, 1).state;  // behind a closed door: the door opens too
  assert.deepEqual([s.doors, [...s.drawers]], [[[0, 1, 1]], ["drawer:0:1:0", "drawer:0:2:1"]]);
  const shut = toggleDoor(s, d, c, 0, 1);
  assert.equal(shut.opened, false);
  assert.deepEqual([...shut.state.drawers], ["drawer:0:2:1"]);
});

test("sliding panels never share a place on their track, whatever is pressed", () => {
  for (const [width, n] of [[1800, 3], [2400, 3], [3000, 4], [4000, 5]]) {
    const d = design("sliding", width, n), count = setAll(d, c, false).doors[0].length;
    let s = setAll(d, c, true), seed = 7;
    for (let k = 0; k < 400; k++) {
      seed = (seed * 48271) % 2147483647;
      const i = seed % count, before = s, r = toggleDoor(s, d, c, 0, i);
      s = r.state;
      const at = s.doors[0].map((o, j) => j + o);
      assert.ok(at.every((x) => x >= 0 && x < count));
      for (const track of [0, 1]) { const t = at.filter((_, j) => j % 2 === track); assert.deepEqual(t, [...new Set(t)].sort((a, b) => a - b)); }
      if (r.opened) assert.ok(!at.includes(i), `door ${i} opened but its place is covered: ${at}`);
      else assert.equal(s.doors[0][i], 0);
      assert.ok(before !== s);
    }
  }
});

test("opening all sliding doors looks as it always did: the front panels move one place", () => {
  assert.deepEqual(setAll(design("sliding", 3000, 3), c, true).doors, [[0, -1, 0]]);
  assert.deepEqual(setAll(design("sliding", 4000, 4), c, true).doors, [[0, -1, 0, -1]]);
  assert.equal(arrange(2, new Set([0, 1])), null);
});

test("a drawer that can never open says why: a sliding panel, or the cabinet round the corner", () => {
  const two = design("sliding");  // 2 panels in front of 3 cells
  assert.deepEqual([0, 1, 2].map((i) => drawerBlock(two, c, 0, i)), [null, "sliding", null]);
  assert.equal(toggleDrawer(setAll(two, c, true), two, c, 0, 1, 0).block, "sliding");
  const u = design("none", 3000, 3, 3);
  assert.deepEqual([0, 1, 2].map((i) => drawerBlock(u, c, 0, i)), ["wall", null, "wall"]);
  assert.deepEqual([0, 1, 2].map((i) => drawerBlock(u, c, 1, i)), [null, null, null]);
});

test("a drawer closes the drawer it would run into", () => {
  const l = design("none", 2400, 3, 2);
  let s = toggleDrawer(setAll(l, c, true), l, c, 0, 1, 0).state;
  s = toggleDrawer(s, l, c, 1, 2, 0).state;  // next to the corner, across the first one
  assert.deepEqual([...s.drawers], ["drawer:1:2:0"]);
  const wide = { ...l, walls: [{ width: 3600, cells: cells(3) }, l.walls[1]] };  // here they are far apart, until the wall gets shorter
  s = toggleDrawer(toggleDrawer(setAll(wide, c, true), wide, c, 0, 1, 0).state, wide, c, 1, 2, 0).state;
  assert.equal(s.drawers.size, 2);
  assert.deepEqual([...sync(s, l, c, true).drawers], ["drawer:1:2:0"]);
});

test("an edit keeps what is open where it still exists", () => {
  const d = design("hinged");
  let s = toggleDrawer(setAll(d, c, false), d, c, 0, 1, 1).state;
  const fewer = { ...d, walls: [{ width: 1800, cells: cells(3, 1) }] };
  assert.deepEqual(sync(s, d, c, true), s);
  assert.deepEqual([sync(s, fewer, c, true).doors, sync(s, fewer, c, true).drawers.size], [[[0, 1, 0]], 0]);
  assert.ok(anyDoor(sync(s, design("sliding"), c, true)));
});

test("the whispering drawer: the same one for a design, spread over designs, and always one that opens", () => {
  const d = design("sliding"), found = new Set();
  for (let i = 0; i < 60; i++) {
    const key = whisperingDrawer(d, c, `design${i}`), [, wi, ci] = key.split(":").map(Number);
    assert.equal(key, whisperingDrawer(d, c, `design${i}`));
    assert.equal(drawerBlock(d, c, wi, ci), null);
    found.add(key);
  }
  assert.equal(found.size, 4);
  assert.equal(whisperingDrawer({ ...d, walls: [{ width: 1800, cells: cells(3, 0) }] }, c, "x"), null);
});

test("words and buttons for a cell", () => {
  const d = design("hinged"), s = toggleDrawer(setAll(d, c, false), d, c, 0, 1, 1).state;
  assert.deepEqual(cellParts(s, d, c, 0, 1), { door: { index: 1, open: true }, block: null, drawers: [false, true] });
  assert.equal(touchText(d, { kind: "drawer", wall: 0, cell: 1, index: 1, opened: true, block: null, shut: 0 }), "מגירה 2 (עליונה) בתא 2 נפתחה");
  assert.equal(touchText(d, { kind: "door", wall: 0, index: 1, opened: false, block: null, shut: 1 }), "הדלת של תא 2 נסגרה. מגירה אחת נסגרה בגללה");
});

test("sounds are short, quiet and exist for every movement", () => {
  for (const kind of ["door", "drawer"]) for (const sliding of [true, false]) {
    assert.ok(soundsOf({ kind, sliding, opening: true, shut: false }).length);
    assert.ok(soundsOf({ kind, sliding, opening: false, shut: true }).length);
  }
  for (const name of ["door-open", "door-close", "slide", "drawer-open", "drawer-close", "blocked", "whisper"]) {
    const list = voices(name, 1);
    assert.ok(list.length, name);
    assert.ok(Math.max(...list.map((v) => v.at + v.dur)) <= 1, name);
    assert.ok(list.every((v) => v.gain > 0 && v.gain <= 0.4 && v.freq > 0 && v.to > 0), name);
  }
});
