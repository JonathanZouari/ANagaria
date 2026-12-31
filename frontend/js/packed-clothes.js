// Task 24: the customer's own clothes in the 3D wardrobe, and the way they fly in from the suitcase. Display only.
import * as THREE from "three";

const M = (mm) => mm / 1000;
const AIR = 0.03;            // as in backend/app/packing.py
const COLORS = [0x7b2d3b, 0x2f5d50, 0x3a5378, 0xc79a4b, 0xe9e0d0, 0x6d5a86];
const FLY = 0.85, SPREAD = 1.6, CASE_OUT = 0.35;  // seconds: one flight, all departures, and the case closing
const TRAIL = 600, TRAIL_LIFE = 0.8, SPARKS = 700;  // stars at once, seconds each, and new ones per second
const ease = (t) => 1 - (1 - t) ** 3;
const clamp01 = (t) => Math.max(0, Math.min(1, t));

let mats;
const materials = () => (mats ||= { cloth: COLORS.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.95 })),
  hanger: new THREE.MeshStandardMaterial({ color: 0x6b6f75, roughness: 0.6 }), sole: new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.8 }),
  leather: new THREE.MeshStandardMaterial({ color: 0x5a3420, roughness: 0.7 }), lining: new THREE.MeshStandardMaterial({ color: 0x2c2350, roughness: 0.9 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xd2a548, metalness: 0.6, roughness: 0.35 }) });

const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
/** Four-sided frustum: a flat garment seen from the front of the wardrobe. */
const garment = (len, depth, hem, thick) => new THREE.CylinderGeometry(1, hem, len, 4, 1).rotateY(Math.PI / 4).scale(thick / 1.414, 1, depth / 1.414);

function hung(kind, size, D, color) {
  const g = new THREE.Group(), w = Math.min(0.42, D - 0.08), len = M(size.length) - 0.06, { cloth, hanger } = materials();
  g.add(mesh(new THREE.BoxGeometry(0.004, 0.035, 0.004), hanger, 0, 0.005), mesh(new THREE.BoxGeometry(0.008, 0.012, w * 0.92), hanger, 0, -0.03));
  if (kind === "dress") {  // a bodice and a wide skirt
    const top = len * 0.34;
    g.add(mesh(garment(top, w * 0.72, 0.72, 0.028), cloth[color], 0, -0.036 - top / 2),
      mesh(garment(len - top, w * 0.55, 1.75, 0.022), cloth[color], 0, -0.036 - top - (len - top) / 2));
  } else if (kind === "trousers") {
    g.add(mesh(garment(len, w * 0.5, 0.9, 0.022), cloth[color], 0, -0.036 - len / 2));
  } else g.add(mesh(garment(len, w, 0.85, 0.026), cloth[color], 0, -0.036 - len / 2));
  return g;
}

function folded(size, color) {
  const w = M(size.width) - 0.03, h = M(size.height) - 0.008, d = M(size.depth) - 0.03, g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(w, h, d), materials().cloth[color], 0, h / 2));
  return g;
}

function shoes(size, color) {
  const g = new THREE.Group(), w = 0.08, d = M(size.depth) - 0.03, { cloth, sole } = materials();
  for (const x of [-0.05, 0.05]) {
    g.add(mesh(new THREE.BoxGeometry(w, 0.018, d), sole, x, 0.009), mesh(new THREE.BoxGeometry(w * 0.92, 0.04, d * 0.96), cloth[color], x, 0.038),
      mesh(new THREE.BoxGeometry(w * 0.86, 0.045, d * 0.42), cloth[color], x, 0.08, -d * 0.26));
  }
  return g;
}

/** One cell's contents. got = { rail, floors } from the server; floors are the heights things stand on, from the bottom up. */
export function buildContents(got, sizes, { iw, cx, D, floors, railY }) {
  const grp = new THREE.Group();
  grp.userData.clothes = true;
  let color = 0;
  const next = () => color++ % COLORS.length;
  const put = (item, x, y, z = D / 2) => { item.position.set(x, y, z); grp.add(item); };

  const onRail = got.rail.flatMap(([kind, n]) => Array.from({ length: n }, () => kind));
  const total = onRail.reduce((sum, k) => sum + M(sizes.rail[k].width), 0);
  const air = Math.min(1.8, (iw - AIR) / total);  // spread out a little when there is room
  let x = cx - (total * air) / 2;
  onRail.forEach((kind) => {
    const w = M(sizes.rail[kind].width) * air;
    put(hung(kind, sizes.rail[kind], D, next()), x + w / 2, railY);
    x += w;
  });

  got.floors.forEach((floor, k) => {
    const piles = floor.flatMap(([kind, n, layers]) => {
      const size = sizes.shelf[kind];
      return Array.from({ length: Math.ceil(n / layers) }, (_, i) => ({ kind, size, n: Math.min(layers, n - i * layers) }));
    });
    const slack = (iw - piles.reduce((sum, p) => sum + M(p.size.width), 0)) / (piles.length + 1);
    let at = cx - iw / 2 + slack;
    piles.forEach(({ kind, size, n }) => {
      for (let l = 0; l < n; l++) put(kind === "shoes" ? shoes(size, next()) : folded(size, next()), at + M(size.width) / 2, floors[k] + l * M(size.height));
      at += M(size.width) + slack;
    });
  });
  return grp;
}

function starTexture() {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = c.height = 32;
  g.fillStyle = "#fff";
  g.beginPath();
  for (let i = 0; i < 8; i++) { const r = i % 2 ? 5.5 : 15, a = (i * Math.PI) / 4; g.lineTo(16 + r * Math.sin(a), 16 - r * Math.cos(a)); }
  g.fill();
  return new THREE.CanvasTexture(c);
}

function suitcase() {
  const { leather, lining, brass } = materials(), g = new THREE.Group(), lid = new THREE.Group();
  const half = (parent, dir) => {  // a tray, open towards the clothes
    parent.add(mesh(new THREE.BoxGeometry(0.7, 0.02, 0.44), leather, 0, dir * -0.13, 0.22), mesh(new THREE.BoxGeometry(0.66, 0.006, 0.4), lining, 0, dir * -0.115, 0.22));
    for (const [w, d, x, z] of [[0.7, 0.02, 0, 0.01], [0.7, 0.02, 0, 0.43], [0.02, 0.44, -0.34, 0.22], [0.02, 0.44, 0.34, 0.22]])
      parent.add(mesh(new THREE.BoxGeometry(w, 0.14, d), leather, x, dir * -0.07, z));
  };
  half(g, 1);
  half(lid, -1);
  g.add(lid, mesh(new THREE.BoxGeometry(0.2, 0.03, 0.03), brass, 0, -0.05, 0.455));
  for (const x of [-0.24, 0.24]) g.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.012), brass, x, -0.03, 0.446));
  g.userData.lid = lid;
  return g;
}

/** The clothes leave the suitcase one after the other and land where the server put them. */
export class Flight {
  constructor(root, groups, from) {
    this.root = root;
    this.t = 0;
    this.case = suitcase();
    this.case.position.copy(from);
    root.add(this.case);
    root.updateMatrixWorld(true);
    const start = from.clone().add(new THREE.Vector3(0, 0, 0.22));
    this.items = groups.flatMap((g) => g.children.map((obj) => ({ obj, to: obj.position.clone(), from: g.worldToLocal(start.clone()) })));
    this.items.forEach((it, i) => { it.delay = 0.3 + (i / Math.max(1, this.items.length - 1)) * SPREAD; });
    this.length = 0.3 + SPREAD + FLY + CASE_OUT;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TRAIL * 4), 4));
    this.trail = new THREE.Points(geo, new THREE.PointsMaterial({ map: starTexture(), size: 0.17, color: 0xf7ae10, toneMapped: false, vertexColors: true, transparent: true, depthWrite: false }));
    this.trail.frustumCulled = false;
    root.add(this.trail);
    this.age = new Float32Array(TRAIL).fill(TRAIL_LIFE);
    this.head = 0;
    this.step(0);
  }

  /** False when everything has landed. */
  step(dt) {
    this.t += dt;
    const { position, color } = this.trail.geometry.attributes, p = new THREE.Vector3();
    const flying = this.items.filter(({ delay }) => this.t > delay && this.t < delay + FLY).length;
    const chance = (SPARKS * dt) / Math.max(1, flying);
    this.items.forEach(({ obj, to, from, delay }, i) => {
      const k = clamp01((this.t - delay) / FLY), e = ease(k);
      obj.visible = k > 0;
      obj.position.lerpVectors(from, to, e);
      obj.position.z += Math.sin(Math.PI * k) * 0.35;  // round the front, not through the top
      obj.rotation.set(0, (1 - e) * 2.4, (1 - e) * (i % 2 ? 0.5 : -0.5));
      obj.scale.setScalar(0.25 + 0.75 * e);
      if (k > 0 && k < 1 && Math.random() < chance) {
        this.root.worldToLocal(obj.getWorldPosition(p));
        position.setXYZ(this.head, p.x + (Math.random() - 0.5) * 0.16, p.y - Math.random() * 0.25, p.z + 0.06);
        this.age[this.head] = 0;
        this.head = (this.head + 1) % TRAIL;
      }
    });
    this.age.forEach((age, i) => { this.age[i] = Math.min(TRAIL_LIFE, age + dt); color.setXYZW(i, 1, 1, 1, Math.sqrt(clamp01(1 - this.age[i] / TRAIL_LIFE))); });
    position.needsUpdate = color.needsUpdate = true;
    const closing = clamp01((this.length - this.t) / CASE_OUT);
    this.case.userData.lid.rotation.x = -1.9 * ease(clamp01(this.t / 0.3)) * closing;
    this.case.scale.setScalar(Math.max(0.001, closing));
    if (this.t < this.length) return true;
    this.end();
    return false;
  }

  end() {
    this.items.forEach(({ obj, to }) => { obj.visible = true; obj.position.copy(to); obj.rotation.set(0, 0, 0); obj.scale.setScalar(1); });
    for (const o of [this.case, this.trail]) {
      o.removeFromParent();
      o.traverse((m) => m.geometry?.dispose());
    }
    this.trail.material.map.dispose();
    this.trail.material.dispose();
  }
}
