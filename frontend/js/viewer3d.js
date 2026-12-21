// Interactive 3D wardrobe (D06/FR-06). Geometry is rebuilt from the configuration state only.
// Visualization, not a manufacturing drawing.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { cellWidth, doorCount, hasRail } from "./geometry.js";

const M = (mm) => mm / 1000;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t) => 1 - Math.pow(1 - t, 3); // close to cubic-bezier(.2,.7,.2,1)
const STAGES = ["body", "partitions", "shelves", "drawers", "rails", "doors"];
const STAGE_S = 0.5, PIECE_S = 1, BUILD_S = 3.5, TOTAL_S = 4, ENTER_S = 0.3, CREW_N = 4;  // stage i starts at i*STAGE_S, lasts PIECE_S

const MATS = {};
const stdMat = (c, r = 0.8) => (MATS[c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: r }));

// Low-poly worker, 1 unit tall, facing -z. Sub-parts: body (torso+head+arms, pivots at the hips), head, armL/armR (shoulder pivots), legL/legR (hip pivots), hand (hammer).
function carpenter(female, shirt) {
  const g = new THREE.Group(), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const add = (geo, c, x, y, z, parent, r) => { const m = new THREE.Mesh(geo, stdMat(c, r)); m.position.set(x, y, z); parent.add(m); return m; };
  const pivot = (x, y, parent) => { const p = new THREE.Group(); p.position.set(x, y, 0); parent.add(p); return p; };
  const body = pivot(0, 0.45, g), head = pivot(0, 0.4, body);
  add(B(0.26, 0.3, 0.14), shirt, 0, 0.15, 0, body);
  add(B(0.28, 0.04, 0.16), 0x5a3a22, 0, 0.02, 0, body);  // tool belt
  add(B(0.06, 0.09, 0.04), 0x5a3a22, 0.1, -0.03, -0.09, body);  // pouch
  add(new THREE.SphereGeometry(0.09, 12, 8), 0xe0ac86, 0, 0, 0, head, 0.9);
  if (female) {
    const hair = female === 2 ? 0x8a4b20 : 0x2a1a10;
    add(new THREE.SphereGeometry(0.095, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hair, 0, 0.01, 0.01, head);
    add(B(0.16, 0.22, 0.05), hair, 0, -0.05, 0.075, head);  // long hair
    add(new THREE.SphereGeometry(0.05, 10, 8), hair, 0, 0.09, 0.07, head);  // bun
  } else {
    add(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xc9a227, 0, 0.015, 0, head);
    add(B(0.13, 0.015, 0.07), 0xc9a227, 0, 0.02, -0.1, head);  // cap brim
  }
  const arm = (x) => { const a = pivot(x, 0.28, body); add(B(0.07, 0.28, 0.07), shirt, 0, -0.14, 0, a); add(new THREE.SphereGeometry(0.04, 8, 6), 0xe0ac86, 0, -0.29, 0, a); return a; };
  const armL = arm(-0.17), armR = arm(0.17), hand = pivot(0, -0.29, armR);
  add(B(0.025, 0.18, 0.025), 0x8a6a3a, 0, -0.05, 0, hand);  // hammer handle
  add(B(0.1, 0.045, 0.045), 0x9a9da1, 0, 0.04, 0, hand, 0.4);  // hammer head
  const leg = (x) => { const l = pivot(x, 0.45, g); add(B(0.1, 0.45, 0.1), 0x2b2f3a, 0, -0.225, 0, l); add(B(0.11, 0.04, 0.15), 0x1b1b1b, 0, -0.43, -0.02, l); return l; };
  const legL = leg(-0.07), legR = leg(0.07);
  Object.entries({ body, head, armL, armR, legL, legR, hand }).forEach(([k, o]) => { o.name = k; g[k] = o; });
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

  setDoors(open) { this.doorTarget = open ? 1 : 0; if (REDUCED) this.doorT = this.doorTarget; }

  get assembling() { return !!this.assembly; }

  assemble() {
    this.root.updateMatrixWorld(true);
    const parts = [], n = [], v = new THREE.Vector3(), W0 = M(this.data.walls[0].width);
    this.root.traverse((o) => {
      const i = STAGES.indexOf(o.userData.stage);
      if (i < 0) return;
      const k = n[i] = (n[i] ?? -1) + 1, s = i * STAGE_S + Math.min(k * 0.06, 0.3, BUILD_S - PIECE_S - i * STAGE_S);
      o.getWorldPosition(v);
      parts.push({ o, s, p: o.position.clone(), sc: o.scale.clone(), x: v.x, c: Math.min(CREW_N - 1, Math.max(0, Math.round((v.x / W0) * CREW_N - 0.5))) });
    });
    this.assembly = { t: 0, last: 0, parts };
    if (!REDUCED) {
      const A = this.assembly, shirts = [0xc2703d, 0x4f7f6a, 0xd4a017, 0x9a4a3a];
      this.crew = new THREE.Group();
      A.cs = 0.2 * M(this.data.height);
      A.z = M(this.data.depth) + 0.35;
      A.v = new THREE.Vector3();
      A.hand = Array.from({ length: CREW_N }, () => new THREE.Vector3());
      A.ts = []; A.tx = []; A.lift = [];
      A.crew = shirts.map((c, k) => {
        const g = carpenter(k % 2 ? 1 + (k > 1) : 0, c), x0 = k < 2 ? -0.4 : W0 + 0.4;  // women: dark / auburn hair
        g.scale.setScalar(A.cs);
        this.crew.add(g);
        return { g, x: x0, x0, home: (W0 * (k + 0.5)) / CREW_N, dir: k < 2 ? -1 : 1, ph: k, l: 0 };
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
    this.crew.traverse((o) => o.geometry?.dispose());  // materials are shared module-level
    this.crew = null;
  }

  _assemblyFrame() {
    const A = this.assembly, { t, parts } = A, dt = t - A.last;
    A.last = t;
    if (t >= TOTAL_S) return this.skipAssembly();
    if (REDUCED) { parts.forEach(({ o, s }) => { o.visible = t >= s; }); return; }
    const { crew, ts, tx, lift, hand, v } = A, out = t > BUILD_S ? (t - BUILD_S) / (TOTAL_S - BUILD_S) : 0;
    ts.fill(Infinity); lift.fill(false);
    parts.forEach(({ s, x, c }) => {
      if (t < s + PIECE_S && t >= s) lift[c] = true;
      if (t < s + PIECE_S && s < ts[c]) { ts[c] = s; tx[c] = x; }  // piece being lifted now / next
    });
    crew.forEach((m, k) => {
      const prev = m.x, goal = ts[k] < Infinity ? tx[k] : m.home;
      if (out) m.x += m.dir * 2 * dt;
      else if (t < ENTER_S) m.x = m.x0 + ((goal - m.x0) * t) / ENTER_S;
      else m.x += (goal - m.x) * Math.min(1, dt * 6);
      const sp = dt ? Math.min(1, Math.abs(m.x - prev) / dt / 0.5) : 0, sw = Math.sin((m.ph += dt * 14));
      m.l += ((lift[k] ? 1 : 0) - m.l) * Math.min(1, dt * 12);
      const { g } = m;
      g.legL.rotation.x = sw * 0.7 * sp;
      g.legR.rotation.x = -sw * 0.7 * sp;
      g.armL.rotation.x = m.l * 2.4 - sw * 0.5 * sp * (1 - m.l);
      g.armR.rotation.x = m.l * 2.4 + (1 - m.l) * (0.6 + 0.5 * Math.sin(m.ph * 0.8) + sw * 0.5 * sp);  // hammer swing
      g.body.position.y = 0.45 + 0.015 * Math.abs(sw);
      g.position.set(m.x, 0, A.z);
      g.scale.setScalar(Math.max(0.001, A.cs * (1 - out)));
    });
    this.crew.updateMatrixWorld(true);
    crew.forEach((m, k) => m.g.hand.getWorldPosition(hand[k]));
    parts.forEach(({ o, s, p, sc, c }) => {
      const local = Math.min(1, (t - s) / PIECE_S);
      if (local <= 0) { o.visible = false; return; }
      o.visible = true;
      if (local >= 1) { o.position.copy(p); o.scale.copy(sc); return; }
      const e = ease(local);
      o.parent.worldToLocal(v.copy(hand[c]));
      o.position.lerpVectors(v, p, e);
      o.position.y += 0.25 * Math.sin(Math.PI * local);
      o.scale.copy(sc).multiplyScalar(0.15 + 0.85 * e);
    });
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
    if (instant || REDUCED) this.doorT = this.doorTarget;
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
