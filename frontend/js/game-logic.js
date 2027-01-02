// Carpenter's Tetris (task 33): geometry and scoring, in millimetres. No DOM here.
// A placement is { board, x, y, w, h }: x runs along the board's length, y across it.

export const BOARD = { w: 2440, h: 1220 };

export const overlaps = (a, b) =>
  a.board === b.board && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export const inside = (p) => p.x >= 0 && p.y >= 0 && p.x + p.w <= BOARD.w && p.y + p.h <= BOARD.h;

export const fits = (p, others) => inside(p) && !others.some((o) => overlaps(p, o));

export const clamp = (p) => ({ ...p,
  x: Math.max(0, Math.min(p.x, BOARD.w - p.w)), y: Math.max(0, Math.min(p.y, BOARD.h - p.h)) });

/** Pull a nearly-flush part against the board's edge or a neighbour's, each axis on its own. */
export function snap(p, others, tolerance = 30) {
  const near = others.filter((o) => o.board === p.board);
  const axis = (at, size, end, edges) => {
    const stops = [0, end - size, ...edges.flatMap(([start, length]) => [start, start + length, start - size, start + length - size])];
    const best = stops.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
    return Math.abs(best - at) <= tolerance ? best : at;
  };
  return clamp({ ...p,
    x: axis(p.x, p.w, BOARD.w, near.map((o) => [o.x, o.w])),
    y: axis(p.y, p.h, BOARD.h, near.map((o) => [o.y, o.h])) });
}

/**
 * The share of the wood used up that did not become a part, 0 to 1. Every board in use counts whole,
 * except the one that reaches the least: it counts up to its farthest part, the rest is kept for later.
 */
export function waste(placed) {
  if (!placed.length) return 0;
  const reach = new Map();
  for (const p of placed) reach.set(p.board, Math.max(reach.get(p.board) ?? 0, p.x + p.w));
  const used = (reach.size * BOARD.w - (BOARD.w - Math.min(...reach.values()))) * BOARD.h;
  return 1 - placed.reduce((sum, p) => sum + p.w * p.h, 0) / used;
}

export const percent = (share) => Math.round(share * 1000) / 10;

/** Judged on the number the player sees, so 15.0% is three stars. */
export const stars = (share) => (percent(share) <= 15 ? 3 : percent(share) <= 25 ? 2 : 1);
