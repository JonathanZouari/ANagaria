// The enchanted hall around a visitor inside the closet: stone walls, arched night windows, a ceiling of stars,
// floating candles and a glowing wand. Original artwork drawn in code. Scenery only: never measured, clicked or exported.
import * as THREE from "three";

const SIZE = 14, HEIGHT = 5.5;  // metres

function canvasTexture(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function stones(g, width, height, row, block, base) {
  g.fillStyle = "#2a2521";
  g.fillRect(0, 0, width, height);
  for (let y = 0, r = 0; y < height; y += row, r++) {
    for (let x = -(r % 2) * (block / 2), i = 0; x < width; x += block, i++) {
      const shade = ((r * 31 + i * 17) % 13) - 6;
      g.fillStyle = `hsl(${base[0]} ${base[1]}% ${base[2] + shade}%)`;
      g.fillRect(x + 2, y + 2, block - 4, row - 4);
    }
  }
}

// One window, in wall pixels: a pointed arch from the sill up, filled with stars and lead bars.
function arch(g, cx, bottom, width, height) {
  const left = cx - width / 2, right = cx + width / 2, spring = bottom - height + width * 0.8;
  const outline = () => {
    g.beginPath();
    g.moveTo(left, bottom);
    g.lineTo(left, spring);
    g.quadraticCurveTo(left, bottom - height + width * 0.15, cx, bottom - height);
    g.quadraticCurveTo(right, bottom - height + width * 0.15, right, spring);
    g.lineTo(right, bottom);
    g.closePath();
  };
  outline();
  const sky = g.createLinearGradient(0, bottom - height, 0, bottom);
  sky.addColorStop(0, "#0b1230");
  sky.addColorStop(1, "#33477a");
  g.fillStyle = sky;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = "#fff3cf";
  for (let i = 0; i < 60; i++) {
    g.globalAlpha = 0.35 + (i % 5) * 0.13;
    g.fillRect(left + ((i * 73 + cx) % width), bottom - height + ((i * 151) % height), 2 + (i % 3 === 0), 2 + (i % 3 === 0));
  }
  g.globalAlpha = 1;
  g.strokeStyle = "#1b1612";
  g.lineWidth = 6;
  for (const x of [cx - width / 6, cx + width / 6]) g.strokeRect(x, bottom - height, 0, height);
  for (let y = bottom - 90; y > bottom - height; y -= 90) g.strokeRect(left, y, width, 0);
  g.restore();
  outline();
  g.strokeStyle = "#8d7a5e";
  g.lineWidth = 16;
  g.stroke();
}

function glowSprite() {
  return new THREE.SpriteMaterial({ map: canvasTexture(64, 64, (g) => {
    const light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, "rgba(255,196,96,0.8)");
    light.addColorStop(1, "rgba(255,196,96,0)");
    g.fillStyle = light;
    g.fillRect(0, 0, 64, 64);
  }), transparent: true, depthWrite: false });
}

/** { group, float(now) }: a square hall whose back wall stands right behind the main closet wall. */
export function buildHall() {
  const group = new THREE.Group();
  const plane = (w, h, map) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
  const stoneWall = canvasTexture(1792, 704, (g, w, h) => {
    stones(g, w, h, 46, 112, [30, 11, 25]);
    for (const x of [-5.2, -2.6, 0, 2.6, 5.2]) arch(g, w / 2 + x * 128, h - 110, 160, x === 0 ? 540 : 470);
  });
  const middle = SIZE / 2 - 0.7;
  for (const [x, z, turn] of [[0, -0.7, 0], [0, SIZE - 0.7, Math.PI], [-SIZE / 2, middle, Math.PI / 2], [SIZE / 2, middle, -Math.PI / 2]]) {
    const wall = plane(SIZE, HEIGHT, stoneWall);  // one-sided, so the camera can fly in from outside
    wall.position.set(x, HEIGHT / 2 - 0.02, z);
    wall.rotation.y = turn;
    group.add(wall);
  }
  const floor = plane(SIZE, SIZE, canvasTexture(1024, 1024, (g, w, h) => stones(g, w, h, 64, 64, [28, 10, 30])));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.012, middle);
  const sky = plane(SIZE, SIZE, canvasTexture(1024, 1024, (g, w, h) => {
    const night = g.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.7);
    night.addColorStop(0, "#2a3a6e");
    night.addColorStop(1, "#090e24");
    g.fillStyle = night;
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff3cf";
    for (let i = 0; i < 420; i++) {
      g.globalAlpha = 0.3 + (i % 7) * 0.1;
      g.fillRect((i * 397) % w, (i * 613 + i * i) % h, 1 + (i % 3), 1 + (i % 3));
    }
  }));
  sky.rotation.x = Math.PI / 2;
  sky.position.set(0, HEIGHT - 0.03, middle);
  group.add(floor, sky);

  const wax = new THREE.MeshBasicMaterial({ color: 0xf1e6c8 }), flame = new THREE.MeshBasicMaterial({ color: 0xffc15a }), halo = glowSprite();
  const stick = new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), drop = new THREE.SphereGeometry(0.018, 8, 8);
  const candles = Array.from({ length: 44 }, (_, i) => {
    const candle = new THREE.Group();
    const fire = new THREE.Mesh(drop, flame), glow = new THREE.Sprite(halo);
    fire.position.y = glow.position.y = 0.11;
    fire.scale.y = 1.8;
    glow.scale.setScalar(0.3);
    candle.add(new THREE.Mesh(stick, wax), fire, glow);
    const height = 3 + ((i * 7) % 10) * 0.16;  // above the tallest closet (2.8 m)
    candle.position.set(-4.4 + ((i * 17) % 44) * 0.2, height, -0.4 + ((i * 29) % 44) * 0.16);
    candle.userData = { height, phase: i * 1.7 };
    group.add(candle);
    return candle;
  });
  group.visible = false;
  return { group, float: (now) => candles.forEach((c) => { c.position.y = c.userData.height + Math.sin(now * 0.0011 + c.userData.phase) * 0.06; }) };
}

/** { group, place(camera), twinkle(now) }: a wand in the visitor's hand. Its parent is the camera, and it draws over the closet. */
export function buildWand() {
  const group = new THREE.Group(), over = { transparent: true, depthTest: false };
  const part = (geo, color, y) => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...over }));
    mesh.position.y = y;
    mesh.renderOrder = 10;
    group.add(mesh);
  };
  part(new THREE.CylinderGeometry(0.0022, 0.0055, 0.24, 10), 0x4a2c1a, 0.12);
  part(new THREE.CylinderGeometry(0.0075, 0.0065, 0.07, 10), 0x2f1a0f, -0.01);
  part(new THREE.CylinderGeometry(0.0082, 0.0082, 0.006, 10), 0xc9a24b, 0.027);
  const tip = new THREE.Sprite(Object.assign(glowSprite(), { depthTest: false }));
  tip.position.y = 0.245;
  tip.scale.setScalar(0.07);
  tip.renderOrder = 11;
  const light = new THREE.PointLight(0xffd08a, 0.5, 3.5);
  light.position.y = 0.25;
  const spots = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: 14 }, (_, i) =>
    [Math.cos(i * 2.4) * (0.008 + i * 0.0016), 0.245 + ((i * 5) % 9 - 4) * 0.005, Math.sin(i * 2.4) * (0.008 + i * 0.0016)]).flat(), 3));
  const sparks = new THREE.Points(spots, new THREE.PointsMaterial({ color: 0xffe2a0, size: 2.5, sizeAttenuation: false, ...over }));
  sparks.renderOrder = 12;
  group.add(tip, light, sparks);
  group.rotation.set(-0.5, 0, 0.35);
  group.visible = false;
  return {
    group,
    /** Bottom right corner, whatever the shape of the window. */
    place(camera) {
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * 0.5;
      group.position.set(half * camera.aspect * 0.72, -half * 0.92, -0.5);
    },
    twinkle(now) { sparks.rotation.y = now * 0.0008; tip.scale.setScalar(0.07 + Math.sin(now * 0.004) * 0.006); },
  };
}
