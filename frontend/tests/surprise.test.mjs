import test from "node:test";
import assert from "node:assert/strict";
import { blocked, diffOps, pickDesign } from "../js/surprise.js";
import { cellWidth } from "../js/geometry.js";

const c = { panel: 18, rail_min_depth: 550, drawer_min_cell_width: 450, drawer_height: 200, hang_height: 1000, shelf_gap: 250, max_count: 8 };
const materials = [{ code: "oak", price_pct: 125 }, { code: "white", price_pct: 100 }, { code: "none", price_pct: null }];
const cell = { kind: "shelves", shelves: 2, drawers: 0 };
const design = (patch) => ({ category: "wardrobe", height: 2400, depth: 600, material: "oak", doors: "hinged", mirror: false, handle: "bar",
  walls: [{ width: 2400, cells: [cell, cell, cell] }], ...patch });
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test("every result fits the rules, whatever the room", () => {
  const rooms = [design(), design({ depth: 350 }), design({ height: 1800, walls: [{ width: 1200, cells: [cell, cell, cell] }] }),
    design({ height: 2800, walls: [{ width: 4000, cells: [cell, cell, cell, cell] }] })];
  for (let seed = 1; seed <= 400; seed++) {
    const room = rooms[seed % rooms.length], out = pickDesign(room, c, materials, seeded(seed));
    assert.notEqual(out.material, "none");
    for (const wall of out.walls) {
      assert.equal(wall.cells.length, room.walls[0].cells.length);
      for (const it of wall.cells) {
        const rail = it.kind === "hang" || it.kind === "combo";
        assert.ok(!rail || room.depth >= c.rail_min_depth, "rail needs depth");
        assert.ok(!it.drawers || cellWidth(wall) >= c.drawer_min_cell_width, "drawers need width");
        assert.ok(it.shelves >= 0 && it.shelves <= c.max_count && it.drawers >= 0 && it.drawers <= c.max_count);
        assert.ok(it.drawers * c.drawer_height + (rail ? c.hang_height : 0) + it.shelves * c.shelf_gap <= room.height - 2 * c.panel, "fits the height");
      }
    }
  }
});

test("the operations keep the measurements and can take the design back", () => {
  const from = design(), to = pickDesign(from, c, materials, seeded(7));
  assert.ok(diffOps(from, to).every(([op]) => op === "update_cell" || op === "set_appearance"));
  assert.deepEqual(diffOps(from, from), []);
  assert.ok(diffOps(to, from).length);
});

test("bad measurements stop the draw, a fixable cell does not", () => {
  assert.ok(blocked([{ code: "width_range" }]) && blocked([{ code: "cell_narrow" }]));
  assert.ok(!blocked([{ code: "count_range" }, { code: "collision" }, { code: "rail_depth" }]));
});
