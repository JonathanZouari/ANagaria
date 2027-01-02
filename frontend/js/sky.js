// The magical sky of "a day in ten seconds" (task 20): a sun and a moon on an arc above the closet, stars, and candles that
// light one after another in the dark. Original artwork drawn in code. Scenery only: never measured, clicked or exported.
import * as THREE from "three";
import { candleAt, moonArc, sunArc } from "./daylight.js";

const CANDLES = 14;

function sprite(size, paint) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  paint(c.getContext("2d"));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}

function glow(g, color, inner) {
  const light = g.createRadialGradient(64, 64, inner, 64, 64, 64);
  light.addColorStop(0, `rgba(${color},.75)`);
  light.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = light;
  g.fillRect(0, 0, 128, 128);
}

function sunSprite() {
  return sprite(0.62, (g) => {
    glow(g, "255,190,80", 18);
    g.translate(64, 64);
    g.fillStyle = "#e8a92f";
    for (let i = 0; i < 12; i++) {  // engraved rays, long and short in turn
      g.rotate(Math.PI / 6);
      g.beginPath();
      g.moveTo(-5, -26);
      g.lineTo(0, i % 2 ? -38 : -46);
      g.lineTo(5, -26);
      g.fill();
    }
    g.beginPath();
    g.arc(0, 0, 24, 0, Math.PI * 2);
    g.fillStyle = "#ffcf5c";
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = "#b9791a";
    g.stroke();
  });
}

function moonSprite() {
  return sprite(0.56, (g) => {
    glow(g, "190,205,255", 16);
    g.beginPath();
    g.arc(64, 64, 26, Math.PI * 0.5, Math.PI * 1.5);
    g.quadraticCurveTo(48, 64, 64, 90);
    g.fillStyle = "#f4efd9";
    g.fill();
  });
}

function starField() {
  const at = [];
  for (let i = 0; i < 420; i++) {  // all around the closet and the camera, mostly above
    const turn = i * 0.5698403 * Math.PI * 2, up = -0.45 + 1.4 * ((i * 0.7548777) % 1), r = 30 * Math.sqrt(1 - up * up);
    at.push(Math.cos(turn) * r, up * 30, Math.sin(turn) * r);
  }
  const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff3cf, size: 2.2, sizeAttenuation: false, transparent: true, depthWrite: false }));
}

function candle() {
  const group = new THREE.Group();
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), new THREE.MeshBasicMaterial({ color: 0xf1e6c8, transparent: true }));
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffc15a, transparent: true }));
  const halo = sprite(0.34, (g) => glow(g, "255,196,96", 0));
  flame.position.y = halo.position.y = 0.11;
  flame.scale.y = 1.8;
  group.add(wax, flame, halo);
  return { group, wax, flame, halo };
}

/** { group, place(width, height, depth), show(hour), float(now) } */
export function buildSky() {
  const group = new THREE.Group(), sun = sunSprite(), moon = moonSprite(), stars = starField();
  const candles = Array.from({ length: CANDLES }, candle);
  group.add(sun, moon, stars, ...candles.map((c) => c.group));
  group.visible = false;
  let size = { w: 2, h: 2.4, d: 0.6 };
  const onArc = (s, at) => {
    s.visible = at !== null;
    if (at === null) return;
    const a = at * (Math.PI / 2);
    s.position.set(size.w / 2 - Math.sin(a) * (size.w / 2 + 0.75), size.h + 0.05 + Math.cos(a) * 0.65, size.d / 2);
    s.material.opacity = Math.min(1, (1 - Math.abs(at)) * 8);  // fades in and out at the ends of the arc
  };
  return {
    group,
    place(w, h, d) {
      size = { w, h, d };
      candles.forEach((c, i) => {  // above the closet, never in front of it
        c.y = h + 0.3 + ((i * 7) % 10) * 0.05;
        c.group.position.set(-0.6 + ((i * 5) % CANDLES) * ((w + 1.2) / (CANDLES - 1)), c.y, ((i * 3) % 7) * (d / 7) - 0.1);
      });
    },
    show(hour, night) {
      onArc(sun, sunArc(hour));
      onArc(moon, moonArc(hour));
      stars.visible = night > 0;
      stars.material.opacity = night;
      candles.forEach((c, i) => {
        const lit = candleAt(hour, i, CANDLES);
        c.group.visible = night > 0;
        c.wax.material.opacity = night;
        c.flame.material.opacity = c.halo.material.opacity = lit;
      });
    },
    float(now) { candles.forEach((c, i) => { c.group.position.y = c.y + Math.sin(now * 0.0011 + i * 1.7) * 0.04; }); },
  };
}
