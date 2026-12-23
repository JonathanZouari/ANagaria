// Interactive 3D wardrobe (D06/FR-06). Geometry is rebuilt from the configuration state only.
// Visualization, not a manufacturing drawing.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { frontImage, FRONTS } from "./fronts.js";
import { cellWidth, doorCount, hasRail } from "./geometry.js";

const M = (mm) => mm / 1000;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
// The device setting or the site's "stop animations" preference (js/prefs.js) turns motion off.
export const stillPreferred = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-calm");
const REDUCED = stillPreferred;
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

// Door picture: the pixels shift by a guide image (tools/fronts/build.py): R depth, G sway, B drifting light.
// uAmount fades all motion in and out, so at 0 the picture is exactly the original.
const ART_VERTEX = `varying vec2 vUv; varying vec3 vN;
void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const ART_FRAGMENT = `uniform sampler2D uMap, uGuide; uniform float uTime, uAmount; uniform vec2 uPointer; varying vec2 vUv; varying vec3 vN;
void main() {
  vec3 g = texture2D(uGuide, vUv).rgb;
  vec2 depth = uPointer * (g.r - 0.45) * vec2(0.022, 0.014);
  vec2 sway = vec2(sin(vUv.y * 13.0 + uTime * 1.7), cos(vUv.x * 11.0 + uTime * 1.3)) * g.g * 0.0065;
  vec2 drift = vec2(sin(uTime * 0.45), 0.0) * g.b * 0.012;
  vec3 color = texture2D(uMap, clamp(vUv - (depth + sway + drift) * uAmount, 0.0, 1.0)).rgb;
  color *= 1.0 + g.b * uAmount * 0.09 * sin(vUv.x * 6.0 + vUv.y * 3.0 - uTime * 0.8);
  color *= 0.8 + 0.2 * abs(normalize(vN).z);
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;
const ART_TOUCH_MS = 6000;  // how long a tap keeps the picture moving
const ART_INSET = 0.02;     // margin that the motion may reveal without running off the picture

export class Viewer {
  constructor(container, { onCellClick, onArtError = () => {} }) {
    this.onArtError = onArtError;
    this.art = { cache: {}, meshes: [], playing: false, hover: false, until: 0, amount: 0, time: 0, aim: new THREE.Vector2() };
    this.container = container;
    this.onCellClick = onCellClick;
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
    this.data = data;
    this.mode = mode;
    this.doorTarget = doorsOpen ? 1 : 0;
    this._dispose();
    this.doors = [];
    this.hits = [];
    this.art.meshes = [];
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

  /** true: the door picture keeps moving; false: it moves only while a door is hovered or was just tapped. */
  setArtPlaying(on) {
    if (this.art.playing && !on) { this.art.until = 0; this.art.hover = false; }
    this.art.playing = on;
  }

  /** Material of a door picture, loaded once. Stays hidden (plain door) until both files arrive. */
  _artMaterial(code) {
    const { cache } = this.art;
    if (cache[code]) return cache[code];
    const material = new THREE.ShaderMaterial({ vertexShader: ART_VERTEX, fragmentShader: ART_FRAGMENT, uniforms: {
      uMap: { value: null }, uGuide: { value: null }, uTime: { value: 0 }, uAmount: { value: 0 }, uPointer: { value: new THREE.Vector2() } } });
    cache[code] = material;
    const loader = new THREE.TextureLoader();
    Promise.all([loader.loadAsync(frontImage(code)), loader.loadAsync(frontImage(code, "guide"))]).then(([map, guide]) => {
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      material.uniforms.uMap.value = map;
      material.uniforms.uGuide.value = guide;
      material.userData.aspect = map.image.width / map.image.height;
      this._layoutArt();
    }).catch(() => { delete cache[code]; this.onArtError(); });
    return material;
  }

  /** Puts the slice of the picture that belongs to one door on its outer face. x: door centre along the wall (metres). */
  _addArt(data, door, w, h, p, x, W, H) {
    if (!data.front || !FRONTS[data.front]) return;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this._artMaterial(data.front));
    mesh.position.z = p / 2 + 0.001;
    mesh.visible = false;
    mesh.userData.art = { from: (x - w / 2) / W, to: (x + w / 2) / W, aspect: W / H, focus: FRONTS[data.front].focus };
    door.add(mesh);
    this.art.meshes.push(mesh);
  }

  /** Crops the picture to the wall's proportions ("cover") and gives every door its part. */
  _layoutArt() {
    for (const mesh of this.art.meshes) {
      const picture = mesh.material.userData.aspect;
      mesh.visible = !!picture && this.mode !== "lines";
      if (!picture) continue;
      const { from, to, aspect, focus } = mesh.userData.art, room = 1 - 2 * ART_INSET;
      const sx = Math.min(1, aspect / picture) * room, sy = Math.min(1, picture / aspect) * room;
      const x0 = ART_INSET + (room - sx) * focus[0], y0 = ART_INSET + (room - sy) * (1 - focus[1]);
      const uv = mesh.geometry.attributes.uv, u = (t) => x0 + sx * t;
      [[from, 1], [to, 1], [from, 0], [to, 0]].forEach(([t, v], i) => uv.setXY(i, u(t), y0 + sy * v));
      uv.needsUpdate = true;
    }
  }

  _tickArt(now, dt) {
    const a = this.art, showing = a.meshes.some((m) => m.visible);
    const on = showing && !REDUCED() && (a.playing || a.hover || now < a.until);
    a.amount = REDUCED() || !showing ? 0 : THREE.MathUtils.clamp(a.amount + (on ? dt : -dt) / 0.6, 0, 1);
    this.container.dataset.art = on ? "moving" : "still";
    if (!showing) return;
    a.time += a.amount > 0 ? dt : 0;
    const u = a.meshes[0].material.uniforms;
    u.uTime.value = a.time;
    u.uAmount.value = ease(a.amount);
    // Without a pointer on the door, the viewpoint wanders slowly by itself.
    if (!a.hover) a.aim.set(Math.sin(a.time * 0.7), Math.cos(a.time * 0.5) * 0.6);
    u.uPointer.value.lerp(a.aim, Math.min(1, dt * 5));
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
      for (let s = 1; s <= cell.shelves; s++) {
        const sy = y + ((shelfTop - y) * s) / (cell.shelves + 1);
        this._box(iw, p, D - 0.04, mat.body, cx, sy, D / 2, g);
      }
      if (hasRail(cell)) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, iw, 16), this.metal);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(cx, top - 0.08, D / 2);
        rail.userData.solid = true;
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
        this._addArt(data, door, cw - 0.003, H - 0.004, p, (i + 0.5) * cw, W, H);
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
        this._addArt(data, door, pw, H - 0.004, p, baseX, W, H);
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
    this._layoutArt();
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
    const aim = (e) => {
      const r = el.getBoundingClientRect();
      v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, this.camera);
    };
    // The picture under the pointer, unless something in front of it (an open door, a side panel) hides it.
    const artHit = () => {
      if (!this.art.meshes.some((m) => m.visible)) return null;
      const first = ray.intersectObjects(this.root.children, true).find((h) => h.object.isMesh && (h.object.userData.solid || h.object.userData.art));
      return first?.object.userData.art ? first : null;
    };
    const point = (hit) => { const { from, to } = hit.object.userData.art, g = hit.object.geometry.parameters, p = hit.object.worldToLocal(hit.point.clone());
      this.art.aim.set((from + (to - from) * (p.x / g.width + 0.5)) * 2 - 1, (p.y / g.height) * 2); };
    el.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;  // touch uses taps, below
      aim(e);
      const hit = artHit();
      this.art.hover = !!hit;
      if (hit) point(hit);
    });
    el.addEventListener("pointerleave", () => { this.art.hover = false; });
    el.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      aim(e);
      if (artHit()) { this.art.until = performance.now() + ART_TOUCH_MS; return; }  // a tap on a picture wakes it, not the cell behind it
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
      this._tickArt(now, Math.min(dt, 0.1));
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
