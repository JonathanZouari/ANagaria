// "Noa points" (task 25): lights one cell with a golden glow and sparks, and frames it with the camera.
// Display only: it reads the built 3D model and never touches the design.
import * as THREE from "three";

const GOLD = 0xe0a52b, SPARKS = 46, GLIDE_MS = 900;
// The same test as in viewer3d.js: the device setting, or "stop animations" in the site's accessibility menu.
const REDUCED = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-calm");
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

/** A four-pointed star, drawn in code. */
function sparkTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, "#fffbe8");
  grad.addColorStop(0.35, "#ffd25e");
  grad.addColorStop(1, "rgba(224,165,43,0)");
  g.fillStyle = grad;
  g.beginPath();
  [[32, 0], [39, 25], [64, 32], [39, 39], [32, 64], [25, 39], [0, 32], [25, 25]].forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x, y));
  g.fill();
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Spotlight {
  constructor(scene, camera, controls) {
    this.camera = camera;
    this.controls = controls;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.texture = sparkTexture();
    this.target = null;  // { wall, cell }, zero-based
    this.hidden = [];    // objects hidden so the cell can be seen
    this.glide = null;
  }

  /** Point at a cell of the current model. Returns false when the model has no such cell. */
  show(target, viewer) {
    this.clear();
    this.target = target;
    if (!this.place(viewer)) return false;
    this._aim(viewer);
    return true;
  }

  clear() {
    this.target = this.glide = null;
    this._remove();
  }

  /** The customer took over the camera. */
  release() { this.glide = null; }

  _remove() {
    this.hidden.forEach((o) => { o.visible = true; });
    this.hidden = [];
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.group.clear();
    this.sparks = this.glow = null;
  }

  _hit(viewer) {
    return (viewer.hits || []).find((h) => h.userData.cell.wall === this.target.wall && h.userData.cell.cell === this.target.cell);
  }

  /** (Re)draw the glow around the target. Called again after every rebuild of the model. */
  place(viewer) {
    this._remove();
    if (!this.target) return false;
    const hit = this._hit(viewer);
    if (!hit) { this.target = this.glide = null; return false; }
    hit.updateWorldMatrix(true, false);
    const { width: w, height: h, depth: d } = hit.geometry.parameters;
    const frame = new THREE.Group();
    hit.matrixWorld.decompose(frame.position, frame.quaternion, frame.scale);

    const box = new THREE.BoxGeometry(w - 0.006, h - 0.006, d - 0.006);
    this.glow = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.16, depthWrite: false }));
    frame.add(this.glow);
    // A solid golden frame around the opening: one-pixel lines disappear against the wood.
    const BAR = 0.028, front = d / 2 + 0.008;
    [[w, BAR, 0, h / 2], [w, BAR, 0, -h / 2], [BAR, h, -w / 2, 0], [BAR, h, w / 2, 0]].forEach(([bw, bh, x, y]) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.01), new THREE.MeshBasicMaterial({ color: GOLD }));
      bar.position.set(x, y, front);
      frame.add(bar);
    });
    const light = new THREE.PointLight(0xffca6a, 0.9, Math.max(w, h));
    light.position.set(0, h / 4, d / 2);
    frame.add(light);

    // Sparks run along the edge of the cell's opening.
    const points = new Float32Array(SPARKS * 3), around = 2 * (w + h);
    for (let i = 0; i < SPARKS; i++) {
      let s = (i / SPARKS) * around, x, y;
      if (s < w) [x, y] = [s - w / 2, h / 2];
      else if ((s -= w) < h) [x, y] = [w / 2, h / 2 - s];
      else if ((s -= h) < w) [x, y] = [w / 2 - s, -h / 2];
      else [x, y] = [-w / 2, -h / 2 + s - w];
      points.set([x + Math.sin(i * 12.9) * 0.018, y + Math.sin(i * 78.2) * 0.018, d / 2 + 0.015], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
    this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({ map: this.texture, size: 0.17, transparent: true, depthWrite: false }));
    frame.add(this.sparks);
    this.group.add(frame);

    // Doors cover the cell when closed and stand in front of it when open, so this wall's doors step aside while pointing.
    this._hide(viewer.parts.filter((p) => p.kind === "doors" && p.wall === this.target.wall).flatMap((p) => p.objs));
    this._hide(this._blockers(viewer, hit));
    return true;
  }

  _hide(objects) {
    objects.filter((o) => o.visible).forEach((o) => { o.visible = false; this.hidden.push(o); });
  }

  _pose(hit) {
    hit.updateWorldMatrix(true, false);
    const { width: w, height: h, depth: d } = hit.geometry.parameters;
    const center = hit.getWorldPosition(new THREE.Vector3()), turn = hit.getWorldQuaternion(new THREE.Quaternion());
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const distance = Math.max(h / 2 / tan, w / 2 / (tan * this.camera.aspect)) * 1.22 + d / 2;
    const direction = new THREE.Vector3(0.14, 0.1, 1).normalize().applyQuaternion(turn);
    const target = center.clone().setY(center.y + h * 0.07);  // leaves room for the buttons over the top of the view
    return { target, position: target.clone().addScaledVector(direction, distance) };
  }

  /** In a walk-in closet another wall can stand between the camera and the cell. */
  _blockers(viewer, hit) {
    const { width: w, height: h, depth: d } = hit.geometry.parameters;
    const eye = this._pose(hit).position, ray = new THREE.Ray(), at = new THREE.Vector3();
    const points = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, y]) => hit.localToWorld(new THREE.Vector3((x * w) / 2.2, (y * h) / 2.2, d / 2)));
    return viewer.data.walls.map((_, i) => viewer.root.children[i]).filter((wall, i) => {
      if (i === this.target.wall) return false;
      const box = new THREE.Box3().setFromObject(wall);
      return points.some((p) => {
        ray.set(eye, p.clone().sub(eye).normalize());
        return ray.intersectBox(box, at) && eye.distanceTo(at) < eye.distanceTo(p) - 0.02;
      });
    });
  }

  _aim(viewer) {
    const to = this._pose(this._hit(viewer));
    const from = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    this.glide = { from, to, start: performance.now() };
    if (REDUCED()) this.tick(this.glide.start + GLIDE_MS);
  }

  tick(now) {
    if (this.glide) {
      const { from, to, start } = this.glide, k = ease(Math.min(1, Math.max(0, now - start) / GLIDE_MS));
      this.camera.position.lerpVectors(from.position, to.position, k);
      this.controls.target.lerpVectors(from.target, to.target, k);
      if (k === 1) this.glide = null;
    }
    if (!this.sparks || REDUCED()) return;
    this.sparks.material.size = 0.16 + 0.05 * Math.sin(now / 170);
    this.glow.material.opacity = 0.14 + 0.06 * Math.sin(now / 420);
  }
}
