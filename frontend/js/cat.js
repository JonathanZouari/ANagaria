// The cat that sleeps in the wardrobe (task 23): which shelf it chooses, and what it does when it is found.
// Pure functions in meters, no Three.js (the model itself is in cat-model.js). Display only, like clothes.js:
// the cat never touches the configuration, the price or apply_op.

/** The free space the cat needs, measured when it stretches and not only when it sleeps. */
export const CAT = { w: 0.47, h: 0.31, d: 0.32 };

/** The same text always gives the same number, so the cat's place never has to be stored. */
function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Where the cat may lie on a shelf: [from, to] for its middle, along the wall, or null when it does not fit. */
export function room({ x0, x1, gap, depth, clear = [-Infinity, Infinity] }) {
  const from = Math.max(x0, clear[0]) + CAT.w / 2, to = Math.min(x1, clear[1]) - CAT.w / 2;
  return gap >= CAT.h && depth >= CAT.d && to >= from ? [from, to] : null;
}

/**
 * The cat's shelf: always the same one for the same design, and another design usually gives another.
 * shelves: [{ wall, cell, shelf, x0, x1, gap, depth, clear }], where clear is the part of the wall that open doors leave free. Returns { ...shelf, x } or null when it fits nowhere.
 */
export function chooseShelf(shelves, seed) {
  let best = null;
  for (const s of shelves) {
    const free = room(s);
    if (!free) continue;
    const score = hash(`${seed}:${s.wall}:${s.cell}:${s.shelf}:${s.clear?.[0] ?? 0}`);
    if (!best || score > best.score) best = { ...s, score, x: score % 2 ? free[0] : free[1] };
  }
  return best;
}

// ---------- what it does when it is found: one eye, a stern look, a long stretch, and back to sleep ----------

export const WAKE_SECONDS = 4.4;
const ramp = (t, a, b) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/** The pose `t` seconds after it was touched: weights that add up to 1, and how open each eye is (0 to 1). */
export function poseAt(t) {
  const up = ramp(t, 0.6, 1.1), reach = ramp(t, 1.9, 2.5), rest = ramp(t, 3.2, 4);
  const blink = 1 - Math.max(0, 1 - Math.abs(t - 1.5) / 0.09);
  const shut = 1 - ramp(t, 3.7, WAKE_SECONDS), squint = 1 - 0.75 * reach * (1 - rest);
  return { sleep: 1 - up + up * reach * rest, alert: up * (1 - reach), stretch: up * reach * (1 - rest),
           eyes: [ramp(t, 0.05, 0.3) * blink * shut * squint, ramp(t, 0.6, 0.9) * blink * shut * squint] };
}
export const ASLEEP = { sleep: 1, alert: 0, stretch: 0, eyes: [0, 0] };
/** With motion turned off: one still picture of it awake. */
export const AWAKE = { sleep: 0, alert: 1, stretch: 0, eyes: [1, 1] };
