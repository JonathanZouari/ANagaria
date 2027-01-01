import test from "node:test";
import assert from "node:assert/strict";
import { classify, createTracker } from "../js/gestures.js";

/** A made-up hand around (x, y). `tips` says which of the four fingers are stretched. */
function hand(pose, x = 0.5, y = 0.5) {
  const points = Array.from({ length: 21 }, () => ({ x, y }));
  const put = (i, dx, dy) => { points[i] = { x: x + dx, y: y + dy }; };
  put(0, 0, 0.1);   // wrist
  put(9, 0, 0);     // palm centre: hand size 0.1
  const stretched = { open: [8, 12, 16, 20], fist: [], pinch: [12, 16, 20], point: [8], other: [8, 12] }[pose];
  [[8, 6, -0.03], [12, 10, -0.01], [16, 14, 0.01], [20, 18, 0.03]].forEach(([tip, joint, dx]) => {
    put(joint, dx, -0.04);
    put(tip, dx, stretched.includes(tip) ? -0.1 : 0.04);
  });
  put(4, -0.12, 0);  // thumb
  if (pose === "pinch") { put(8, -0.05, -0.05); put(4, -0.05, -0.04); }
  return points;
}

const actionsOf = (tracker, frames) => frames.flatMap(([h, t]) => tracker.update(h, t).actions);
const repeat = (pose, times, step = 100) => Array.from({ length: times }, (_, i) => [hand(pose), i * step]);

test("the four poses", () => {
  for (const pose of ["open", "fist", "pinch", "point", "other"]) assert.equal(classify(hand(pose)), pose);
});

test("an open hand held still opens the doors, once", () => {
  assert.deepEqual(actionsOf(createTracker(), repeat("open", 30)), [{ type: "open" }]);
});

test("a fist held still closes the doors, once", () => {
  assert.deepEqual(actionsOf(createTracker(), repeat("fist", 30)), [{ type: "close" }]);
});

test("a short hold does nothing", () => {
  assert.deepEqual(actionsOf(createTracker(), repeat("open", 8)), []);
});

test("a moving hand turns the wardrobe the way it moves in the mirror, without opening", () => {
  const frames = Array.from({ length: 20 }, (_, i) => [hand("open", 0.8 - i * 0.03), i * 100]);  // right in the mirror
  const actions = actionsOf(createTracker(), frames);
  assert.ok(actions.length && actions.every((a) => a.type === "rotate" && a.yaw < 0));
});

test("pinch up comes closer, pinch down moves away", () => {
  const move = (from, step) => actionsOf(createTracker(), Array.from({ length: 6 }, (_, i) => [hand("pinch", 0.5, from + i * step), i * 100]));
  const up = move(0.7, -0.05), down = move(0.3, 0.05);
  assert.ok(up.length && up.every((a) => a.type === "zoom" && a.factor < 1));
  assert.ok(down.length && down.every((a) => a.type === "zoom" && a.factor > 1));
});

test("noise and a lost hand do nothing", () => {
  const noisy = Array.from({ length: 8 }, (_, i) => [hand("other", 0.5 + (i % 2) * 0.004), i * 100]);
  assert.deepEqual(actionsOf(createTracker(), noisy), []);
  assert.deepEqual(actionsOf(createTracker(), [[hand("open", 0.2), 0], [null, 100], [hand("open", 0.8), 200]]), []);
});

test("a slow movement adds up instead of being ignored", () => {
  const frames = Array.from({ length: 60 }, (_, i) => [hand("other", 0.7 - i * 0.004), i * 33]);
  assert.ok(actionsOf(createTracker(), frames).some((a) => a.type === "rotate"));
});

test("a dropped or misread frame does not cancel a hold", () => {
  const frames = repeat("open", 60, 33).map(([h, t], i) => [i % 12 === 5 ? null : i % 12 === 9 ? hand("other") : h, t]);
  assert.deepEqual(actionsOf(createTracker(), frames), [{ type: "open" }]);
});

test("a pinch held while the index bends a little stays a pinch", () => {
  const bent = hand("pinch");
  bent[8] = { x: 0.44, y: 0.47 };
  bent[4] = { x: 0.44, y: 0.5 };
  assert.equal(classify(bent, 1, "pinch"), "pinch");
});

test("a finger held still selects where it points, once, without turning the wardrobe", () => {
  const actions = actionsOf(createTracker(), repeat("point", 30));
  assert.deepEqual(actions.map((a) => a.type), ["select"]);
  assert.ok(actions[0].x >= 0 && actions[0].x <= 1 && actions[0].y >= 0 && actions[0].y <= 1);
});

test("the wand follows the mirror and reaches the edges", () => {
  const aim = (x) => createTracker().update(hand("point", x), 0).aim.x;
  assert.equal(aim(0.95), 0);
  assert.equal(aim(0.1), 1);
});

test("a finger aimed at the camera is still pointing, not a fist", () => {
  const h = hand("point");
  h[8] = { x: h[5].x, y: h[5].y, z: -0.16 };  // almost no length in the picture, all of it in depth
  h[6] = { x: h[5].x, y: h[5].y, z: -0.08 };
  assert.equal(classify(h), "point");
});

test("a small tremor after choosing does not choose again", () => {
  const frames = Array.from({ length: 60 }, (_, i) => [hand("point", 0.5 + (i > 20 ? 0.04 : 0), 0.5), i * 100]);
  assert.equal(actionsOf(createTracker(), frames).filter((a) => a.type === "select").length, 1);
});
