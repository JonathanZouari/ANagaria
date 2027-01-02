import test from "node:test";
import assert from "node:assert/strict";
import { BODY, clearance, floorPlan, settle, walk } from "../js/walk.js";

const c = { panel: 18, sliding_panel_max: 1000 };
const wall = (width, n = 3) => ({ width, cells: Array.from({ length: n }, () => ({ kind: "shelves", shelves: 3, drawers: 0 })) });
const room = (widths, doors = "none") => ({ category: "walkin", depth: 600, height: 2400, doors, walls: widths.map((w) => wall(w)) });

test("לא עוברים דרך קירות, מכל כיוון ובכל מבנה", () => {
  for (const widths of [[2400], [2400, 1800], [2400, 1800, 1800], [3000, 1000, 2600]]) {
    for (const doors of ["none", "sliding", "hinged"]) {
      const plan = floorPlan(room(widths, doors), c);
      assert.ok(clearance(plan, plan.start) >= BODY, `${widths} ${doors}: מתחילים בתוך קיר`);
      for (let deg = 0; deg < 360; deg += 5) {
        const a = (deg * Math.PI) / 180;
        let at = plan.start;
        for (let i = 0; i < 20; i++) {
          at = walk(plan, at, Math.cos(a) * 0.5, Math.sin(a) * 0.5);
          assert.ok(clearance(plan, at) >= BODY - 1e-9, `${widths} ${doors} ${deg}`);
        }
        assert.ok(at.x >= plan.limits.x[0] && at.x <= plan.limits.x[1] && at.z <= plan.limits.z[1]);
      }
    }
  }
});

test("צעד אחד ענק לא מדלג מעל קיר", () => {
  const plan = floorPlan(room([2400, 1800, 1800]), c);
  const at = walk(plan, plan.start, 0, -50);
  assert.ok(at.z >= 0.6 + BODY - 1e-9);
  assert.ok(at.z < 0.6 + BODY + 0.06, "נעצרים קרוב לקיר ולא באמצע החדר");
});

test("הליכה באלכסון מחליקה לאורך הקיר", () => {
  const plan = floorPlan(room([2400, 1800, 1800]), c);
  const from = walk(plan, plan.start, 5, 0), to = walk(plan, from, 0.3, -0.3);
  assert.ok(Math.abs(to.x - from.x) < 0.06);
  assert.ok(from.z - to.z > 0.25);
});

test("דלת שנפתחת על המבקר לא כולאת אותו, ודלת פתוחה חוסמת", () => {
  const data = room([2400, 1800], "hinged"), open = floorPlan(data, c, true);
  const leaf = open.obstacles.filter((o) => o.leaf)[1], on = { x: (leaf.a[0] + leaf.b[0]) / 2, z: (leaf.a[1] + leaf.b[1]) / 2 + 0.05 };
  assert.ok(clearance(open, on) < BODY);
  const out = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => walk(open, on, x * 0.3, z * 0.3));
  assert.ok(out.some((p) => Math.hypot(p.x - on.x, p.z - on.z) > 0.05));
  assert.ok(open.obstacles.length > floorPlan(data, c, false).obstacles.length);
});

test("אין כניסה כשהמעבר בין שני קירות צר מדי", () => {
  assert.equal(floorPlan(room([1700, 1800, 1800]), c).fits, false);
  assert.equal(floorPlan(room([2400, 1800, 1800]), c).fits, true);
  assert.equal(floorPlan(room([1000, 1800]), c).fits, true);
});

test("כשהחדר משתנה סביב המבקר הוא אף פעם לא נתקע", () => {
  for (const doors of ["none", "hinged"]) {
    for (const [from, to] of [[[2400, 3000], [2400, 1000]], [[2400, 3000, 3000], [2400, 1000, 1000]], [[4000], [2400]], [[2400, 1800], [2400, 1800]]]) {
      const before = floorPlan(room(from, doors), c), after = floorPlan(room(to, doors), c, true);
      for (let x = before.limits.x[0]; x <= before.limits.x[1]; x += 0.1) {
        for (let z = before.limits.z[0]; z <= before.limits.z[1]; z += 0.1) {
          if (clearance(before, { x, z }) < BODY) continue;
          const at = settle(after, { x, z });
          const moves = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => walk(after, at, dx * 0.2, dz * 0.2));
          assert.ok(moves.some((p) => Math.hypot(p.x - at.x, p.z - at.z) > 0.1), `${doors} ${from} ${x} ${z}`);
        }
      }
    }
  }
});
