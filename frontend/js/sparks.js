// The magic of task 22, drawn in code: gold sparks where a door or drawer was touched, and the star that lives in one drawer.
import * as THREE from "three";

function starTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d"), halo = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  halo.addColorStop(0, "rgba(255,214,120,.9)");
  halo.addColorStop(0.35, "rgba(245,180,60,.45)");
  halo.addColorStop(1, "rgba(245,180,60,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#fff3cf";
  g.strokeStyle = "#b8791a";  // an outline, so it also shows on a light background
  g.lineWidth = 1.5;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 5 : 20, a = (i * Math.PI) / 4;
    g.lineTo(32 + r * Math.sin(a), 32 - r * Math.cos(a));
  }
  g.closePath();
  g.fill();
  g.stroke();
  return new THREE.CanvasTexture(c);
}

let texture;
const star = () => (texture ??= starTexture());

/** Bursts of sparks that rise, fade and are gone within a second. */
export class Sparks {
  constructor() { this.group = new THREE.Group(); this.bursts = []; }

  burst(point, count = 26) {
    if (this.bursts.length >= 6) this._end(this.bursts[0]);
    const pos = new Float32Array(count * 3), dir = [];
    for (let i = 0; i < count; i++) {
      point.toArray(pos, i * 3);
      const a = Math.random() * Math.PI * 2, r = 0.15 + Math.random() * 0.5;
      dir.push([Math.cos(a) * r, 0.25 + Math.random() * 0.55, Math.sin(a) * r * 0.6 + 0.15]);
    }
    const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: star(), size: 0.09, transparent: true, depthWrite: false }));
    points.frustumCulled = false;
    this.group.add(points);
    this.bursts.push({ points, dir, age: 0 });
  }

  step(dt) {
    for (const b of [...this.bursts]) {
      b.age += dt;
      if (b.age >= 0.9) { this._end(b); continue; }
      const pos = b.points.geometry.attributes.position;
      b.dir.forEach((d, i) => pos.setXYZ(i, pos.getX(i) + d[0] * dt, pos.getY(i) + (d[1] - b.age * 0.9) * dt, pos.getZ(i) + d[2] * dt));
      pos.needsUpdate = true;
      b.points.material.opacity = 1 - (b.age / 0.9) ** 2;
    }
  }

  _end(b) {
    this.bursts = this.bursts.filter((x) => x !== b);
    this.group.remove(b.points);
    b.points.geometry.dispose();
    b.points.material.dispose();
  }
}

/** What the enchanted drawer holds: a warm light on its floor and stars above it. `open` is 0 to 1, `time` in seconds. */
export function buildWhisper(w, d) {
  const group = new THREE.Group();
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffc65c, transparent: true, opacity: 0.85, depthWrite: false }));
  glow.position.y = 0.004;
  group.add(glow);
  const stars = [[0, 0.16, 0.2], [-0.28, 0.1, 0.09], [0.3, 0.12, 0.1], [0.14, 0.22, 0.07], [-0.15, 0.24, 0.08]].map(([x, y, size], i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: star(), transparent: true, depthWrite: false }));
    s.position.set(x * w, y, (i % 2 ? 0.12 : -0.05) * d);
    group.add(s);
    return { s, y, size, i };
  });
  const own = [glow.material, ...stars.map(({ s }) => s.material)];
  return {
    group,
    pose(open, time) {
      stars.forEach(({ s, y, size, i }) => {
        s.position.y = y * open + Math.sin(time * 1.6 + i * 1.7) * 0.012;
        s.scale.setScalar(Math.max(0.001, size * open * (1 + Math.sin(time * 2.3 + i * 2) * 0.12)));
      });
    },
    dispose() { own.forEach((m) => m.dispose()); },
  };
}
