// "Walk inside" (task 19): the floor plan of a walk-in closet and movement in it. Pure functions, no Three.js.
// Metres. x and z as in viewer3d.js: wall 1 is at z = 0 and faces +z, wall 2 is on the left, wall 3 on the right.
import { doorCount } from "./geometry.js";

export const EYE = 1.6;        // camera height
export const BODY = 0.25;      // how close the camera may come to anything solid
export const MIN_AISLE = 0.6;  // narrower than this between two facing walls: no entry
const OUTSIDE = 1;             // how far one may step out through an open side
const DOOR_OPEN = (100 * Math.PI) / 180;  // same angle as the hinged doors in viewer3d.js
const M = (mm) => mm / 1000;

/** A point on wall `wi` (x along the wall, z out of it) in room coordinates. Mirrors the wall placement in viewer3d.js. */
function toRoom(data, wi, x, z) {
  const depth = M(data.depth), wall = M(data.walls[wi].width);
  if (wi === 1) return [z, depth + wall - x];
  if (wi === 2) return [M(data.walls[0].width) - z, depth + x];
  return [x, z];
}

/** What blocks the way ({ a, b } is a rectangle by two corners, or an open door leaf when `leaf`), the limits, and where to start. */
export function floorPlan(data, c, doorsOpen = false) {
  const D = M(data.depth), p = M(c.panel), [main, left, right] = data.walls.map((w) => M(w.width));
  const front = D + ({ hinged: p + 0.04, sliding: 2.2 * p + 0.04 }[data.doors] || 0);
  const obstacles = data.walls.map((w, wi) => ({ a: toRoom(data, wi, 0, 0), b: toRoom(data, wi, M(w.width), front) }));
  if (data.doors === "hinged" && doorsOpen) {
    data.walls.forEach((w, wi) => {
      const n = doorCount(w, data.doors, c), leaf = M(w.width) / n;
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? -1 : 1, hinge = (i % 2 ? i + 1 : i) * leaf;
        obstacles.push({ leaf: true, a: toRoom(data, wi, hinge, D + p / 2),
          b: toRoom(data, wi, hinge + side * leaf * Math.cos(DOOR_OPEN), D + p / 2 + leaf * Math.sin(DOOR_OPEN)) });
      }
    });
  }
  const x0 = left ? front : 0, x1 = right ? main - front : main, side = Math.max(left || 0, right || 0) || 2;
  return {
    obstacles,
    fits: !(left && right) || x1 - x0 >= MIN_AISLE,
    limits: { x: [left ? 0 : -OUTSIDE, right ? main : main + OUTSIDE], z: [D, D + Math.max(side, 1.5) + OUTSIDE] },
    start: { x: right ? (x0 + x1) / 2 : Math.max(left ? x0 + 0.5 : 0, (x0 + x1) / 2), z: Math.max(front + BODY + 0.1, D + side - 0.2) },
  };
}

/** Distance from a point to an obstacle; negative inside a rectangle. */
function distance({ a, b, leaf }, { x, z }) {
  if (leaf) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
  }
  const ox = Math.abs(x - (a[0] + b[0]) / 2) - Math.abs(b[0] - a[0]) / 2;
  const oz = Math.abs(z - (a[1] + b[1]) / 2) - Math.abs(b[1] - a[1]) / 2;
  return Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) + Math.min(Math.max(ox, oz), 0);
}

export const clearance = (plan, at) => Math.min(...plan.obstacles.map((o) => distance(o, at)));

/** Too close is allowed only when moving away, so a door that opens onto the visitor does not hold them. */
function allowed(plan, from, to) {
  const { x, z } = plan.limits;
  if (to.x < x[0] || to.x > x[1] || to.z < z[0] || to.z > z[1]) return false;
  return plan.obstacles.every((o) => { const d = distance(o, to); return d >= BODY || d > distance(o, from); });
}

/** Walk by (dx, dz) from a point, sliding along whatever is in the way. Returns the new point. */
export function walk(plan, from, dx, dz) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.05));  // short steps: nothing can be jumped over
  let at = { x: from.x, z: from.z };
  for (let i = 0; i < n; i++) {
    const next = [[dx, dz], [dx, 0], [0, dz]].map(([mx, mz]) => ({ x: at.x + mx / n, z: at.z + mz / n }))
      .find((to) => (to.x !== at.x || to.z !== at.z) && allowed(plan, at, to));
    if (!next) break;
    at = next;
  }
  return at;
}

/** Where a visitor standing at `at` ends up when the room changes around them: the same spot if possible, else the entrance. */
export function settle(plan, at) {
  const inside = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));
  const to = { x: inside(at.x, plan.limits.x), z: inside(at.z, plan.limits.z) };
  const inWall = plan.obstacles.some((o) => !o.leaf && distance(o, to) < BODY / 2);
  const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => {
    const p = walk(plan, to, dx * 0.2, dz * 0.2);
    return Math.hypot(p.x - to.x, p.z - to.z) > 0.1;
  });
  return inWall || !free ? { ...plan.start } : to;
}
