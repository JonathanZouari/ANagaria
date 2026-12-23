// Geometry helpers mirrored from backend/app/domain.py (cell_width, door_count). Keep in sync.
export const cellWidth = (wall) => Math.floor(wall.width / wall.cells.length);
export const hasRail = (cell) => cell.kind === "hang" || cell.kind === "combo";

export function doorCount(wall, doors, c) {
  if (doors === "hinged") return wall.cells.length;
  if (doors === "sliding") return Math.max(2, Math.ceil(wall.width / c.sliding_panel_max));
  return 0;
}

// ---------- sample clothes (display only: never part of the configuration, price or cut dimensions) ----------

const SHIRT = { width: 0.5, height: 0.72, thick: 0.044, pitch: 0.08, drop: 0.055, minHeight: 0.35, minWidth: 0.3 };
const TOWEL = { width: 0.28, height: 0.045, depth: 0.32, gap: 0.04, maxLayers: 5 };
const CLEAR = 0.03;  // free space kept between an item and any board
// Neutrals only, so the clothes never compete with the material the customer is choosing.
export const SHIRT_COLORS = ["#f4f1ea", "#8c8378", "#4a4a4f", "#b9a994", "#a3a6a8", "#5b5148", "#d9d3c7", "#6b6e72"];
export const TOWEL_COLORS = ["#efe9dd", "#b8b0a4", "#d8cfc0", "#9a9a96"];

/**
 * Shirts and towels that fit one cell, in meters. x is measured from the cell's centre, y from the floor, z from the back.
 * iw: inner width · depth: cabinet depth · panel: board thickness · base: top of the drawers or the bottom board
 * shelves: shelf centre heights, bottom up · top: underside of the top board · railY: rail height, or null · seed: varies the colors
 * Real garment sizes are kept and the count changes; an item that cannot fit is left out.
 */
export function sampleItems({ iw, depth, panel, base, shelves: all, top, railY = null, seed = 0 }) {
  const shelves = all.filter((y) => y > base);  // an invalid design can push shelves down into the drawers
  const shirts = [], towels = [];
  let ceiling = top;
  if (railY != null) {
    const floor = shelves.length ? shelves[shelves.length - 1] + panel / 2 : base;
    const y = railY - SHIRT.drop;
    const h = Math.min(SHIRT.height, y - floor - CLEAR), w = Math.min(SHIRT.width, depth - 2 * CLEAR);
    const usable = iw - 2 * CLEAR, count = Math.floor(usable / SHIRT.pitch + 1e-9);
    ceiling = railY - 0.02;
    if (h >= SHIRT.minHeight && w >= SHIRT.minWidth && count > 0) {
      ceiling = y - h;
      for (let i = 0; i < count; i++) {
        shirts.push({ x: -usable / 2 + (usable / count) * (i + 0.5), y, z: depth / 2, w, h, d: SHIRT.thick,
                      turn: 0.04 * Math.sin(i * 2.4 + seed), color: SHIRT_COLORS[(i * 3 + seed) % SHIRT_COLORS.length] });
      }
    }
  }
  const usable = iw - 2 * CLEAR;
  const w = Math.min(TOWEL.width, usable), d = Math.min(TOWEL.depth, depth - 0.04 - 2 * CLEAR);
  const stacks = Math.floor((usable + TOWEL.gap) / (w + TOWEL.gap) + 1e-9);
  shelves.forEach((sy, si) => {
    const y = sy + panel / 2;
    const limit = si + 1 < shelves.length ? shelves[si + 1] - panel / 2 : ceiling;
    const room = Math.floor((limit - y - CLEAR) / TOWEL.height);
    for (let s = 0; s < stacks; s++) {
      const layers = Math.min(room, TOWEL.maxLayers - ((s + si + seed) % 3));
      for (let l = 0; l < layers; l++) {
        towels.push({ x: (s - (stacks - 1) / 2) * (usable / stacks), y: y + l * TOWEL.height, z: depth - 0.02 - CLEAR - d / 2,
                      w, h: TOWEL.height, d, color: TOWEL_COLORS[(s + si + seed + (l >> 1)) % TOWEL_COLORS.length] });
      }
    }
  });
  return { shirts, towels };
}

// ---------- night lighting (display only: never part of the configuration, price or materials) ----------

const STRIP = { height: 0.008, width: 0.014, margin: 0.02, back: 0.3 };  // back: distance from the back, as a share of the depth

/**
 * LED strips for one cell: one under every shelf and one under the top board. Same units and arguments as sampleItems().
 * floor: top of the bottom board. Each strip lights the space from its board (top) down to the next surface (bottom).
 */
export function lightStrips({ iw, depth, panel, base, floor, shelves, top }) {
  const ys = shelves.filter((y) => y > base), undersides = [...ys.map((y) => y - panel / 2), top];
  return undersides.map((under, i) => ({
    y: under - STRIP.height / 2, z: depth * STRIP.back, length: iw - 2 * STRIP.margin, height: STRIP.height, width: STRIP.width,
    top: under, bottom: i ? ys[i - 1] + panel / 2 : floor,  // drawers have no lid, so light reaches the bottom board behind them
  })).filter((s) => s.top - s.bottom > 0.03);  // an invalid design can leave no space between shelves
}

/** Share of [a, b] that no door covers, 0 to 1. doors: [start, end] pairs, in any order. */
export function openShare(a, b, doors) {
  let covered = 0, from = a;
  for (const [s, e] of [...doors].sort((x, y) => x[0] - y[0])) {
    const lo = Math.max(from, s), hi = Math.min(b, e);
    if (hi > lo) { covered += hi - lo; from = hi; }
  }
  return 1 - covered / (b - a);
}

// ---------- assembly animation (display only: never part of the configuration, price or cut dimensions) ----------

export const ASSEMBLY_ORDER = ["body", "partition", "shelf", "drawer", "door"];
const ASSEMBLY = { step: 0.7, min: 2, partShare: 0.6 };  // seconds per kind and in total; share of a step that one part takes

/**
 * When each part moves, in seconds. kinds: the kind of every part, in any order. Kinds go one after the other, and the
 * parts of one kind follow each other within its step. A kind that the cabinet does not have takes no time.
 */
export function assemblyPlan(kinds) {
  const steps = ASSEMBLY_ORDER.filter((k) => kinds.includes(k));
  const total = Math.max(ASSEMBLY.min, steps.length * ASSEMBLY.step), step = total / steps.length;
  const seen = {}, count = {};
  kinds.forEach((k) => { count[k] = (count[k] || 0) + 1; });
  const parts = kinds.map((k) => {
    const i = (seen[k] = (seen[k] ?? -1) + 1), alone = count[k] === 1;
    const duration = alone ? step : step * ASSEMBLY.partShare;
    return { start: steps.indexOf(k) * step + (alone ? 0 : ((step - duration) * i) / (count[k] - 1)), duration };
  });
  return { steps, parts, total };
}
