// "How it's built" (TASKS #4): progress of the assembly animation (0..1) → where every part is in its trip
// from the flat-pack stack to its place. Pure functions, no DOM and no Three.js (same pattern as landing-timeline.js).

/** Whole run in seconds, door opening and camera return included (the task allows 2 to 4). */
export const DURATION = 3;

/** Build order. Each stage waits for the previous one to finish. */
export const STAGES = [
  ["body", "גוף"],
  ["divider", "מחיצות"],
  ["shelf", "מדפים ומוטות"],
  ["drawer", "מגירות"],
  ["door", "דלתות"],
];
export const FINISH_LABEL = "פתיחת דלתות";

const BUILD_END = 0.8;   // the five stages share 0..0.8; then the doors open and the camera returns to the front
const SPREAD = 0.45;     // inside a stage, part starts are spread over this share of the stage, so they rise one by one
const SWEEP = 0.6;       // radians the camera swings around the wardrobe at the middle of the run

const clamp = (x) => Math.min(1, Math.max(0, x));
/** Soft landing: fast start, slows to a stop (cubic ease-out). */
export const easeSoft = (t) => 1 - (1 - clamp(t)) ** 3;
const smooth = (t) => { const x = clamp(t); return x * x * (3 - 2 * x); };

/** [start, end] of stage i in run progress. */
export function stageWindow(i) {
  const w = BUILD_END / STAGES.length;
  return [i * w, (i + 1) * w];
}

/** How far part k of n in stage i is on its way to its place (0 = in the stack, 1 = in place), eased. */
export function partProgress(i, k, n, p) {
  const [a, b] = stageWindow(i), len = b - a;
  const start = a + (n > 1 ? (SPREAD * len * k) / (n - 1) : 0), dur = len - (n > 1 ? SPREAD * len : 0);
  return easeSoft((p - start) / dur);
}

/** Index of the stage running at p, or STAGES.length once the doors are opening. */
export const stageAt = (p) => (p >= BUILD_END ? STAGES.length : Math.min(STAGES.length - 1, Math.floor(clamp(p) / (BUILD_END / STAGES.length))));

/** Label shown on the stage at p. */
export const labelAt = (p) => (stageAt(p) < STAGES.length ? STAGES[stageAt(p)][1] : FINISH_LABEL);

/** Door opening at the end (0 = closed, 1 = open). */
export const doorsAt = (p) => smooth((p - BUILD_END) / (1 - BUILD_END));

/** Camera: swing around the wardrobe (radians), zero at the start and at the end so the run ends facing front. */
export const orbitAt = (p) => SWEEP * Math.sin(Math.PI * clamp(p));

/** Camera: 0 = framing the wardrobe and the stack, 1 = the usual framing of the wardrobe alone. */
export const zoomAt = (p) => smooth(p / BUILD_END);

/** Reduced motion: parts stay in place and fade in, stage by stage (0 = hidden, 1 = shown). */
export const fadeAt = (i, p) => smooth((p - stageWindow(i)[0]) / (stageWindow(i)[1] - stageWindow(i)[0]));
