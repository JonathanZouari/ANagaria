// "Surprise me" (task 28): a random design that keeps the customer's room measurements.
// Nothing here changes a design by itself: every change goes to the server as a normal operation (apply_op).
// The first part is pure logic (no DOM), so it can be tested with `node --test`.
import { cellWidth } from "./geometry.js";

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const between = (rng, lo, hi) => lo + Math.floor(rng() * (Math.max(lo, hi) - lo + 1));

/** Measurements the server already rejects. A random interior cannot fix them. */
export const blocked = (issues) => issues.some((i) => /_range$|^cell_narrow$|^walls_count$/.test(i.code) && i.code !== "count_range");

/** One cell of the given kind that fits the height (rules: domain.validate). */
function makeCell(kind, data, wall, c, rng) {
  const rail = kind === "hang" || kind === "combo";
  let free = data.height - 2 * c.panel - (rail ? c.hang_height : 0);
  const drawersFit = cellWidth(wall) >= c.drawer_min_cell_width ? Math.min(c.max_count, Math.floor(free / c.drawer_height)) : 0;
  const drawers = kind === "drawers" || kind === "combo" ? Math.min(drawersFit, between(rng, 2, kind === "combo" ? 2 : 4)) : 0;
  free -= drawers * c.drawer_height;
  const most = Math.max(0, Math.min(c.max_count, Math.floor(free / c.shelf_gap)));
  const shelves = Math.min(most, kind === "shelves" ? between(rng, 3, 6) : kind === "drawers" ? between(rng, 1, 3) : between(rng, 0, 1));
  return { kind, shelves, drawers };
}

/** Each wall is mirrored around its middle, which looks planned, and keeps a place to hang whenever a rail fits. */
function makeWall(data, wall, c, rng) {
  const n = wall.cells.length, rail = data.depth >= c.rail_min_depth && data.height - 2 * c.panel >= c.hang_height;
  const drawers = cellWidth(wall) >= c.drawer_min_cell_width;
  const kinds = ["shelves", ...(rail ? ["hang", "hang", "combo"] : []), ...(drawers ? ["drawers"] : [])];
  const half = Array.from({ length: Math.ceil(n / 2) }, () => pick(rng, kinds));
  if (rail && !half.some((k) => k === "hang" || k === "combo")) half[between(rng, 0, half.length - 1)] = pick(rng, ["hang", "combo"]);
  const cells = half.map((kind) => makeCell(kind, data, wall, c, rng));
  return { ...wall, cells: Array.from({ length: n }, (_, i) => cells[Math.min(i, n - 1 - i)]) };
}

export function pickDesign(data, c, materials, rng = Math.random) {
  const priced = materials.filter((m) => m.price_pct != null).map((m) => m.code);
  const others = priced.filter((code) => code !== data.material);
  const doors = data.category === "walkin" ? data.doors : pick(rng, ["hinged", "hinged", "sliding", "none"]);
  return {
    ...data,
    walls: data.walls.map((w) => makeWall(data, w, c, rng)),
    material: others.length ? pick(rng, others) : data.material,
    doors,
    mirror: doors !== "none" && rng() < 0.3,
    handle: doors === "none" ? data.handle : pick(rng, ["bar", "knob", "push"]),
  };
}

/** The operations that turn the interior and looks of `from` into `to`. Measurements are never touched. */
export function diffOps(from, to) {
  const ops = [];
  to.walls.forEach((w, wall) => w.cells.forEach((cell, i) => {
    const now = from.walls[wall]?.cells[i];
    if (now && (now.kind !== cell.kind || now.shelves !== cell.shelves || now.drawers !== cell.drawers))
      ops.push(["update_cell", { wall, cell: i, kind: cell.kind, shelves: cell.shelves, drawers: cell.drawers }]);
  }));
  const looks = Object.fromEntries(["material", "doors", "mirror", "handle"].filter((k) => from[k] !== to[k]).map((k) => [k, to[k]]));
  if (Object.keys(looks).length) ops.push(["set_appearance", looks]);
  return ops;
}
