// The promo video, drawn from the time HyperFrames asks for. Nothing here reads a clock, so every render is identical.
import * as THREE from "three";

const root = document.querySelector("#root"), canvas = document.querySelector("#scene");
const W = +root.dataset.width, H = +root.dataset.height;
const { smoothstep, lerp, clamp } = THREE.MathUtils;
const ramp = (t, a, b) => smoothstep(t, a, b);           // 0 before a, 1 after b
const pulse = (t, a, b, fade = 0.35) => ramp(t, a, a + fade) * (1 - ramp(t, b - fade, b));

// When each picture is chosen (its card leaves the shelf) and covers the doors.
const PICTURES = [
  { code: "great-wave", pick: 2.9, glow: 0x9db7c9 },
  { code: "hero-nova", pick: 5.6, glow: 0xffa640 },
  { code: "eiffel", pick: 8.6, glow: 0xffe0a8 },
];
const FLY = 0.75, REVEAL = 0.8, LEAVE = [11.6, 12.9];

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0a08);
const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 60);

function wood(base, dark, repeatX = 1, repeatY = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d");
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = dark;
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 1024, bend = (rnd() - 0.5) * 34;
    g.globalAlpha = 0.04 + rnd() * 0.13; g.lineWidth = 0.6 + rnd() * 3;
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + bend, 340, x - bend, 680, x + bend * 0.4, 1024); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeatX, repeatY);
  return tex;
}

const oak = new THREE.MeshStandardMaterial({ map: wood("#b98a57", "#6d4520"), roughness: 0.62 });
const black = new THREE.MeshStandardMaterial({ color: 0x14110f, roughness: 0.45, metalness: 0.4 });
const box = (w, h, d, material, x, y, z, parent = scene) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

// Room
box(16, 7, 0.1, new THREE.MeshStandardMaterial({ color: 0x6a5a4b, roughness: 0.95 }), 0, 3.5, -0.05);
box(16, 0.14, 0.03, new THREE.MeshStandardMaterial({ color: 0x40352c, roughness: 0.8 }), 0, 0.07, 0.015);
box(16, 0.1, 12, new THREE.MeshStandardMaterial({ map: wood("#5a3f2a", "#22150b", 9, 3), roughness: 0.78 }), 0, -0.05, 6);
const rug = new THREE.Mesh(new THREE.CircleGeometry(1.55, 72), new THREE.MeshStandardMaterial({ color: 0x3a2f27, roughness: 1 }));
rug.rotation.x = -Math.PI / 2; rug.scale.y = 0.55; rug.position.set(0.1, 0.004, 1.75); rug.receiveShadow = true;
scene.add(rug);

// Wardrobe: 240 x 240 x 60 cm, three doors, like the default design in the site
const SIZE = 2.4, DEPTH = 0.6, FACE = DEPTH + 0.022;
box(SIZE, SIZE, DEPTH, oak, 0, SIZE / 2, DEPTH / 2);
const DOOR = SIZE / 3;
for (let i = 0; i < 3; i++) {
  const x = (i - 1) * DOOR;
  box(DOOR - 0.008, SIZE - 0.012, 0.02, oak, x, SIZE / 2, DEPTH + 0.011);
  box(0.016, 0.34, 0.022, black, x + (i === 1 ? -1 : 1) * (DOOR / 2 - 0.055), SIZE / 2, FACE + 0.014);
}

// Pictures. The motion is the one in frontend/js/viewer3d.js (guide: R depth, G sway, B drifting light);
// uReveal uncovers the picture across the doors, with a bright edge.
const VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FRAGMENT = `uniform sampler2D uMap, uGuide; uniform float uTime, uAmount, uReveal, uLight, uOpacity, uDoors; uniform vec2 uCrop; varying vec2 vUv;
void main() {
  vec2 p = 0.5 + (vUv - 0.5) * uCrop * 0.95;
  vec3 g = texture2D(uGuide, p).rgb;
  vec2 depth = vec2(sin(uTime * 0.9), cos(uTime * 0.6) * 0.6) * (g.r - 0.45) * vec2(0.026, 0.016);
  vec2 sway = vec2(sin(p.y * 13.0 + uTime * 1.9), cos(p.x * 11.0 + uTime * 1.5)) * g.g * 0.0085;
  vec2 drift = vec2(sin(uTime * 0.6), 0.0) * g.b * 0.014;
  vec3 color = texture2D(uMap, p - (depth + sway + drift) * uAmount).rgb;
  color *= 1.0 + g.b * uAmount * 0.1 * sin(p.x * 6.0 + p.y * 3.0 - uTime);
  float edge = vUv.x + 0.05 * sin(vUv.y * 7.0 + uTime * 2.0), front = uReveal * 1.3 - 0.12;
  float shown = 1.0 - smoothstep(front - 0.05, front, edge);
  color += vec3(1.0, 0.82, 0.55) * exp(-pow((edge - front) * 16.0, 2.0)) * step(0.001, uReveal) * step(uReveal, 0.999);
  float seam = uDoors > 0.5 ? smoothstep(0.0, 0.0022, abs(fract(vUv.x * 3.0 + 0.5) - 0.5) / 3.0) : 1.0;
  color *= uLight * mix(0.25, 1.0, seam) * (0.86 + 0.14 * smoothstep(0.0, 0.5, vUv.y));
  gl_FragColor = vec4(color, shown * uOpacity);
  #include <colorspace_fragment>
}`;
const pictureMaterial = (doors) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, uniforms: {
  uMap: { value: null }, uGuide: { value: null }, uCrop: { value: new THREE.Vector2(1, 1) }, uDoors: { value: doors ? 1 : 0 },
  uTime: { value: 0 }, uAmount: { value: 0 }, uReveal: { value: 1 }, uLight: { value: 1 }, uOpacity: { value: 1 } } });

const CARD = 0.66;
const shelf = (i) => new THREE.Vector3(-2.02, 2.05 - i * 0.82, 0.75);
PICTURES.forEach((p, i) => {
  p.front = new THREE.Mesh(new THREE.PlaneGeometry(SIZE - 0.012, SIZE - 0.016), pictureMaterial(true));
  p.front.position.set(0, SIZE / 2, FACE + 0.002 + i * 0.0015);
  p.front.renderOrder = 1 + i;
  p.card = new THREE.Group();
  p.rim = new THREE.Mesh(new THREE.PlaneGeometry(CARD + 0.035, CARD + 0.035), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false }));
  p.face = new THREE.Mesh(new THREE.PlaneGeometry(CARD, CARD), pictureMaterial(false));
  p.face.position.z = 0.004;
  p.rim.renderOrder = 10; p.face.renderOrder = 11;
  p.card.add(p.rim, p.face);
  scene.add(p.front, p.card);
});

// Light
const ambient = new THREE.HemisphereLight(0xffe2c0, 0x2a1c12, 0);
const spot = new THREE.SpotLight(0xffd9a8, 0, 14, 0.46, 0.75, 1.4);
spot.position.set(1.1, 5.6, 4.6); spot.target.position.set(0, 1.05, 0.3);
spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.02; spot.shadow.radius = 6;
const glow = new THREE.PointLight(0xffffff, 0, 5, 1.6);
glow.position.set(0, 0.9, 1.7);
const fill = new THREE.DirectionalLight(0xffc894, 0);  // from the left, so the side of the wardrobe is not black
fill.position.set(-5, 2.5, 3);
scene.add(ambient, fill, spot, spot.target, glow);

const caps = [...document.querySelectorAll(".cap")], end = document.querySelector("#end"), future = document.querySelector("#future");
const from = new THREE.Vector3(), aim = new THREE.Vector3(), edgeAt = new THREE.Vector3(-SIZE / 2 + 0.02, SIZE / 2, FACE + 0.02), warm = new THREE.Color();

function renderAt(t) {
  const lit = ramp(t, 0.1, 1.9), away = ramp(t, 11.4, 15), leave = ramp(t, ...LEAVE), dim = 1 - 0.9 * ramp(t, 12.2, 13.4);
  ambient.intensity = 0.05 + 0.38 * lit * dim;
  spot.intensity = 95 * lit * dim;
  fill.intensity = 0.55 * lit * dim;

  PICTURES.forEach((p, i) => {
    const u = p.front.material.uniforms, land = p.pick + FLY, covered = PICTURES[i + 1] ? PICTURES[i + 1].pick + FLY + REVEAL : 99;
    u.uTime.value = t;
    u.uReveal.value = ramp(t, land - 0.15, land + REVEAL);
    u.uAmount.value = ramp(t, land, land + 1);
    u.uOpacity.value = 1 - leave;
    p.front.visible = t > land - 0.15 && t < covered && leave < 1;

    // Card: waits in its place, lifts when chosen, flies to the edge of the doors and narrows into the line of light that uncovers the picture.
    const fly = ramp(t, p.pick, land), lift = ramp(t, p.pick - 0.45, p.pick - 0.1), home = shelf(i);
    const show = ramp(t, 1.0 + i * 0.16, 1.5 + i * 0.16) * (1 - ramp(t, 11.2, 11.7));
    p.card.position.copy(home).lerp(edgeAt, fly);
    p.card.position.z += Math.sin(fly * Math.PI) * 0.35 + lift * (1 - fly) * 0.12;
    p.card.position.y += (1 - show) * -0.08;
    const thin = ramp(fly, 0.35, 1), big = lerp(1 + lift * 0.1, SIZE / CARD * 0.98, fly);
    p.card.scale.set(lerp(big, 0.03, thin), big, 1);
    const seen = show * (1 - ramp(t, land - 0.08, land + 0.08));
    p.face.material.uniforms.uOpacity.value = seen;
    p.face.material.uniforms.uLight.value = lerp(0.62, 1, lift);
    p.rim.material.opacity = seen * lerp(0.22, 1, lift);
    p.card.visible = seen > 0;
  });

  const now = PICTURES.filter((p) => t > p.pick + FLY);
  glow.intensity = 2.6 * (now.length ? ramp(t, now.at(-1).pick + FLY, now.at(-1).pick + FLY + REVEAL) : 0) * (1 - leave);
  if (now.length) glow.color.copy(warm.set(now.at(-1).glow));

  // Slow camera: closer while pictures change, away at the end.
  const push = ramp(t, 0, 11.4);
  from.set(lerp(-1.3, 0.35, push), 1.6, lerp(8.3, 7.1, push) + away * 1.9);
  aim.set(lerp(-0.42, 0, ramp(t, 11.2, 13)), 1.12, 0.3);
  camera.position.copy(from); camera.lookAt(aim);

  caps.forEach((el) => { const a = +el.dataset.from, b = +el.dataset.to; el.style.opacity = pulse(t, a, b); el.style.transform = `translateY(${(1 - ramp(t, a, a + 0.5)) * 26}px)`; });
  future.style.opacity = 0.92 * ramp(t, 1.0, 1.5);
  end.style.opacity = ramp(t, 12.7, 13.5);
  end.style.transform = `scale(${lerp(0.97, 1.02, clamp((t - 12.7) / 2.3, 0, 1))})`;
  renderer.render(scene, camera);
}

// HyperFrames waits for a timeline under the composition's name. Ours has no tweens: hf-seek, below, draws every frame.
let at = 0;
const clock = (t) => (t === undefined ? at : (at = t, window.__timelines.promo));
(window.__timelines ??= {}).promo = { duration: () => +root.dataset.duration, totalDuration: () => +root.dataset.duration, time: clock, totalTime: clock, seek: clock,
  pause: () => window.__timelines.promo, play: () => window.__timelines.promo, paused: () => true, getChildren: () => [] };

let time = window.__hfThreeTime ?? 0;
window.addEventListener("hf-seek", (e) => { time = Number(e.detail?.time) || 0; renderAt(time); });
const loader = new THREE.TextureLoader();
await Promise.all(PICTURES.flatMap((p) => ["", "-guide"].map(async (kind) => {
  const tex = await loader.loadAsync(`img/${p.code}${kind}.webp`);
  tex.anisotropy = 8;
  if (!kind) tex.colorSpace = THREE.SRGBColorSpace;
  const { width: w, height: h } = tex.image;
  for (const m of [p.front.material, p.face.material]) {
    m.uniforms[kind ? "uGuide" : "uMap"].value = tex;
    m.uniforms.uCrop.value.set(Math.min(1, h / w), Math.min(1, w / h));
  }
})));
renderAt(window.__hfThreeTime ?? time);
