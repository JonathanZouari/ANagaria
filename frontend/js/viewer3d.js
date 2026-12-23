// Interactive 3D wardrobe (D06/FR-06). Geometry is rebuilt from the configuration state only.
// Visualization, not a manufacturing drawing.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { cellWidth, doorCount, hasRail } from "./geometry.js";

const M = (mm) => mm / 1000;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
// The device setting or the site's "stop animations" preference (js/prefs.js) turns motion off.
const REDUCED = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-calm");
const ease = (t) => 1 - Math.pow(1 - t, 3); // close to cubic-bezier(.2,.7,.2,1)
const STAGES = ["body", "partitions", "shelves", "drawers", "rails", "doors"];
const STAGE_S = 0.5, PIECE_S = 1, BUILD_S = 3.5, TOTAL_S = 4, ENTER_S = 0.3, CREW_N = 4, BEAVER_S = 1.8, TRAVEL = 0.35;  // stage i starts at i*STAGE_S, lasts PIECE_S

const MATS = {};
const stdMat = (c, r = 0.8) => (MATS[c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: r }));

// Low-poly beaver, 0.2 m tall at unit scale (the crew is scaled by BEAVER_S), facing +z. Sub-parts: body (pivots at the hips), head, armL/armR (shoulder pivots), legL/legR (hip pivots), hand (tool), tail (paddle).
function beaver(tool) {
  const g = new THREE.Group(), B = (w, h, d) => new THREE.BoxGeometry(w, h, d), S = (r, ...a) => new THREE.SphereGeometry(r, 12, 8, ...a);
  const add = (geo, c, x, y, z, parent, r) => { const m = new THREE.Mesh(geo, stdMat(c, r)); m.position.set(x, y, z); parent.add(m); return m; };
  const pivot = (x, y, parent, z = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  const FUR = 0x8a5a2e, DARK = 0x4a2f18, HAT = 0xf2c200, body = pivot(0, 0.05, g), head = pivot(0, 0.1, body), tail = pivot(0, 0.02, body, -0.05);
  add(S(0.05), FUR, 0, 0.05, 0, body).scale.set(1, 1.1, 0.9);
  add(S(0.04), 0xe3c9a0, 0, 0.045, 0.032, body).scale.set(1, 1.1, 0.5);  // belly
  add(S(0.04), FUR, 0, 0, 0, head);
  [-1, 1].forEach((d) => {
    add(S(0.018), FUR, d * 0.02, -0.012, 0.028, head);  // cheek
    add(S(0.005), 0x000000, d * 0.015, 0.012, 0.037, head);  // eye
    add(S(0.011), DARK, d * 0.036, 0.022, -0.005, head);  // ear
    add(B(0.008, 0.012, 0.004), 0xffffff, d * 0.005, -0.024, 0.042, head, 0.5);  // tooth
  });
  add(S(0.008), 0x000000, 0, -0.002, 0.043, head);  // nose
  add(S(0.044, 0, Math.PI * 2, 0, Math.PI / 2), HAT, 0, 0.012, 0, head, 0.5);  // hard hat
  add(new THREE.CylinderGeometry(0.048, 0.048, 0.005, 14), HAT, 0, 0.012, 0.012, head, 0.5).scale.z = 1.25;  // brim
  add(B(0.008, 0.006, 0.08), HAT, 0, 0.056, 0, head, 0.5);  // ridge
  const paddle = add(B(0.05, 0.008, 0.07), DARK, 0, 0, -0.035, tail);
  tail.rotation.x = -0.5;
  const arm = (x) => { const a = pivot(x, 0.085, body); add(B(0.022, 0.06, 0.022), FUR, 0, -0.03, 0, a); add(S(0.014), DARK, 0, -0.062, 0, a); return a; };
  const armL = arm(-0.05), armR = arm(0.05), hand = pivot(0, -0.062, armR);
  const T = {
    hammer: () => { add(B(0.008, 0.07, 0.008), 0x8a6a3a, 0, 0.02, 0, hand); add(B(0.04, 0.016, 0.016), 0x9a9da1, 0, 0.055, 0, hand, 0.4); },
    saw: () => { add(B(0.012, 0.03, 0.012), 0x8a6a3a, 0, 0.005, 0, hand); add(B(0.004, 0.025, 0.07), 0xc0c4c8, 0, 0.02, 0.035, hand, 0.4); },
    wrench: () => { add(B(0.008, 0.07, 0.008), 0x9a9da1, 0, 0.03, 0, hand, 0.4); add(B(0.026, 0.008, 0.008), 0x9a9da1, 0, 0.068, 0, hand, 0.4);
      [-1, 1].forEach((d) => add(B(0.007, 0.016, 0.008), 0x9a9da1, d * 0.0095, 0.078, 0, hand, 0.4)); },  // open jaw
    drill: () => { add(B(0.014, 0.03, 0.014), 0x222222, 0, 0, 0, hand); add(B(0.02, 0.03, 0.05), 0x2f6fb5, 0, 0.025, 0.02, hand);
      add(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 6), 0xb9bcc0, 0, 0.025, 0.07, hand, 0.4).rotation.x = Math.PI / 2; },  // bit
  };
  T[tool]();
  const leg = (x) => { const l = pivot(x, 0.052, g); add(B(0.03, 0.05, 0.03), FUR, 0, -0.025, 0, l); add(B(0.034, 0.012, 0.05), DARK, 0, -0.046, 0.01, l); return l; };
  const legL = leg(-0.025), legR = leg(0.025);
  Object.entries({ body, head, armL, armR, legL, legR, hand, tail }).forEach(([k, o]) => { o.name = k; g[k] = o; });
  return g;
}

function woodTexture(color, edge) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  g.globalAlpha = 0.18;
  g.strokeStyle = edge;
  for (let i = 0; i < 26; i++) {
    g.lineWidth = 1 + (i % 3);
    g.beginPath();
    const y = (i * 256) / 26 + Math.sin(i) * 4;
    g.moveTo(0, y);
    g.bezierCurveTo(80, y + 6 * Math.sin(i * 1.7), 170, y - 6 * Math.cos(i), 256, y + 3);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class Viewer {
  constructor(container, { onCellClick, onAssembled }) {
    this.container = container;
    this.onCellClick = onCellClick;
    this.onAssembled = onAssembled;
    this.materials = {};
    this.mode = "wood";
    this.doorT = 1;
    this.doorTarget = 1;
    this.structureKey = null;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    container.append(this.renderer.domElement);
    this.labels = new CSS2DRenderer();
    Object.assign(this.labels.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
    container.append(this.labels.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.55;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(2, 4, 5);
    this.scene.add(sun);
    this.grid = new THREE.GridHelper(12, 60, css("--ln"), css("--ln"));
    this.scene.add(this.grid);
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.lineMat = new THREE.LineBasicMaterial({ color: css("--ink") });
    this.dashMat = new THREE.LineDashedMaterial({ color: css("--ink"), dashSize: 0.03, gapSize: 0.02 });
    this.dimMat = new THREE.LineBasicMaterial({ color: css("--grt") });
    this.metal = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 0.9, roughness: 0.3 });
    this.black = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5 });
    this.brass = new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.8, roughness: 0.35 });
    this.mirror = new THREE.MeshStandardMaterial({ color: 0xdfe7ea, metalness: 1, roughness: 0.06 });
    this.hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    this.badMat = new THREE.MeshBasicMaterial({ color: css("--bad"), transparent: true, opacity: 0.22, depthWrite: false });
    this.selMat = new THREE.LineBasicMaterial({ color: css("--gr") });
    this.selFill = new THREE.MeshBasicMaterial({ color: css("--gr"), transparent: true, opacity: 0.22, depthWrite: false });
    this.badLine = new THREE.LineBasicMaterial({ color: css("--bad") });

    this._bindPointer();
    new ResizeObserver(() => this._resize()).observe(container);
    this._resize();
    this._loop();
  }

  setMaterials(list) {
    this.materials = Object.fromEntries(list.map((m) => {
      const map = woodTexture(m.color, m.edge);
      return [m.code, { body: new THREE.MeshStandardMaterial({ map, roughness: 0.75 }),
                        dark: new THREE.MeshStandardMaterial({ color: m.edge, roughness: 0.85 }) }];
    }));
  }

  update(data, c, { selected = null, badCells = [], mode = this.mode, doorsOpen = true } = {}) {
    if (this.assembly) { this.assembly = null; this._removeCrew(); this.onAssembled?.(); }  // scene is rebuilt below
    this.data = data;
    this._dm = { D: M(data.depth), p: M(c.panel) };  // for beaver work spots
    this.mode = mode;
    this.doorTarget = doorsOpen ? 1 : 0;
    this._dispose();
    this.doors = [];
    this.hits = [];
    const mat = this.materials[data.material] || Object.values(this.materials)[0];
    data.walls.forEach((wall, wi) => this.root.add(this._wall(data, wall, wi, c, mat, selected, badCells)));
    this._dims(data);
    this._applyMode();
    const key = `${data.category}:${data.walls.length}`;
    if (key !== this.structureKey) { this.structureKey = key; this.fit(); }
    this._animateDoors(false);  // place rebuilt doors at the current animation point
  }

  setDoors(open) { this.doorTarget = open ? 1 : 0; if (REDUCED()) this.doorT = this.doorTarget; }

  /** Keyboard alternative to dragging: rotate by angles (radians) around the target, and zoom by a factor. */
  nudge({ yaw = 0, pitch = 0, zoom = 1 } = {}) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const s = new THREE.Spherical().setFromVector3(offset);
    s.theta += yaw;
    s.phi = THREE.MathUtils.clamp(s.phi + pitch, 0.15, this.controls.maxPolarAngle);
    s.radius = THREE.MathUtils.clamp(s.radius * zoom, 0.5, 40);
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(s));
    this.controls.update();
  }

  get assembling() { return !!this.assembly; }

  assemble() {
    this.root.updateMatrixWorld(true);
    const parts = [], n = [], v = new THREE.Vector3(), W0 = M(this.data.walls[0].width), { D, p } = this._dm, box = new THREE.Box3(), cen = new THREE.Vector3();
    this.root.traverse((o) => {
      const i = STAGES.indexOf(o.userData.stage);
      if (i < 0) return;
      const k = n[i] = (n[i] ?? -1) + 1, s = i * STAGE_S + Math.min(k * 0.06, 0.3, BUILD_S - PIECE_S - i * STAGE_S);
      o.getWorldPosition(v);
      let w = o;
      while (w.parent !== this.root) w = w.parent;  // wall group
      const ww = M(this.data.walls[this.root.children.indexOf(w)].width);
      box.setFromObject(o).getCenter(cen);
      const fc = cen.clone();  // final world center
      w.worldToLocal(cen);
      const spot = w.localToWorld(new THREE.Vector3(Math.min(Math.max(cen.x, 0.2), ww - 0.2), Math.max(p, box.min.y), o.userData.stage === "doors" ? D + 0.25 : D - 0.18));
      parts.push({ o, s, s0: s, st: i, fc, d: 0, p: o.position.clone(), sc: o.scale.clone(), spot, ry: w.rotation.y, c: Math.min(CREW_N - 1, Math.max(0, Math.round((v.x / W0) * CREW_N - 0.5))) });
    });
    this.assembly = { t: 0, last: 0, parts };
    if (!REDUCED) {
      const A = this.assembly, tools = ["hammer", "saw", "wrench", "drill"];
      this.crew = new THREE.Group();
      A.v = new THREE.Vector3();
      A.e = new THREE.Vector3();
      // per-beaver sequential schedule: one piece at a time, bottom to top
      A.q = Array.from({ length: CREW_N }, () => []);
      parts.forEach((pt) => A.q[pt.c].push(pt));
      const d = (BUILD_S - ENTER_S) / Math.max(1, ...A.q.map((l) => l.length));
      A.q.forEach((l) => l.sort((a, b) => a.st - b.st || a.spot.y - b.spot.y || a.spot.x - b.spot.x).forEach((pt, j) => { pt.s = ENTER_S + j * d; pt.d = d; }));
      // particle pool: dust puffs (own fading material) + wood chips (shared materials)
      const dg = new THREE.SphereGeometry(1, 6, 4), cg = new THREE.BoxGeometry(0.02, 0.006, 0.012), cm = [stdMat(0xc8964f), stdMat(0xe0b878)];
      const mk = (geo, mat, own) => {
        const m = new THREE.Mesh(geo, mat);
        m.visible = false; m.userData.own = own;
        this.crew.add(m);
        return { m, v: new THREE.Vector3(), spin: new THREE.Vector3(), age: 0, life: 1, alive: false };
      };
      A.pp = [Array.from({ length: 96 }, () => mk(dg, new THREE.MeshBasicMaterial({ color: 0xd8c9b0, transparent: true, depthWrite: false }), true)),
              Array.from({ length: 64 }, (_, n) => mk(cg, cm[n & 1], false))];
      A.pi = [0, 0];
      A.crew = tools.map((tool, k) => {
        const g = beaver(tool), s0 = new THREE.Vector3(k < 2 ? p : W0 - p, p, D + 0.05);  // hop in from the front floor edge
        this.crew.add(g);
        return { g, s0, p: s0.clone(), q: new THREE.Vector3(), em: 0, home: new THREE.Vector3((W0 * (k + 0.5)) / CREW_N, p, D * 0.6), dir: k < 2 ? -1 : 1, ph: k, l: 0 };
      });
      this.scene.add(this.crew);
    }
    this._assemblyFrame();
  }

  skipAssembly() {
    if (!this.assembly) return;
    this.assembly.parts.forEach(({ o, p, sc }) => { o.position.copy(p); o.scale.copy(sc); o.visible = true; });
    this.assembly = null;
    this._removeCrew();
    this.onAssembled?.();
  }

  _removeCrew() {
    if (!this.crew) return;
    this.scene.remove(this.crew);
    this.crew.traverse((o) => { o.geometry?.dispose(); if (o.userData.own) o.material.dispose(); });  // other materials are shared module-level
    this.crew = null;
  }

  _emit(A, pos, dust) {
    const k = dust ? 0 : 1, a = A.pp[k], P = a[A.pi[k]++ % a.length], { m, v, spin } = P, r = Math.random;
    P.age = 0; P.alive = true; m.visible = true;
    m.position.set(pos.x + (r() - 0.5) * 0.1, pos.y + (r() - 0.5) * 0.06, pos.z + (r() - 0.5) * 0.1);
    if (dust) { P.life = 0.6; v.set((r() - 0.5) * 0.2, 0.08 + r() * 0.1, (r() - 0.5) * 0.2); m.scale.setScalar(0.03); m.material.opacity = 0.6; }
    else {
      const ang = r() * 6.283, sp = 0.6 + r() * 0.6;
      P.life = 0.7; v.set(Math.cos(ang) * sp * 0.7, sp * (0.4 + r() * 0.6), Math.sin(ang) * sp * 0.7);
      spin.set((r() - 0.5) * 20, (r() - 0.5) * 20, (r() - 0.5) * 20);
      m.rotation.set(r() * 6, r() * 6, r() * 6);
    }
  }

  _assemblyFrame() {
    const A = this.assembly, { t, parts } = A, dt = t - A.last;
    A.last = t;
    if (t >= TOTAL_S) return this.skipAssembly();
    if (REDUCED) { parts.forEach(({ o, s0 }) => { o.visible = t >= s0; }); return; }
    const { crew, v, e, q, pp } = A, { D, p } = this._dm, out = t > BUILD_S ? (t - BUILD_S) / (TOTAL_S - BUILD_S) : 0;
    crew.forEach((m, k) => {
      // current slot = the latest one started (slots are contiguous), else none yet
      const qk = q[k], f = Math.min(1, dt * 7), { g } = m;
      let j = -1;
      while (j + 1 < qk.length && qk[j + 1].s <= t) j++;
      const pc = j >= 0 ? qk[j] : null, rise = pc ? (t - pc.s - TRAVEL * pc.d) / ((1 - TRAVEL) * pc.d) : -1, lift = !out && rise > 0 && rise < 1;
      m.q.copy(m.p);
      if (out) { m.p.x += m.dir * 1.5 * dt; m.p.y += (p - m.p.y) * f; m.p.z += (D + 0.25 - m.p.z) * f; }  // hop out sideways
      else if (t < ENTER_S) m.p.lerpVectors(m.s0, m.home, t / ENTER_S);
      else if (pc) m.p.lerpVectors(j ? qk[j - 1].spot : m.home, pc.spot, ease(Math.min(1, (t - pc.s) / (TRAVEL * pc.d))));  // travel, then stay at the spot
      else m.p.copy(m.home);
      const sp = dt ? Math.min(1, m.p.distanceTo(m.q) / dt / 0.5) : 0, sw = Math.sin((m.ph += dt * 14));
      m.l += ((lift ? 1 : 0) - m.l) * Math.min(1, dt * 12);
      g.position.copy(m.p);
      g.position.y += 0.08 * BEAVER_S * Math.abs(sw) * sp;
      g.rotation.y = pc && !out ? pc.ry : 0;
      g.legL.rotation.x = sw * 0.7 * sp;
      g.legR.rotation.x = -sw * 0.7 * sp;
      g.tail.rotation.y = 0.4 * sw * (0.3 + 0.7 * sp);
      g.armL.rotation.x = -m.l * 2.4 + sw * 0.5 * sp * (1 - m.l);
      g.armR.rotation.x = -m.l * 2.4 - (1 - m.l) * (0.6 + 0.5 * Math.sin(m.ph * 0.8) + sw * 0.5 * sp);  // tool swing
      g.body.position.y = 0.05 + 0.006 * Math.abs(sw);
      g.scale.setScalar(BEAVER_S * Math.max(0.001, 1 - out));
      if (lift) {  // dust + chips where the piece attaches
        m.em += dt * 50;
        e.lerpVectors(pc.spot, pc.fc, ease(rise));
        for (; m.em >= 1; m.em--) this._emit(A, e, Math.random() < 0.6);
      } else m.em = 0;
    });
    parts.forEach((pt) => {
      const { o, s, d, p, sc, spot } = pt, rise = t >= BUILD_S ? 1 : (t - s - TRAVEL * d) / ((1 - TRAVEL) * d);
      if (rise <= 0) { o.visible = false; return; }  // beaver still on its way
      o.visible = true;
      if (rise >= 1) {
        o.position.copy(p); o.scale.copy(sc);
        if (!pt.done) { pt.done = true; for (let n = 0; n < 8; n++) this._emit(A, pt.fc, n < 5); }
        return;
      }
      const k = ease(rise);
      o.parent.worldToLocal(v.copy(spot).setY(spot.y + 0.1 * BEAVER_S));  // rises from where its beaver works, not from thin air
      o.position.lerpVectors(v, p, k);
      o.position.y += 0.1 * Math.sin(Math.PI * rise);
      o.scale.copy(sc).multiplyScalar(0.15 + 0.85 * k);
    });
    pp.forEach((a, k) => a.forEach((P) => {
      if (!P.alive) return;
      const u = (P.age += dt) / P.life, { m } = P;
      if (u >= 1) { P.alive = false; m.visible = false; return; }
      m.position.addScaledVector(P.v, dt);
      if (k) { P.v.y -= 4 * dt; m.rotation.x += P.spin.x * dt; m.rotation.y += P.spin.y * dt; m.rotation.z += P.spin.z * dt; }
      else { m.scale.setScalar(0.03 + 0.09 * u); m.material.opacity = 0.6 * (1 - u); }
    }));
  }

  setMode(mode) { this.mode = mode; this._applyMode(); }

  fit() {
    const box = new THREE.Box3().setFromObject(this.root);
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    this.controls.target.copy(center);
    const walkin = this.data?.category === "walkin";
    // Distance that fits the largest side in the narrower field of view, plus margin for labels.
    const fov = THREE.MathUtils.degToRad(this.camera.fov) * Math.min(1, this.camera.aspect);
    const dist = (r / 2 / Math.tan(fov / 2)) * 1.9;
    const dir = new THREE.Vector3(walkin ? 0.45 : 0.2, 0.15, 1).normalize();
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.controls.update();
  }

  // ---------- building ----------

  _box(w, h, d, material, x, y, z, parent, solid = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.userData.solid = solid;
    if (solid && this._stage && parent.isGroup) mesh.userData.stage = this._stage;
    parent.add(mesh);
    return mesh;
  }

  _wall(data, wall, wi, c, mat, selected, badCells) {
    const g = new THREE.Group();
    const W = M(wall.width), H = M(data.height), D = M(data.depth), p = M(c.panel);
    const W0 = M(data.walls[0].width);
    if (wi === 1) { g.rotation.y = Math.PI / 2; g.position.set(0, 0, D + W); }
    if (wi === 2) { g.rotation.y = -Math.PI / 2; g.position.set(W0, 0, D); }

    this._stage = "body";
    this._box(W, H, 0.006, mat.dark, W / 2, H / 2, 0.003, g);
    this._box(p, H, D, mat.body, p / 2, H / 2, D / 2, g);
    this._box(p, H, D, mat.body, W - p / 2, H / 2, D / 2, g);
    this._box(W, p, D, mat.body, W / 2, p / 2, D / 2, g);
    this._box(W, p, D, mat.body, W / 2, H - p / 2, D / 2, g);

    const cw = M(cellWidth(wall)), n = wall.cells.length;
    wall.cells.forEach((cell, ci) => {
      const x0 = ci * cw + (ci === 0 ? p : p / 2), x1 = (ci + 1) * cw - (ci === n - 1 ? p : p / 2);
      const iw = x1 - x0, cx = (x0 + x1) / 2, top = H - p;
      this._stage = "partitions";
      if (ci) this._box(p, H - 2 * p, D - 0.006, mat.body, ci * cw, H / 2, D / 2 + 0.003, g);
      let y = p;
      this._stage = "drawers";
      for (let d = 0; d < cell.drawers; d++) {
        const dh = M(c.drawer_height);
        this._box(iw - 0.004, dh - 0.006, p, mat.body, cx, y + dh / 2, D - p / 2 - 0.02, g);
        this._box(iw * 0.3, 0.012, 0.012, this.black, cx, y + dh * 0.75, D - 0.02 + 0.004, g);
        y += dh;
      }
      const shelfTop = hasRail(cell) ? top - M(c.hang_height) : top;
      this._stage = "shelves";
      for (let s = 1; s <= cell.shelves; s++) {
        const sy = y + ((shelfTop - y) * s) / (cell.shelves + 1);
        this._box(iw, p, D - 0.04, mat.body, cx, sy, D / 2, g);
      }
      if (hasRail(cell)) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, iw, 16), this.metal);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(cx, top - 0.08, D / 2);
        rail.userData.solid = true;
        rail.userData.stage = "rails";
        g.add(rail);
      }
      const bad = badCells.some((b) => b[0] === wi && b[1] === ci);
      const isSel = selected && selected.wall === wi && selected.cell === ci;
      const hit = this._box(iw, H - 2 * p, D, bad ? this.badMat : isSel ? this.selFill : this.hitMat, cx, H / 2, D / 2, g, false);
      hit.userData.cell = { wall: wi, cell: ci };
      this.hits.push(hit);
      if (bad || (selected && selected.wall === wi && selected.cell === ci)) {
        const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(iw - 0.01, H - 2 * p - 0.01, D)), bad ? this.badLine : this.selMat);
        outline.position.copy(hit.position);
        outline.userData.always = true;
        g.add(outline);
      }
    });
    this._doors(data, wall, wi, c, mat, g, W, H, D, p);
    this._stage = null;
    return g;
  }

  _doors(data, wall, wi, c, mat, g, W, H, D, p) {
    const count = doorCount(wall, data.doors, c);
    if (!count) return;
    this._stage = "doors";
    const mirrorAt = data.mirror && wi === 0 ? Math.floor(count / 2) : -1;
    const addHandle = (door, x) => {
      if (data.handle === "bar") this._box(0.014, 0.32, 0.02, this.black, x, 0, p / 2 + 0.012, door);
      if (data.handle === "knob") {
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), this.brass);
        k.position.set(x, 0, p / 2 + 0.016);
        k.userData.solid = true;
        door.add(k);
      }
    };
    if (data.doors === "hinged") {
      const cw = W / count;
      for (let i = 0; i < count; i++) {
        const leftHinge = i % 2 === 0;
        const pivot = new THREE.Group();
        pivot.position.set(leftHinge ? i * cw : (i + 1) * cw, H / 2, D + p / 2);
        const door = this._box(cw - 0.003, H - 0.004, p, i === mirrorAt ? this.mirror : mat.body, (leftHinge ? 1 : -1) * cw / 2, 0, 0, pivot);
        door.userData.door = true;
        addHandle(door, (leftHinge ? 1 : -1) * (cw / 2 - 0.05));
        g.add(pivot);
        this.doors.push((t) => { pivot.rotation.y = (leftHinge ? -1 : 1) * t * THREE.MathUtils.degToRad(100); });
      }
    } else {
      const pw = W / count + 0.02;
      for (let i = 0; i < count; i++) {
        const front = i % 2 === 1, baseX = Math.min(Math.max(pw / 2, (i + 0.5) * (W / count)), W - pw / 2);
        const door = this._box(pw, H - 0.004, p, i === mirrorAt ? this.mirror : mat.body, baseX, H / 2, D + p * (front ? 1.7 : 0.5), g);
        door.userData.door = true;
        addHandle(door, (i % 2 ? -1 : 1) * (pw / 2 - 0.04));
        const shift = front ? -(W / count) : 0;
        this.doors.push((t) => { door.position.x = baseX + shift * t; });
      }
    }
  }

  _label(text, pos) {
    const el = document.createElement("div");
    el.textContent = text;
    Object.assign(el.style, { color: css("--grt"), font: "600 14px Heebo, sans-serif", background: css("--bg"), padding: "1px 6px", borderRadius: "10px",
      left: "0", top: "0", whiteSpace: "nowrap" });  // explicit left: in RTL the static position is the right edge
    const obj = new CSS2DObject(el);
    obj.position.copy(pos);
    obj.userData.always = true;
    this.root.add(obj);
  }

  _line(a, b) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), this.dimMat);
    line.userData.always = true;
    this.root.add(line);
  }

  _dims(data) {
    const W = M(data.walls[0].width), H = M(data.height), D = M(data.depth), V = THREE.Vector3;
    this._line(new V(0, H + 0.08, D), new V(W, H + 0.08, D));
    this._label(`${data.walls[0].width / 10} ס״מ`, new V(W / 2, H + 0.13, D));
    this._line(new V(W + 0.08, 0, D), new V(W + 0.08, H, D));
    this._label(`${data.height / 10} ס״מ`, new V(W + 0.12, H / 2, D));
    this._line(new V(-0.06, 0.01, 0), new V(-0.06, 0.01, D));
    this._label(`עומק ${data.depth / 10}`, new V(-0.1, 0.05, D / 2));
    data.walls.slice(1).forEach((w, i) => {
      const x = i === 0 ? D + 0.05 : W - D - 0.05;
      this._label(`קיר ${i + 2}: ${w.width / 10} ס״מ`, new V(x, H + 0.13, D + M(w.width) / 2));
    });
  }

  _applyMode() {
    const lines = this.mode === "lines";
    this.scene.background = new THREE.Color(css(lines ? "--bg" : "--stage"));
    this.grid.visible = lines;
    this.root.traverse((o) => {
      if (o.userData.edges) o.visible = lines;
      if (!o.isMesh || !o.userData.solid) return;
      o.material.visible = !lines || o.material === this.hitMat;
      if (lines && !o.userData.hasEdges) {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry), o.userData.door ? this.dashMat : this.lineMat);
        if (o.userData.door) edges.computeLineDistances();
        edges.userData.edges = true;
        o.add(edges);
        o.userData.hasEdges = true;
      }
    });
    // Shared materials: restore visibility for the wood view.
    if (!lines) Object.values(this.materials).forEach((m) => { m.body.visible = m.dark.visible = true; });
    [this.metal, this.black, this.brass, this.mirror].forEach((m) => { m.visible = !lines; });
  }

  _dispose() {
    this.root.traverse((o) => {
      o.geometry?.dispose();
      if (o.isCSS2DObject) o.element.remove();
    });
    this.root.clear();
  }

  // ---------- interaction / loop ----------

  _bindPointer() {
    const el = this.renderer.domElement, ray = new THREE.Raycaster(), v = new THREE.Vector2();
    let down = null;
    el.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const r = el.getBoundingClientRect();
      v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, this.camera);
      const hit = ray.intersectObjects(this.hits || [], false)[0];
      if (hit) this.onCellClick(hit.object.userData.cell);
    });
  }

  _animateDoors(instant) {
    if (instant || REDUCED()) this.doorT = this.doorTarget;
    (this.doors || []).forEach((f) => f(ease(this.doorT)));
  }

  _resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _loop() {
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1);  // clamp after a hidden tab
      last = now;
      if (this.doorT !== this.doorTarget) {
        const step = dt / 0.7;
        this.doorT = this.doorTarget > this.doorT ? Math.min(1, this.doorT + step) : Math.max(0, this.doorT - step);
        this._animateDoors(false);
      }
      if (this.assembly) { this.assembly.t += dt; this._assemblyFrame(); }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
