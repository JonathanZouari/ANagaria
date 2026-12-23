// Interactive 3D wardrobe (D06/FR-06). Geometry is rebuilt from the configuration state only.
// Visualization, not a manufacturing drawing.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { assemblyPlan, cellWidth, doorCount, hasRail, lightStrips, openShare, sampleItems } from "./geometry.js";

const M = (mm) => mm / 1000;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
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

// Sample clothes share three unit-sized geometries; every shirt or towel is one instance, scaled to its real size.
function unit(geo, alignY) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  geo.translate(-(min.x + max.x) / 2, alignY === "top" ? -max.y : -min.y, -(min.z + max.z) / 2);
  return geo.scale(1 / (max.x - min.x), 1 / (max.y - min.y), 1 / (max.z - min.z));
}

function shirtGeometry() {
  const half = [[0.12, 0], [0.36, -0.07], [0.45, -0.2], [0.5, -0.5], [0.37, -0.52], [0.32, -0.26], [0.3, -0.6], [0.33, -0.98], [0.16, -1]];
  const s = new THREE.Shape([[0, -0.07], ...half, ...half.slice().reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2 });
  return unit(geo.rotateY(Math.PI / 2), "top");  // thickness runs along the rail
}

function towelGeometry() {
  const s = new THREE.Shape();  // side view: two folded layers with rounded front edges
  s.moveTo(-0.5, 0.02); s.lineTo(0.42, 0.02);
  s.absarc(0.42, 0.25, 0.23, -Math.PI / 2, Math.PI / 2 - 0.3, false);
  s.absarc(0.42, 0.75, 0.23, -Math.PI / 2 + 0.3, Math.PI / 2, false);
  s.lineTo(-0.5, 0.98);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 1, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 5 });
  return unit(geo.rotateY(-Math.PI / 2), "bottom");  // rounded edge faces the front
}

function hookGeometry() {
  const pts = [[0, -0.075], [0, -0.03]];  // stem, then an arc over the rail, whose axis is the origin
  for (let a = -60; a <= 190; a += 25) pts.push([Math.cos(THREE.MathUtils.degToRad(a)) * 0.016, Math.sin(THREE.MathUtils.degToRad(a)) * 0.016]);
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(0, y, z))), 18, 0.0022, 5);
}

// ---------- night lighting ----------
// Real lamps would cost every pixel once per lamp and shine through the partitions. Instead, each lit space gets four
// inner faces (back, sides, floor) that add the light of its strip, all in one draw call per wall.
const DAY = 1.6, NIGHT = 0.42, NIGHT_BG = new THREE.Color(0x1a1613), NIGHT_DIM = new THREE.Color(0x8cc4b2);
const WARM = new THREE.Color(1, 0.89, 0.72);         // warm white
const STRIP_COLOR = new THREE.Color(1, 0.94, 0.82);
const FADE = 0.6, DOOR_SWITCH = 0.12;                // seconds; share of a cell that must be uncovered to switch it on

function spaceGeometry() {  // unit space: x -0.5..0.5, y -1..0 (strip at the top), z 0..1 (back to front)
  const back = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  const left = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2).translate(-0.5, -0.5, 0.5);
  const right = new THREE.PlaneGeometry(1, 1).rotateY(-Math.PI / 2).translate(0.5, -0.5, 0.5);
  const floor = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, -1, 0.5);
  const parts = [back, left, right, floor], geo = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

const glowMaterial = () => new THREE.ShaderMaterial({
  uniforms: { warm: { value: WARM } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec3 vPos; varying vec3 vNormal; varying vec3 vTint; varying float vDepth;
    void main() {
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vPos = position * size; vNormal = normal; vTint = instanceColor; vDepth = size.z;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `uniform vec3 warm; varying vec3 vPos; varying vec3 vNormal; varying vec3 vTint; varying float vDepth;
    void main() {
      vec2 toStrip = vec2(-vPos.y, vDepth * 0.3 - vPos.z);   // up, forward, in meters
      float r = length(toStrip) + 0.02;
      float facing = abs(vNormal.x) > 0.5 ? 0.6 : max(dot(vNormal.yz, toStrip) / r, 0.0);
      float light = facing / (1.0 + pow(r / 0.34, 2.0));
      gl_FragColor = vec4(vTint * warm * light * (vNormal.z > 0.5 ? 0.95 : 0.8), 1.0);
      #include <colorspace_fragment>
    }`,
});

export class Viewer {
  constructor(container, { onCellClick, onAssembly = () => {} }) {
    this.container = container;
    this.onCellClick = onCellClick;
    this.onAssembly = onAssembly;  // (running) => void
    this.assembly = null;
    this.parts = [];
    this.materials = {};
    this.mode = "wood";
    this.doorT = 1;
    this.doorTarget = 1;
    this.clothes = false;
    this.structureKey = null;
    this.lighting = false;
    this.lightT = 0;           // 0 day, 1 night; the room and every strip follow it
    this.cellLight = new Map();  // "wall:cell" -> 0..1, kept across rebuilds so edits don't flicker
    this.cells = [];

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
    this.controls.enableDamping = !reduced();
    this.controls.maxPolarAngle = Math.PI * 0.55;
    const sky = new THREE.HemisphereLight(0xffffff, 0x8a7a66, DAY);
    this.scene.add(sky);
    const sun = new THREE.DirectionalLight(0xffffff, DAY);
    this.room = [sky, sun];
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
    this.fabric = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    this.itemGeo = { shirt: shirtGeometry(), towel: towelGeometry(), hook: hookGeometry(), space: spaceGeometry(), strip: new THREE.BoxGeometry(1, 1, 1) };
    this.stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.glowMat = glowMaterial();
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
      return [m.code, { body: new THREE.MeshStandardMaterial({ map, roughness: 0.75, userData: { tint: m.color } }),
                        dark: new THREE.MeshStandardMaterial({ color: m.edge, roughness: 0.85 }) }];
    }));
  }

  update(data, c, { selected = null, badCells = [], mode = this.mode, doorsOpen = true } = {}) {
    this._endAssembly();  // the parts it moves are about to be replaced
    this.data = data;
    this.mode = mode;
    this.doorTarget = doorsOpen ? 1 : 0;
    this._dispose();
    this.doors = [];
    this.hits = [];
    this.cells = [];
    this.parts = [];
    const mat = this.materials[data.material] || Object.values(this.materials)[0];
    data.walls.forEach((wall, wi) => this.root.add(this._wall(data, wall, wi, c, mat, selected, badCells)));
    this._dims(data);
    const key = `${data.category}:${data.walls.length}`;
    if (key !== this.structureKey) { this.structureKey = key; this.fit(); }
    this._animateDoors(false);  // place rebuilt doors at the current animation point
    this._stepLight(0);
    this._applyMode();
  }

  setDoors(open) { this.doorTarget = open ? 1 : 0; if (reduced()) this.doorT = this.doorTarget; }

  setClothes(show) { this.clothes = show; this._applyMode(); }

  /** Night view: the room dims and the strips light every cell that is open. */
  setLighting(on) { this.lighting = on; this._stepLight(0); this._applyMode(); }

  setMode(mode) { this._endAssembly(); this.mode = mode; this._stepLight(0); this._applyMode(); }

  /** Keyboard/button alternative to dragging (WCAG 2.5.7): turn the camera around the target. */
  rotate(deg) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  /** factor < 1 moves closer, > 1 moves away, within the controls' distance limits. */
  zoom(factor) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const d = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.copy(this.controls.target).add(offset.setLength(d));
    this.controls.update();
  }

  fit() {
    const box = this.assembly?.bounds ?? new THREE.Box3().setFromObject(this.root);  // while parts fly in, frame the finished cabinet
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

  /** Registers objects that the assembly animation brings in together, from `distance` meters away along one axis. */
  _part(kind, axis, distance, ...objs) { this.parts.push({ kind, axis, distance, objs }); }

  _wall(data, wall, wi, c, mat, selected, badCells) {
    const g = new THREE.Group();
    const W = M(wall.width), H = M(data.height), D = M(data.depth), p = M(c.panel);
    const W0 = M(data.walls[0].width);
    if (wi === 1) { g.rotation.y = Math.PI / 2; g.position.set(0, 0, D + W); }
    if (wi === 2) { g.rotation.y = -Math.PI / 2; g.position.set(W0, 0, D); }

    this._part("body", "y", -0.25, this._box(W, p, D, mat.body, W / 2, p / 2, D / 2, g));
    this._part("body", "z", -0.4, this._box(W, H, 0.006, mat.dark, W / 2, H / 2, 0.003, g));
    this._part("body", "x", -0.4, this._box(p, H, D, mat.body, p / 2, H / 2, D / 2, g));
    this._part("body", "x", 0.4, this._box(p, H, D, mat.body, W - p / 2, H / 2, D / 2, g));
    this._part("body", "y", 0.4, this._box(W, p, D, mat.body, W / 2, H - p / 2, D / 2, g));

    const cw = M(cellWidth(wall)), n = wall.cells.length, shirts = [], towels = [], strips = [], spaces = [], doors = [];
    wall.cells.forEach((cell, ci) => {
      const x0 = ci * cw + (ci === 0 ? p : p / 2), x1 = (ci + 1) * cw - (ci === n - 1 ? p : p / 2);
      const iw = x1 - x0, cx = (x0 + x1) / 2, top = H - p;
      if (ci) this._part("partition", "z", 0.6, this._box(p, H - 2 * p, D - 0.006, mat.body, ci * cw, H / 2, D / 2 + 0.003, g));
      let y = p;
      for (let d = 0; d < cell.drawers; d++) {
        const dh = M(c.drawer_height);
        this._part("drawer", "z", 0.5, this._box(iw - 0.004, dh - 0.006, p, mat.body, cx, y + dh / 2, D - p / 2 - 0.02, g),
          this._box(iw * 0.3, 0.012, 0.012, this.black, cx, y + dh * 0.75, D - 0.02 + 0.004, g));
        y += dh;
      }
      const shelfTop = hasRail(cell) ? top - M(c.hang_height) : top;
      const shelves = [], base = y;
      for (let s = 1; s <= cell.shelves; s++) {
        const sy = y + ((shelfTop - y) * s) / (cell.shelves + 1);
        this._part("shelf", "z", 0.5, this._box(iw, p, D - 0.04, mat.body, cx, sy, D / 2, g));
        shelves.push(sy);
      }
      const railY = top - 0.08;
      if (hasRail(cell)) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, iw, 16), this.metal);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(cx, railY, D / 2);
        rail.userData.solid = true;
        g.add(rail);
        this._part("shelf", "z", 0.5, rail);
      }
      const items = sampleItems({ iw, depth: D, panel: p, base, shelves, top, railY: hasRail(cell) ? railY : null, seed: wi * 3 + ci });
      const lit = { key: `${wi}:${ci}`, x0, x1, doors };
      this.cells.push(lit);
      const leds = lightStrips({ iw, depth: D, panel: p, base, floor: p, shelves, top });
      const under = (y) => leds.find((l) => l.top > y)?.top ?? top;  // the strip above an item
      shirts.push(...items.shirts.map((s) => ({ ...s, x: cx + s.x, railY, lit, drop: under(s.y) - s.y })));
      towels.push(...items.towels.map((t) => ({ ...t, x: cx + t.x, lit, drop: under(t.y + t.h) - t.y - t.h })));
      strips.push(...leds.map((l) => ({ x: cx, y: l.y, z: l.z, d: l.length, h: l.height, w: l.width, color: STRIP_COLOR, lit })));
      // 2 mm in front of the boards, so the faces never flicker against them.
      spaces.push(...leds.map((l) => ({ x: cx, y: l.top - 0.002, z: 0.008, d: iw - 0.004, h: l.top - l.bottom - 0.004, w: D - 0.03, color: mat.body.userData.tint, lit })));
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
    const decor = new THREE.Group();  // sample clothes stay apart from the cabinet's own parts
    decor.name = "sample-clothes";
    decor.userData.clothes = true;
    this._items(shirts, this.itemGeo.shirt, this.fabric, decor);
    this._items(shirts.map((s) => ({ x: s.x, y: s.railY, z: s.z, w: 1, h: 1, d: 1, turn: s.turn })), this.itemGeo.hook, this.metal, decor);
    this._items(towels.map((t) => ({ ...t, w: t.d, d: t.w })), this.itemGeo.towel, this.fabric, decor);
    g.add(decor);
    this._items(strips, this.itemGeo.strip, this.stripMat, g, true);
    this._items(spaces, this.itemGeo.space, this.glowMat, g, true);
    this._doors(data, wall, wi, c, mat, g, W, H, D, p, doors);
    return g;
  }

  /** One draw call for all items of a kind. d is the size along x (the rail), w the size along z (the depth). */
  _items(list, geometry, material, parent, light = false) {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, list.length), o = new THREE.Object3D(), color = new THREE.Color();
    list.forEach((it, i) => {
      o.position.set(it.x, it.y, it.z);
      o.rotation.y = it.turn || 0;
      o.scale.set(it.d, it.h, it.w);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      if (it.color) mesh.setColorAt(i, color.set(it.color));
    });
    mesh.userData.light = light;
    if (list[0].lit) mesh.userData.lit = list;
    parent.add(mesh);
  }

  /** covers collects a function per door that returns the [start, end] it hides right now, along the wall. */
  _doors(data, wall, wi, c, mat, g, W, H, D, p, covers) {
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
        this._part("door", "z", 0.5, pivot);
        this.doors.push((t) => { pivot.rotation.y = (leftHinge ? -1 : 1) * t * THREE.MathUtils.degToRad(100); });
        covers.push(() => { const w = cw * Math.max(0, Math.cos(pivot.rotation.y)); return leftHinge ? [i * cw, i * cw + w] : [(i + 1) * cw - w, (i + 1) * cw]; });
      }
    } else {
      const pw = W / count + 0.02;
      for (let i = 0; i < count; i++) {
        const front = i % 2 === 1, baseX = Math.min(Math.max(pw / 2, (i + 0.5) * (W / count)), W - pw / 2);
        const door = this._box(pw, H - 0.004, p, i === mirrorAt ? this.mirror : mat.body, baseX, H / 2, D + p * (front ? 1.7 : 0.5), g);
        door.userData.door = true;
        addHandle(door, (i % 2 ? -1 : 1) * (pw / 2 - 0.04));
        this._part("door", "z", 0.5, door);  // z only: opening moves it along x
        const shift = front ? -(W / count) : 0;
        this.doors.push((t) => { door.position.x = baseX + shift * t; });
        covers.push(() => [door.position.x - pw / 2, door.position.x + pw / 2]);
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
    this.dayColor = new THREE.Color(css(lines ? "--bg" : "--stage"));
    this.dayDim = new THREE.Color(css("--grt"));
    this._applyLight();
    this.grid.visible = lines;
    this.root.traverse((o) => {
      if (o.userData.edges) o.visible = lines;
      if (o.userData.clothes) o.visible = this.clothes && !lines && !this.assembly;  // the drawing view stays clean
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

  // ---------- night lighting ----------

  /** Moves the room and each cell towards its target. dt 0 only sets up the current state. Returns true if anything moved. */
  _stepLight(dt) {
    const lines = this.mode === "lines", jump = lines || reduced(), step = dt / FADE;
    const go = (from, to) => (jump ? to : from < to ? Math.min(to, from + step) : Math.max(to, from - step));
    const roomTo = this.lighting && !lines ? 1 : 0, before = this.lightT;
    if (before === roomTo && !roomTo && !dt) return false;
    this.lightT = go(before, roomTo);
    let moved = this.lightT !== before;
    if (this.lightT === 0) { this.cellLight.clear(); return moved; }  // next time every cell starts from its own door
    for (const cell of this.cells) {
      const to = openShare(cell.x0, cell.x1, cell.doors.map((f) => f())) > DOOR_SWITCH ? 1 : 0;
      const from = this.cellLight.get(cell.key) ?? to, next = go(from, to);
      if (next !== from) moved = true;
      this.cellLight.set(cell.key, next);
    }
    return moved;
  }

  /** Puts the current light level on screen: room lamps, background, strips, glow and clothes. */
  _applyLight() {
    const night = ease(this.lightT), show = this.lightT > 0 && !this.assembly;
    this.room.forEach((l) => { l.intensity = DAY + (NIGHT - DAY) * night; });
    this.scene.background = this.dayColor.clone().lerp(NIGHT_BG, night);
    this.dimMat.color.copy(this.dayDim).lerp(NIGHT_DIM, night);
    const color = new THREE.Color();
    this.root.traverse((o) => {
      const list = o.userData.lit;
      if (!list) return;
      if (o.userData.light) o.visible = show;
      if (o.userData.light && !show) return;
      list.forEach((it, i) => {
        const level = night * ease(this.cellLight.get(it.lit.key) ?? 0);
        color.set(it.color);
        if (o.material === this.stripMat) color.multiplyScalar(0.12 + 0.88 * level);
        else if (o.userData.light) color.multiplyScalar(level);
        else {  // clothes: brighten against the dim room, less the further they are below the strip
          const gain = (level * 3) / (1 + (it.drop / 0.5) ** 2);
          color.setRGB(color.r * (1 + gain * WARM.r), color.g * (1 + gain * WARM.g), color.b * (1 + gain * WARM.b));
        }
        o.setColorAt(i, color);
      });
      o.instanceColor.needsUpdate = true;
    });
  }

  // ---------- assembly animation ----------
  // Moves the cabinet's own meshes, so nothing is duplicated. Only a part that is fading in gets its own copy of the
  // material, since the cabinet's materials are shared.

  /** Plays "how it is built" from the start. False when it is already playing or there is nothing to show. */
  assemble() {
    if (this.assembly || this.mode === "lines" || !this.parts.length) return false;
    const plan = assemblyPlan(this.parts.map((p) => p.kind));
    const parts = this.parts.map((p, i) => ({ ...p, ...plan.parts[i], home: p.objs.map((o) => o.position[p.axis]), fades: null }));
    const extras = [...this.hits];  // cell highlights, outlines and measurements wait for the finished cabinet
    this.root.traverse((o) => { if (o.userData.always) extras.push(o); });
    this.assembly = { ...plan, parts, extras, t: 0, still: reduced(), bounds: new THREE.Box3().setFromObject(this.root) };
    extras.forEach((o) => { o.visible = false; });
    this._applyMode();
    this._stepAssembly(0);
    this.onAssembly(true);
    return true;
  }

  skipAssembly() { this._endAssembly(); }

  _stepAssembly(dt) {
    const a = this.assembly;
    a.t += dt;
    if (a.t >= a.total) return this._endAssembly();
    for (const p of a.parts) {
      const t = THREE.MathUtils.clamp((a.t - p.start) / p.duration, 0, 1), started = a.t >= p.start;
      p.objs.forEach((o, i) => {
        o.visible = started;
        if (!a.still) o.position[p.axis] = p.home[i] + p.distance * (1 - ease(t));  // reduced motion: appears in place
      });
      if (started && !a.still) this._fade(p, t / 0.6);
    }
  }

  _fade(part, opacity) {
    if (opacity >= 1) return this._endFade(part);
    if (!part.fades) {
      part.fades = [];
      part.objs.forEach((obj) => obj.traverse((o) => {
        if (!o.isMesh) return;
        part.fades.push([o, o.material]);
        o.material = o.material.clone();
        o.material.transparent = true;
      }));
    }
    part.fades.forEach(([o]) => { o.material.opacity = opacity; });
  }

  _endFade(part) {
    part.fades?.forEach(([o, own]) => { o.material.dispose(); o.material = own; });
    part.fades = null;
  }

  /** Puts every part in its exact place. Also the way to cancel: safe to call at any time. */
  _endAssembly() {
    const a = this.assembly;
    if (!a) return;
    this.assembly = null;
    a.parts.forEach((p) => {
      this._endFade(p);
      p.objs.forEach((o, i) => { o.visible = true; o.position[p.axis] = p.home[i]; });
    });
    a.extras.forEach((o) => { o.visible = true; });
    this._applyMode();
    this.onAssembly(false);
  }

  _dispose() {
    this.root.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();  // its geometry is shared and stays loaded
      else o.geometry?.dispose();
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
    if (instant || reduced()) this.doorT = this.doorTarget;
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
      if ((this.lighting || this.lightT > 0) && this._stepLight(dt)) this._applyLight();
      if (this.assembly) this._stepAssembly(dt);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
