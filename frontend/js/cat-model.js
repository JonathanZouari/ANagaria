// The cat's 3D model (task 23): an original low-poly tabby, sculpted in code. Poses are lists of rings along the spine, legs and tail,
// and the cat moves by blending them. Where it lies and when it wakes is decided in cat.js.
import * as THREE from "three";
import { ASLEEP, AWAKE, CAT, poseAt, WAKE_SECONDS } from "./cat.js";

const FUR = "#a3a3a6", LIGHT = "#d9d7d3", DARK = "#3b3a40", MID = "#74747a";

// One control ring is [x, y, z, half width, half height]; the head is towards +x and the viewer towards +z.
const POSES = {
  body: {
    sleep: [[-.178, .058, 0, 0, 0], [-.166, .062, 0, .046, .046], [-.12, .076, 0, .082, .074], [-.05, .081, 0, .086, .08], [.02, .075, 0, .078, .073], [.075, .066, .008, .06, .06], [.115, .062, .024, .042, .044], [.13, .062, .034, 0, 0]],
    alert: [[-.178, .058, 0, 0, 0], [-.166, .062, 0, .046, .046], [-.12, .076, 0, .08, .074], [-.05, .084, 0, .08, .08], [.015, .09, 0, .07, .076], [.062, .115, .004, .056, .06], [.09, .16, .014, .04, .044], [.095, .178, .02, 0, 0]],
    stretch: [[-.156, .17, 0, 0, 0], [-.148, .17, 0, .042, .044], [-.112, .168, 0, .06, .056], [-.055, .145, 0, .06, .054], [.005, .108, 0, .06, .052], [.055, .078, 0, .056, .048], [.095, .085, .01, .04, .038], [.112, .092, .02, 0, 0]],
  },
  foreNear: {
    sleep: [[.05, .055, .05, 0, 0], [.07, .045, .056, .024, .026], [.115, .02, .072, .019, .018], [.16, .016, .08, .019, .016], [.183, .013, .082, .013, .011], [.19, .012, .082, 0, 0]],
    alert: [[.058, .12, .03, 0, 0], [.068, .1, .036, .026, .032], [.08, .055, .044, .019, .022], [.092, .02, .052, .018, .018], [.125, .015, .058, .019, .015], [.142, .012, .06, 0, 0]],
    stretch: [[.03, .085, .034, 0, 0], [.055, .07, .04, .026, .028], [.115, .036, .046, .019, .02], [.18, .019, .05, .018, .017], [.225, .015, .052, .019, .015], [.242, .012, .052, 0, 0]],
  },
  hindNear: {
    sleep: [[-.15, .075, .04, 0, 0], [-.125, .072, .052, .042, .055], [-.09, .052, .066, .036, .048], [-.055, .024, .078, .022, .023], [-.02, .015, .082, .018, .015], [0, .012, .082, 0, 0]],
    alert: [[-.15, .075, .04, 0, 0], [-.125, .072, .052, .042, .055], [-.09, .052, .066, .036, .048], [-.055, .024, .078, .022, .023], [-.02, .015, .082, .018, .015], [0, .012, .082, 0, 0]],
    stretch: [[-.135, .19, .024, 0, 0], [-.122, .158, .034, .034, .046], [-.112, .1, .042, .024, .03], [-.14, .052, .046, .015, .017], [-.128, .016, .048, .017, .015], [-.092, .012, .05, 0, 0]],
  },
  tail: {
    sleep: [[-.15, .05, 0, 0, 0], [-.172, .042, .03, .017, .017], [-.176, .024, .085, .016, .016], [-.12, .017, .122, .016, .016], [-.03, .016, .13, .016, .016], [.045, .016, .122, .015, .015], [.075, .015, .112, 0, 0]],
    alert: [[-.15, .05, 0, 0, 0], [-.172, .042, .03, .017, .017], [-.176, .024, .085, .016, .016], [-.12, .017, .122, .016, .016], [-.03, .016, .13, .016, .016], [.045, .016, .122, .015, .015], [.075, .018, .112, 0, 0]],
    stretch: [[-.135, .185, 0, 0, 0], [-.158, .2, 0, .017, .017], [-.18, .222, .004, .016, .016], [-.186, .248, .01, .015, .015], [-.168, .268, .018, .014, .014], [-.142, .27, .024, .013, .013], [-.126, .258, .028, 0, 0]],
  },
  // The head: [x, y, z, turn right, nod down, tilt]
  head: { sleep: [[.13, .066, .07, .22, .2, -.12]], alert: [[.1, .212, .036, .16, .02, 0]], stretch: [[.132, .128, .05, .42, -.18, .05]] },
};
const mirror = (pose) => Object.fromEntries(Object.entries(pose).map(([k, rings]) => [k, rings.map(([x, y, z, a, b]) => [x + 0.012, y, -z, a, b])]));
POSES.foreFar = mirror(POSES.foreNear);
POSES.hindFar = mirror(POSES.hindNear);
POSES.foreFar.sleep = [[.05, .055, 0, 0, 0], [.075, .045, .006, .024, .026], [.125, .02, .018, .019, .018], [.175, .016, .034, .019, .016], [.2, .013, .04, .013, .011], [.207, .012, .04, 0, 0]];

const blend = (part, w) => POSES[part].sleep.map((ring, i) => ring.map((v, k) => v * w.sleep + POSES[part].alert[i][k] * w.alert + POSES[part].stretch[i][k] * w.stretch));

/** A closed skin over control rings, smoothed to `rows` rings of `cols` points. shape() may be called again with other rings. */
class Skin {
  /** floor: no point of the skin is below the shelf. side: the direction of a ring's width where the skin starts. */
  constructor(rows, cols, material, { floor = 0.001, side = [0, 0, 1] } = {}) {
    Object.assign(this, { rows, cols, floor, side });
    const uv = [], index = [];
    for (let i = 0; i < rows; i++) for (let j = 0; j <= cols; j++) uv.push(i / (rows - 1), j / cols);
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j, b = a + cols + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    this.pos = new THREE.BufferAttribute(new Float32Array(rows * (cols + 1) * 3), 3);
    const geo = new THREE.BufferGeometry().setAttribute("position", this.pos).setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
  }

  shape(rings) {
    const last = rings.length - 1, at = (i) => rings[Math.max(0, Math.min(last, i))], rows = [];
    for (let r = 0; r < this.rows; r++) {
      const f = (r / (this.rows - 1)) * last, i = Math.min(last - 1, Math.floor(f)), t = f - i;
      const [p, a, b, n] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      rows.push(a.map((_, k) => {  // Catmull-Rom
        const v = 0.5 * (2 * a[k] + (b[k] - p[k]) * t + (2 * p[k] - 5 * a[k] + 4 * b[k] - n[k]) * t * t + (3 * a[k] - p[k] - 3 * b[k] + n[k]) * t ** 3);
        return k > 2 ? Math.max(0, v) : v;
      }));
    }
    const c = rows.map((r) => new THREE.Vector3(...r)), dir = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Vector3();
    const side = new THREE.Vector3(...this.side);
    for (let r = 0; r < this.rows; r++) {
      dir.subVectors(c[Math.min(r + 1, this.rows - 1)], c[Math.max(r - 1, 0)]).normalize();
      side.addScaledVector(dir, -side.dot(dir)).normalize();  // carried along the curve, so the skin never twists
      up.crossVectors(side, dir);
      for (let j = 0; j <= this.cols; j++) {
        const a = (j / this.cols) * Math.PI * 2;
        q.copy(c[r]).addScaledVector(side, Math.sin(a) * rows[r][3]).addScaledVector(up, Math.cos(a) * rows[r][4]);
        this.pos.setXYZ(r * (this.cols + 1) + j, q.x, Math.max(this.floor, q.y), q.z);
      }
    }
    this.pos.needsUpdate = true;
    this.mesh.geometry.boundingSphere = this.mesh.geometry.boundingBox = null;  // else a click would test the previous pose
  }
}

function canvas(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Tabby stripes across a skin: u runs along it and v around it, with the back at the top and bottom edges and the belly in the middle. */
const tabby = (stripes, { belly = true, tip = false, toe = false } = {}) => canvas(512, 256, (g) => {
  g.fillStyle = FUR;
  g.fillRect(0, 0, 512, 256);
  if (belly) {
    const soft = g.createLinearGradient(0, 70, 0, 186);
    soft.addColorStop(0, "rgba(217,215,211,0)");
    soft.addColorStop(0.5, LIGHT);
    soft.addColorStop(1, "rgba(217,215,211,0)");
    g.fillStyle = soft;
    g.fillRect(0, 70, 512, 116);
  }
  for (let i = 0; i < stripes; i++) {
    const x = ((i + 0.6) / stripes) * 512, w = (512 / stripes) * 0.36, bend = i % 2 ? 14 : -8;
    for (const [edge, s] of [[0, 1], [256, -1]]) {  // from the back down each side, thinner and thinner
      g.fillStyle = i % 3 === 2 ? MID : DARK;
      g.beginPath();
      g.moveTo(x - w / 2, edge);
      g.quadraticCurveTo(x - w / 3 + bend, edge + s * 55, x + bend, edge + s * (belly ? 96 + (i % 3) * 9 : 128));
      g.quadraticCurveTo(x + w / 2 + bend, edge + s * 50, x + w / 2, edge);
      g.fill();
    }
  }
  if (belly) { g.fillStyle = DARK; g.fillRect(0, 0, 512, 7); g.fillRect(0, 249, 512, 7); }
  if (tip) { g.fillStyle = DARK; g.fillRect(430, 0, 82, 256); }
  if (toe) { g.fillStyle = LIGHT; g.fillRect(400, 0, 112, 256); }
});

const FACE = 0.07;  // the face picture covers this much to each side of the middle of the head
const EYE = { x: 0.0245, y: 0.009 };
/** The face, seen from the front: tabby marks on the forehead and cheeks, and dark square marks around the eyes. */
const face = () => canvas(512, 512, (g) => {
  const X = (x) => 256 + (x / FACE) * 256, Y = (y) => 256 - (y / FACE) * 256, L = (l) => (l / FACE) * 256;
  g.fillStyle = FUR;
  g.fillRect(0, 0, 512, 512);
  const muzzle = g.createRadialGradient(256, Y(-0.02), 0, 256, Y(-0.02), L(0.036));
  muzzle.addColorStop(0, "#f3f1ed");
  muzzle.addColorStop(0.6, LIGHT);
  muzzle.addColorStop(1, "rgba(217,215,211,0)");
  g.fillStyle = muzzle;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = DARK;
  g.lineCap = g.lineJoin = "round";
  const line = (width, ...p) => { g.lineWidth = L(width); g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); };
  for (const s of [-1, 1]) {
    line(0.0045, [s * 0.006, 0.03], [s * 0.009, 0.066]);            // forehead
    line(0.0045, [s * 0.018, 0.033], [s * 0.021, 0.066]);
    line(0.004, [s * 0.04, -0.01], [s * 0.066, -0.004]);             // cheeks
    line(0.004, [s * 0.036, -0.022], [s * 0.066, -0.024]);
    line(0.003, [s * 0.041, 0.011], [s * 0.068, 0.017]);
    g.fillStyle = "rgba(232,230,226,.85)";
    const w = 0.0335, h = 0.026;                                     // the square marks, a little lighter inside
    g.beginPath();
    g.roundRect(X(s * EYE.x - w / 2), Y(EYE.y + h / 2), L(w), L(h), L(0.0055));
    g.fill();
    g.lineWidth = L(0.0036);
    g.stroke();
    line(0.0018, [0, -0.0235], [s * 0.005, -0.028], [s * 0.012, -0.0265]);  // mouth
  }
  line(0.0036, [-0.0078, 0.012], [0, 0.0145], [0.0078, 0.012]);
});

const HEAD = [[0, 0, -.056, 0, 0], [0, .001, -.05, .03, .028], [0, .003, -.03, .05, .045], [0, .003, -.004, .058, .05], [0, 0, .018, .055, .046], [0, -.006, .036, .041, .036], [0, -.014, .049, .024, .022], [0, -.016, .057, .013, .013], [0, -.016, .06, 0, 0]];
/** How far forward the face is at a point, so that eyes and nose sit on it. */
function surface(skin, x, y) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1)), side = skin.mesh.material.side;
  skin.mesh.material.side = THREE.DoubleSide;
  const hit = ray.intersectObject(skin.mesh, false)[0];
  skin.mesh.material.side = side;
  return hit ? hit.point.z : 0;
}

function starTexture() {
  return canvas(64, 64, (g) => {
    g.fillStyle = "#ffe9a8";
    g.strokeStyle = "#b8791a";  // an outline, so it also shows on light wood
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? 7 : 28, a = (i * Math.PI) / 4; g.lineTo(32 + r * Math.sin(a), 32 - r * Math.cos(a)); }
    g.closePath();
    g.fill();
    g.stroke();
  });
}

export class Cat {
  constructor() {
    this.group = new THREE.Group();
    this.group.userData.clothes = true;  // hidden with the sample clothes, in the line drawing and while assembling
    this.time = 0;
    this.sparkle = false;
    this.wake = null;  // seconds since it was touched, or null while it sleeps
    const fur = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.95, flatShading: true });
    this.rig = new THREE.Group();
    this.rig.position.x = -0.028;  // the stretched cat is centred on the model's origin
    this.group.add(this.rig);

    const legs = fur(tabby(6, { belly: false, toe: true }));
    this.skins = { body: new Skin(24, 16, fur(tabby(9))), tail: new Skin(22, 8, fur(tabby(8, { belly: false, tip: true }))),
                   foreNear: new Skin(14, 9, legs), foreFar: new Skin(14, 9, legs), hindNear: new Skin(14, 10, legs), hindFar: new Skin(14, 10, legs) };
    Object.values(this.skins).forEach((s) => this.rig.add(s.mesh));
    this._head(fur);

    this.sparks = new THREE.Group();
    const star = new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false });
    for (let i = 0; i < 9; i++) this.sparks.add(new THREE.Sprite(star));
    this.sparks.visible = false;
    this.group.add(this.sparks);
    // Drawn after the green mark of the selected cell, which would otherwise tint the cat just when it performs.
    this.group.traverse((o) => { if (o.material) { o.material.transparent = true; o.renderOrder = 1; } });
    this.sparks.children.forEach((s) => { s.renderOrder = 2; });
    this.pose(ASLEEP);
  }

  _head(fur) {
    const head = this.head = new THREE.Group(), skull = new Skin(18, 16, fur(face()), { floor: -1, side: [-1, 0, 0] });
    skull.shape(HEAD);
    const uv = skull.mesh.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + skull.pos.getX(i) / FACE / 2, 0.5 + skull.pos.getY(i) / FACE / 2);
    skull.mesh.geometry.computeBoundingSphere();
    head.add(skull.mesh);
    const plain = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });
    const outer = plain(MID), inner = plain(0xc99a94), nose = plain(0xb0736c);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.0235, 0.046, 5, 2).scale(1, 1, 0.5), outer);
      ear.position.set(s * 0.034, 0.058, -0.012);
      ear.rotation.set(-0.1, s * 0.25, -s * 0.28);
      const pink = new THREE.Mesh(new THREE.ConeGeometry(0.0145, 0.032, 4).scale(1, 1, 0.4), inner);
      pink.position.set(0, -0.004, 0.0075);
      ear.add(pink);
      head.add(ear);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0062, 0.008, 3).rotateX(Math.PI).scale(1, 1, 0.7), nose);
    tip.position.set(0, -0.0125, 0.0595);
    head.add(tip);

    // Eyes are unlit, so in the dark they are the first thing one sees.
    const iris = new THREE.MeshBasicMaterial({ color: 0x9fc24a }), slit = new THREE.MeshBasicMaterial({ color: 0x14130f }), lid = new THREE.MeshBasicMaterial({ color: 0x2b2a2f });
    this.eyes = [1, -1].map((s) => {
      const eye = new THREE.Group(), open = new THREE.Group(), z = surface(skull, s * EYE.x, EYE.y);
      const nx = (z - surface(skull, s * (EYE.x + 0.006), EYE.y)) / 0.006;
      const ball = new THREE.Mesh(new THREE.CircleGeometry(0.0096, 14).scale(1, 0.84, 1), iris), rim = new THREE.Mesh(new THREE.CircleGeometry(0.0112, 14).scale(1, 0.86, 1), lid);
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0072, 10).scale(0.34, 1, 1), slit), shine = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      ball.position.z = 0.0006;
      pupil.position.z = 0.0012;
      shine.position.set(0.003, 0.0035, 0.0018);
      open.add(rim, ball, pupil, shine);
      const shut = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.0011, 4, 10, Math.PI * 0.8).rotateZ(Math.PI * 1.1), lid);
      shut.position.y = 0.006;
      eye.add(open, shut);
      eye.position.set(s * EYE.x, EYE.y, z + 0.0032);
      eye.rotation.y = s * Math.atan(nx);
      eye.rotation.x = -0.12;
      head.add(eye);
      return { open, shut };
    });

    const hairs = [];
    for (const s of [-1, 1]) for (const [y, dy] of [[-0.013, 0.006], [-0.017, -0.001], [-0.021, -0.008]]) hairs.push(new THREE.Vector3(s * 0.016, y, 0.05), new THREE.Vector3(s * 0.066, y + dy, 0.045));
    head.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(hairs), new THREE.LineBasicMaterial({ color: 0xf6f4ef })));
    this.rig.add(head);
  }

  pose(w, breath = 0) {
    for (const [part, skin] of Object.entries(this.skins)) {
      const rings = blend(part, w);
      if (part === "body") rings.forEach((r) => { r[4] *= 1 + breath * 0.035; r[1] += r[4] * breath * 0.034; });
      skin.shape(rings);
    }
    const [x, y, z, yaw, nod, tilt] = blend("head", w)[0];
    this.head.position.set(x, y + breath * 0.0015, z);
    this.head.rotation.set(nod, yaw, tilt);
    this.look(w.eyes);
    this.now = w;
  }

  look(eyes) {
    this.eyes.forEach(({ open, shut }, i) => {
      open.scale.y = Math.max(0.01, eyes[i]);
      open.visible = eyes[i] > 0.08;
      shut.visible = !open.visible;
    });
  }

  /** Found! `delay` in seconds, for doors that are still opening. */
  touch({ sparks = true, delay = 0 } = {}) {
    if (this.wake === null) this.wake = -delay;
    this.sparkle = sparks;
  }

  sleep() { this.wake = null; this.sparks.visible = false; this.pose(ASLEEP); }

  /** Returns true when it has just gone back to sleep. */
  step(dt, { still = false, peek = false } = {}) {
    this.time += dt;
    if (this.wake !== null) {
      this.wake += dt;
      if (this.wake >= WAKE_SECONDS) { this.sleep(); return true; }
    }
    if (still) {  // one change of picture and no movement
      const w = this.wake === null ? ASLEEP : AWAKE;
      if (this.now !== w) this.pose(w);
      this.sparks.visible = false;
      return false;
    }
    const breath = Math.sin(this.time * 1.7);
    if (this.wake !== null) this.pose(poseAt(this.wake), breath * 0.5);
    else {
      this.pose(ASLEEP, breath);
      const t = this.time % 7;  // in the dark, one eye opens a crack now and then
      if (peek && t < 1.6) this.look([Math.sin((t / 1.6) * Math.PI) * 0.55, 0]);
    }
    const age = this.wake ?? 9;
    this.sparks.visible = this.sparkle && age >= 0 && age < 1.4;
    if (this.sparks.visible) this.sparks.children.forEach((s, i) => {
      const a = i * 2.4, r = 0.05 + age * 0.1;
      s.position.set(0.09 + Math.cos(a) * r, Math.min(CAT.h - 0.03, 0.12 + Math.sin(a) * r * 0.6 + age * 0.05), 0.12 + (i % 3) * 0.015);
      s.scale.setScalar(Math.max(0.001, 0.04 * Math.sin(Math.min(1, age / 1.4) * Math.PI) * (0.6 + (i % 3) * 0.25)));
    });
    return false;
  }
}
