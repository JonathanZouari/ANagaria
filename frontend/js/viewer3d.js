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
  constructor(container, { onCellClick }) {
    this.container = container;
    this.onCellClick = onCellClick;
    this.materials = {};
    this.mode = "wood";
    this.doorT = 1;
    this.doorTarget = 1;
    this.structureKey = null;
    this.showClothes = true;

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
    // Sample clothes for scale (not part of the design). Flat shading keeps the low-poly look.
    const cloth = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
    this.shirtMats = [0xf4f1ea, 0x9db7d0, 0x2f3d55, 0x7d8a5a, 0xc27a5a].map(cloth);
    this.towelMats = [0xfbfaf6, 0xd9cbb2, 0xa9b8a3, 0x8fa1b5].map(cloth);
    this.sweaterMats = [0x3e4a61, 0xb5835f, 0x8b956b, 0xd8cfc0].map(cloth);
    this.hangerMat = new THREE.MeshStandardMaterial({ color: 0x6b4f36, roughness: 0.6, flatShading: true });
    this.personMat = cloth(0x9a958c);
    this.clothMats = [...this.shirtMats, ...this.towelMats, ...this.sweaterMats, this.hangerMat, this.personMat];
    this.clothLine = new THREE.LineBasicMaterial({ color: css("--mut") });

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

  update(data, c, { selected = null, badCells = [], mode = this.mode, doorsOpen = true, clothes = this.showClothes } = {}) {
    this.data = data;
    this.mode = mode;
    this.showClothes = clothes;
    this.doorTarget = doorsOpen ? 1 : 0;
    this._dispose();
    this.doors = [];
    this.hits = [];
    const mat = this.materials[data.material] || Object.values(this.materials)[0];
    data.walls.forEach((wall, wi) => this.root.add(this._wall(data, wall, wi, c, mat, selected, badCells)));
    this.root.add(this._person(data));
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

  setMode(mode) { this.mode = mode; this._applyMode(); }

  setClothes(show) { this.showClothes = show; this._applyClothes(); }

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
    parent.add(mesh);
    return mesh;
  }

  _wall(data, wall, wi, c, mat, selected, badCells) {
    const g = new THREE.Group();
    const W = M(wall.width), H = M(data.height), D = M(data.depth), p = M(c.panel);
    const W0 = M(data.walls[0].width);
    if (wi === 1) { g.rotation.y = Math.PI / 2; g.position.set(0, 0, D + W); }
    if (wi === 2) { g.rotation.y = -Math.PI / 2; g.position.set(W0, 0, D); }

    this._box(W, H, 0.006, mat.dark, W / 2, H / 2, 0.003, g);
    this._box(p, H, D, mat.body, p / 2, H / 2, D / 2, g);
    this._box(p, H, D, mat.body, W - p / 2, H / 2, D / 2, g);
    this._box(W, p, D, mat.body, W / 2, p / 2, D / 2, g);
    this._box(W, p, D, mat.body, W / 2, H - p / 2, D / 2, g);

    const cw = M(cellWidth(wall)), n = wall.cells.length;
    const clothes = new THREE.Group();
    clothes.userData.clothes = true;
    g.add(clothes);
    wall.cells.forEach((cell, ci) => {
      const x0 = ci * cw + (ci === 0 ? p : p / 2), x1 = (ci + 1) * cw - (ci === n - 1 ? p : p / 2);
      const iw = x1 - x0, cx = (x0 + x1) / 2, top = H - p;
      if (ci) this._box(p, H - 2 * p, D - 0.006, mat.body, ci * cw, H / 2, D / 2 + 0.003, g);
      let y = p;
      for (let d = 0; d < cell.drawers; d++) {
        const dh = M(c.drawer_height);
        this._box(iw - 0.004, dh - 0.006, p, mat.body, cx, y + dh / 2, D - p / 2 - 0.02, g);
        this._box(iw * 0.3, 0.012, 0.012, this.black, cx, y + dh * 0.75, D - 0.02 + 0.004, g);
        y += dh;
      }
      const shelfTop = hasRail(cell) ? top - M(c.hang_height) : top;
      const seed = wi * 97 + ci * 13;
      let below = y;  // highest surface under the rail: drawers, the cell floor or the top shelf
      for (let s = 1; s <= cell.shelves; s++) {
        const sy = y + ((shelfTop - y) * s) / (cell.shelves + 1);
        this._box(iw, p, D - 0.04, mat.body, cx, sy, D / 2, g);
        below = sy + p / 2;
        const ceiling = s < cell.shelves ? y + ((shelfTop - y) * (s + 1)) / (cell.shelves + 1) - p / 2 : shelfTop - (hasRail(cell) ? 0 : p / 2);
        this._towels(clothes, cx, iw, sy + p / 2, ceiling, D, seed + s);
      }
      if (hasRail(cell)) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, iw, 16), this.metal);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(cx, top - 0.08, D / 2);
        rail.userData.solid = true;
        g.add(rail);
        this._shirts(clothes, cx, iw, top - 0.08, below, D, seed);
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
    return g;
  }

  _cloth(geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.userData.cloth = true;
    return m;
  }

  // Hangers on the rail, one every 12 cm. Mostly T-shirts, plus a coat or dress to show the hanging height.
  // Count follows the cell width; shoulder width follows the depth; length never reaches what is below.
  _shirts(parent, cx, iw, railY, floorY, D, seed) {
    const pitch = 0.12, n = Math.floor((iw - 0.06) / pitch) + 1;
    if (iw < 0.18) return;
    const k = Math.min(1, (D - 0.08) / 0.44);          // shoulder width 44 cm, narrower in shallow cabinets
    const room = railY - 0.05 - floorY - 0.04;          // free drop below the hanger
    if (room < 0.3) return;
    // Half outline (right side, top to hem) in meters; mirrored, then closed through the neckline dip.
    const shape = (half, dip) => {
      const pts = [...half, ...half.slice().reverse().map(([u, v]) => [-u, v]), [0, dip]], sh = new THREE.Shape();
      pts.forEach(([u, v], i) => (i ? sh.lineTo(u * k, v) : sh.moveTo(u * k, v)));
      return new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false }).translate(0, 0, -0.011);
    };
    const tl = Math.min(0.72, room), cl = Math.min(1.05, room), dl = Math.min(0.95, room);
    const geos = {
      tee: shape([[0.07, 0], [0.21, -0.04], [0.27, -0.2], [0.2, -0.24], [0.18, -0.2], [0.18, -tl]], -0.06),
      coat: shape([[0.08, 0], [0.23, -0.04], [0.27, -Math.min(0.62, cl - 0.05)], [0.2, -Math.min(0.63, cl - 0.04)], [0.2, -0.3], [0.22, -cl]], -0.14),
      dress: shape([[0.06, 0], [0.15, -0.02], [0.14, -0.22], [0.13, -0.36], [0.25, -dl]], -0.08),
    };
    const longs = room < 0.8 || n < 3 ? 0 : n < 6 ? 1 : 2;
    const span = (n - 1) * pitch;
    for (let i = 0; i < n; i++) {
      const fromEnd = n - 1 - i;
      const kind = fromEnd < longs ? ((seed + fromEnd) % 2 ? "dress" : "coat") : "tee";
      const h = new THREE.Group();
      h.position.set(cx - span / 2 + i * pitch, railY, D / 2);
      h.rotation.y = Math.PI / 2 + (((seed + i * 7) % 5) - 2) * 0.03;
      const hook = this._cloth(new THREE.TorusGeometry(0.018, 0.0025, 4, 8, Math.PI), this.hangerMat);
      const stem = this._cloth(new THREE.CylinderGeometry(0.0025, 0.0025, 0.05, 4), this.hangerMat);
      stem.position.set(0.018, -0.025, 0);
      const bar = this._cloth(new THREE.BoxGeometry(0.42 * k, 0.012, 0.012), this.hangerMat);
      bar.position.y = -0.055;
      const mat = kind === "coat" ? this.shirtMats[2] : kind === "dress" ? this.shirtMats[4] : this.shirtMats[(seed + i * 3) % 4 === 2 ? 0 : (seed + i * 3) % 4];
      const item = this._cloth(geos[kind].clone(), mat);
      item.position.y = -0.05;
      h.add(hook, stem, bar, item);
      parent.add(h);
    }
    Object.values(geos).forEach((g) => g.dispose());
  }

  // Stacks on a shelf, alternating folded towels and thicker sweaters. Stack count follows the cell width;
  // height follows the free space above, so a stack never touches the shelf over it.
  _towels(parent, cx, iw, y, ceiling, D, seed) {
    const stacks = Math.max(1, Math.floor((iw - 0.02) / 0.36));
    for (let j = 0; j < stacks; j++) {
      const sweater = (seed + j) % 2 === 1;
      const w = Math.min(sweater ? 0.3 : 0.32, iw - 0.04), d = Math.min(sweater ? 0.3 : 0.24, D - 0.1), th = sweater ? 0.05 : 0.032;
      if (w < 0.12 || d < 0.1) return;
      const levels = Math.min(Math.floor((ceiling - y - 0.03) / th), sweater ? 2 + ((seed + j) % 3 === 0) : 3 + ((seed + j) % 2));
      const mats = sweater ? this.sweaterMats : this.towelMats;
      const x = cx + (j - (stacks - 1) / 2) * (iw / stacks);
      for (let l = 0; l < levels; l++) {
        const t = this._cloth(new THREE.BoxGeometry(w, th - 0.002, d), mats[(seed + j + (sweater ? l : 0)) % mats.length]);
        t.position.set(x + ((l % 2) - 0.5) * 0.008, y + th * (l + 0.5), D / 2 + 0.02);
        parent.add(t);
      }
    }
  }

  // A 175 cm low-poly figure beside the wardrobe (inside the room for a walk-in), hidden with the clothes.
  _person(data) {
    const g = new THREE.Group(), m = this.personMat, D = M(data.depth), W0 = M(data.walls[0].width);
    g.userData.clothes = true;
    const part = (geo, x, y) => { const o = this._cloth(geo, m); o.position.set(x, y, 0); g.add(o); };
    [-0.08, 0.08].forEach((x) => part(new THREE.BoxGeometry(0.12, 0.84, 0.14), x, 0.42));      // legs
    part(new THREE.BoxGeometry(0.38, 0.62, 0.2), 0, 1.15);                                     // torso
    [-0.235, 0.235].forEach((x) => part(new THREE.BoxGeometry(0.08, 0.62, 0.1), x, 1.13));    // arms
    part(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 6), 0, 1.5);                            // neck
    part(new THREE.IcosahedronGeometry(0.11, 0), 0, 1.64);                                     // head, top at 175 cm
    if (data.walls.length > 1) {
      const depthRoom = Math.min(...data.walls.slice(1).map((w) => M(w.width)));
      g.position.set(W0 / 2, 0, D + depthRoom / 2);
    } else {
      g.position.set(W0 + 0.8, 0, D * 0.6);  // clear of the height dimension label
    }
    return g;
  }

  _doors(data, wall, wi, c, mat, g, W, H, D, p) {
    const count = doorCount(wall, data.doors, c);
    if (!count) return;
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
    this._applyClothes();
  }

  // Clothes are a scale reference. In the line drawing they show as thin muted outlines only.
  _applyClothes() {
    const lines = this.mode === "lines";
    this.clothMats.forEach((m) => { m.visible = !lines; });
    this.root.traverse((o) => {
      if (o.userData.clothes) o.visible = this.showClothes;
      if (lines && o.userData.cloth && !o.userData.hasEdges) {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 20), this.clothLine);
        edges.userData.edges = true;  // _applyMode hides these outside the line view
        o.add(edges);
        o.userData.hasEdges = true;
      }
    });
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
      const dt = (now - last) / 1000;
      last = now;
      if (this.doorT !== this.doorTarget) {
        const step = dt / 0.7;
        this.doorT = this.doorTarget > this.doorT ? Math.min(1, this.doorT + step) : Math.max(0, this.doorT - step);
        this._animateDoors(false);
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
