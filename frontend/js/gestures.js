// Hand poses to actions. Pure (no DOM, no camera), so it can be unit-tested with node --test.
// A hand is 21 landmarks { x, y } in 0..1 of the camera frame, as MediaPipe returns them (not mirrored).
//
//   index finger alone            turn: the wardrobe follows the fingertip
//   index finger and thumb        zoom: fingers apart is closer, together is farther
//   fist, then an open hand       "open": one step (the page decides: doors first, then drawers)
//   open hand, then a held fist   "close": one step back
//
// Opening twice needs a fist in between, so only a fist that is HELD closes. That fist then does not open on release.

export const GESTURE = {
  settle: 120,       // ms a pose must last before it counts, so passing shapes do nothing
  hold: 700,         // ms an open hand must stay a fist to close
  link: 1000,        // longest pause (ms) between the two halves of fist → open and open → fist
  lost: 400,         // ms without a hand before the sequence is forgotten
  yaw: 4.5,          // radians for moving the finger across the whole frame
  zoom: 0.8,         // strength of the thumb-index gap, measured in palm lengths
  still: 0.002,      // smaller steps of the fingertip are camera noise
  stillGap: 0.02,    // the same for the thumb-index gap
  smooth: 50,        // ms: time constant of the smoothing
  jump: 0.25,        // the finger cannot move further than this in one frame: it is another hand
};

const FINGERS = [[8, 6], [12, 10], [16, 14], [20, 18]];  // [tip, middle joint] of index, middle, ring, pinky

/** Pose of one hand: { pose: "point" | "zoom" | "open" | "fist" | "none", x (mirrored fingertip), gap }, or null when unusable. */
export function readHand(hand, aspect = 4 / 3, previous = "none") {
  if (!hand || hand.length < 21) return null;
  const dist = (a, b) => Math.hypot((hand[a].x - hand[b].x) * aspect, hand[a].y - hand[b].y);
  const palm = dist(0, 9);
  if (!(palm > 0.03)) return null;  // too small or too far to trust
  const stretch = FINGERS.map(([tip, joint]) => dist(tip, 0) / Math.max(1e-6, dist(joint, 0)));
  const [index, ...rest] = stretch.map((s) => s > 1.12);
  const curled = rest.every((up) => !up);
  const thumb = dist(4, 5) / palm;  // from the thumb tip to the base of the index finger
  let pose = "none";
  // While zooming the index finger bends towards the thumb, so an ongoing zoom accepts a bent finger and a nearer thumb.
  if (curled && (previous === "zoom" ? stretch[0] > 0.98 && thumb > 0.5 : index && thumb > 0.68)) pose = "zoom";
  else if (curled) pose = index ? "point" : "fist";
  else if (index && rest.every(Boolean)) pose = "open";
  return { pose, x: 1 - hand[8].x, gap: dist(4, 8) / palm };
}

/** update(hand | null, now, { aspect, canClose }) for every camera frame → { pose, yaw, zoom, action: null | "open" | "close" }. */
export function createGestures(options = {}) {
  const o = { ...GESTURE, ...options };
  let raw, since, pose, anchor, fist, openAt, seenAt, last;
  function reset() {
    raw = pose = "none";
    since = 0;
    anchor = fist = null;             // fist: { at, until, closes, used }
    openAt = seenAt = last = -Infinity;
  }
  reset();

  function update(hand, now, { aspect = 4 / 3, canClose = true } = {}) {
    const out = { pose, yaw: 0, zoom: 1, action: null };
    const dt = Math.min(200, now - last);
    last = now;
    const h = readHand(hand, aspect, pose);
    if (!h) {
      anchor = null;
      if (now - seenAt > o.lost) reset();
      last = now;
      return { ...out, pose: "none" };
    }
    seenAt = now;
    if (h.pose !== raw) { raw = h.pose; since = now; }
    const settled = now - since >= o.settle;
    if (raw !== pose) anchor = null;  // stop at once when the pose changes, start only when the new one has settled
    if (settled && raw !== pose) {
      if (raw === "fist") fist = { at: since, closes: since - openAt < o.link, used: false };
      if (raw === "open" && fist && !fist.used && since - fist.until < o.link) out.action = "open";
      if (raw !== "fist" && raw !== "none") fist = null;
      pose = raw;
    }
    out.pose = pose;
    if (raw !== pose) return out;

    if (pose === "open") openAt = now;
    if (pose === "fist" && fist) {
      fist.until = now;
      if (fist.closes && !fist.used && canClose && now - fist.at >= o.hold) { fist.used = true; out.action = "close"; }
    }
    if (pose !== "point" && pose !== "zoom") return out;
    if (!anchor || Math.abs(h.x - anchor.rawX) > o.jump) { anchor = { x: h.x, gap: h.gap, rawX: h.x }; return out; }
    anchor.rawX = h.x;
    const k = 1 - Math.exp(-dt / o.smooth);
    if (pose === "point") {
      const step = (h.x - anchor.x) * k;
      if (Math.abs(step) < o.still) return out;
      out.yaw = -step * o.yaw;  // same direction as dragging with the mouse: the front follows the hand
      anchor.x += step;
    } else {
      const step = (h.gap - anchor.gap) * k;
      if (Math.abs(step) < o.stillGap) return out;
      out.zoom = Math.exp(-step * o.zoom);  // a distance factor, below 1 is closer
      anchor.gap += step;
    }
    return out;
  }
  return { update, reset };
}
