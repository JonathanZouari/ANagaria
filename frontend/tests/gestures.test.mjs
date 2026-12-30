import assert from "node:assert/strict";
import test from "node:test";
import { createGestures, readHand } from "../js/gestures.js";

const FRAME = 50;  // ms, as measured with the real detector
/** A right hand with its wrist at (x, 0.8). Palm length 0.2 of the frame height. thumb: distance of its tip from the index base, in palms. */
function hand(pose, x = 0.5, thumb = pose === "zoom" ? 1 : 0.35) {
  const at = (dx, dy) => ({ x: x + dx * 0.75, y: 0.8 + dy });  // 0.75: frame height / width
  const p = Array.from({ length: 21 }, () => at(0, 0));
  p[9] = at(0, -0.2);
  p[5] = at(-0.05, -0.19);
  p[4] = at(-0.05 - 0.2 * thumb, -0.19);
  const up = { point: [1, 0, 0, 0], zoom: [1, 0, 0, 0], open: [1, 1, 1, 1], fist: [0, 0, 0, 0], two: [1, 1, 0, 0] }[pose];
  [[8, 6, -0.05], [12, 10, 0], [16, 14, 0.04], [20, 18, 0.08]].forEach(([tip, joint, dx], i) => {
    p[joint] = at(dx, -0.28);
    p[tip] = at(dx, up[i] ? -0.38 : -0.2);
  });
  return p;
}
/** Plays [pose or null, ms, x?] steps and returns the actions, in order. */
function actions(steps, options) {
  const g = createGestures(), out = [];
  let now = 1000;
  for (const [pose, ms, x] of steps) {
    for (let t = 0; t < ms; t += FRAME, now += FRAME) {
      const { action } = g.update(pose && hand(pose, x), now, options);
      if (action) out.push(action);
    }
  }
  return out;
}
const glide = (make, n = 30) => {
  const g = createGestures(), sum = { yaw: 0, zoom: 1 };
  for (let i = 0; i < 6; i++) g.update(make(0), 1000 + i * FRAME);
  for (let i = 1; i <= n + 10; i++) {
    const m = g.update(make(Math.min(1, i / n)), 1250 + i * FRAME);
    sum.yaw += m.yaw;
    sum.zoom *= m.zoom;
  }
  return sum;
};

test("each pose is recognised", () => {
  for (const pose of ["point", "zoom", "open", "fist"]) assert.equal(readHand(hand(pose)).pose, pose);
  assert.equal(readHand(hand("two")).pose, "none");
});

test("the wardrobe follows the pointing finger, mirrored like the preview", () => {
  // The camera is not mirrored: the customer's right is a smaller x. Dragging right is a negative yaw.
  const right = glide((t) => hand("point", 0.7 - 0.4 * t)), left = glide((t) => hand("point", 0.3 + 0.4 * t));
  assert.ok(right.yaw < -1.4 && right.yaw > -1.9, `yaw ${right.yaw}`);
  assert.ok(Math.abs(right.yaw + left.yaw) < 1e-9);
  assert.equal(right.zoom, 1);
});

test("other poses do not turn it", () => {
  for (const pose of ["open", "fist", "two", "zoom"]) assert.equal(glide((t) => hand(pose, 0.7 - 0.4 * t)).yaw, 0, pose);
});

test("thumb and index: apart is closer, together is farther, without turning", () => {
  const apart = glide((t) => hand("zoom", 0.5, 0.75 + 0.8 * t)), together = glide((t) => hand("zoom", 0.5, 1.55 - 0.8 * t));
  assert.ok(apart.zoom < 0.75, `zoom ${apart.zoom}`);
  assert.ok(together.zoom > 1.3, `zoom ${together.zoom}`);
  assert.equal(apart.yaw, 0);
});

test("a hand that appears, or jumps to another place, does not move the wardrobe", () => {
  const g = createGestures();
  let yaw = 0;
  for (let i = 0; i < 20; i++) yaw += g.update(hand("point", i < 10 ? 0.2 : 0.8), 1000 + i * FRAME).yaw;
  assert.equal(yaw, 0);
});

test("camera noise on a still finger does not move the wardrobe", () => {
  const g = createGestures();
  let yaw = 0;
  for (let i = 0; i < 60; i++) yaw += g.update(hand("point", 0.5 + (i % 2 ? 0.001 : -0.001)), 1000 + i * FRAME).yaw;
  assert.equal(yaw, 0);
});

test("a fist and then an open hand opens, once", () => {
  assert.deepEqual(actions([["fist", 400], ["open", 2000]]), ["open"]);
  assert.deepEqual(actions([["fist", 3000], ["open", 400]]), ["open"]);
  assert.deepEqual(actions([["open", 2000]]), []);
});

test("a second short fist opens again and does not close in between", () => {
  assert.deepEqual(actions([["fist", 400], ["open", 500], ["fist", 400], ["open", 500]]), ["open", "open"]);
});

test("an open hand and then a held fist closes, and letting go does not open again", () => {
  assert.deepEqual(actions([["open", 500], ["fist", 1200], ["open", 1000]]), ["close"]);
  assert.deepEqual(actions([["open", 500], ["fist", 1000], ["open", 500], ["fist", 1000]]), ["close", "close"]);
});

test("with everything closed, a held fist still opens", () => {
  assert.deepEqual(actions([["open", 500], ["fist", 1200], ["open", 500]], { canClose: false }), ["open"]);
});

test("a fist that arrives without an open hand never closes", () => {
  assert.deepEqual(actions([["fist", 3000]]), []);
  assert.deepEqual(actions([["point", 500], ["fist", 3000]]), []);
});

test("passing shapes and short losses of the hand are tolerated, long ones start over", () => {
  assert.deepEqual(actions([["fist", 400], ["two", 100], ["open", 400]]), ["open"]);
  assert.deepEqual(actions([["fist", 400], [null, 150], ["open", 400]]), ["open"]);
  assert.deepEqual(actions([["fist", 400], [null, 800], ["open", 400]]), []);
  assert.deepEqual(actions([["fist", 400], ["point", 400], ["open", 400]]), []);
});

test("unusable input is ignored", () => {
  assert.equal(readHand(null), null);
  assert.equal(readHand([]), null);
  assert.equal(readHand(Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }))), null);
});
