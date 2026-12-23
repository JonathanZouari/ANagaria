// Scroll story + free exploration of the wardrobe. The scroll position (or the slider, while exploring) drives
// the clip that Blender baked into models/wardrobe.glb; see tools/wardrobe-model.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { announce, ltr } from "./ui.js";
import { partName } from "./assembly-parts.js";

const FPS = 24, LAST = 400, PLAY_SECONDS = 4;  // TASKS.md, task 4: 2 to 4 seconds, and a skip button
// One entry for each <section>: the clip frames it plays, and the camera at its end.
export const CHAPTERS = [
  { frames: [0, 25], dist: 6.4, turn: 24 },
  { frames: [25, 112], dist: 6.8, turn: 12 },
  { frames: [112, 200], dist: 10.6, turn: 32 },
  { frames: [200, 282], dist: 10, turn: 26 },
  { frames: [282, 350], dist: 9.2, turn: 14 },
  { frames: [350, LAST], dist: 6.4, turn: 24 },
];
const START = { dist: 6.4, turn: 30 };
// What the wardrobe looks like up to each frame, for the slider and for screen readers.
const STATES = [
  [25, "הארון סגור ומורכב"], [74, "הדלתות נפתחות"], [115, "הדלתות פתוחות והמגירות יוצאות"], [189, "הארון מתפרק לחלקים"],
  [212, "הארון מפורק ל-41 חלקים"], [282, "הגוף מורכב: בסיס, דפנות, מחיצות, גב ולוח עליון"],
  [349, "המדפים, המוטות והמגירות נכנסים למקום"], [394, "הדלתות והידיות מתחברות"], [LAST, "הארון מורכב ומחובר לקיר"],
];
const STOPS = [75, 110, 200, 282, 349, LAST];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => t * t * (3 - 2 * t);
const $ = (id) => document.getElementById(id);

/** Scroll state → { frame, dist, turn }. `tops` are the sections' offsets, `end` the last scroll position. */
export function storyAt(scroll, tops, end) {
  let i = tops.length - 1;
  while (i > 0 && scroll < tops[i]) i--;
  const stop = i + 1 < tops.length ? tops[i + 1] : end;
  const t = clamp01((scroll - tops[i]) / Math.max(1, stop - tops[i]));
  const chapter = CHAPTERS[i], before = CHAPTERS[i - 1] || START;
  return { frame: lerp(...chapter.frames, t), dist: lerp(before.dist, chapter.dist, t), turn: lerp(before.turn, chapter.turn, t) };
}

/** The inverse of storyAt: where to scroll so that the page shows this frame. */
export function scrollFor(frame, tops, end) {
  const i = Math.max(0, CHAPTERS.findIndex((c) => frame <= c.frames[1]));
  const [from, to] = CHAPTERS[i].frames, stop = i + 1 < tops.length ? tops[i + 1] : end;
  return lerp(tops[i], stop, clamp01((frame - from) / (to - from)));
}

/** How far the wardrobe stands from the wall: it moves out to come apart, and back in when it is ready. */
export function fromWall(frame) {
  const out = clamp01((frame - 112) / 60), back = clamp01((frame - 366) / 14);
  return lerp(0.02, 0.87, smooth(out) - smooth(back));
}

export async function startStory() {
  const story = $("story"), stage = $("stage"), status = $("status"), tools = $("tools"), enter = $("explore"), bar = $("explore-bar");
  const sections = [...story.querySelectorAll("section")], cards = [...story.querySelectorAll(".story-card")];
  let renderer, gltf, room;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    const loader = new GLTFLoader();
    [gltf, room] = await Promise.all([
      loader.loadAsync("models/wardrobe.glb"),
      // The bedroom is only a backdrop: without it the wardrobe stands on a plain stage.
      // assembly.html?room=off shows that plain stage on purpose, to compare the two.
      new URLSearchParams(location.search).get("room") === "off" ? null
        : loader.loadAsync("models/room.glb").catch((err) => { console.warn("Bedroom backdrop unavailable:", err); return null; }),
    ]);
  } catch (err) {
    console.error("Scroll story unavailable:", err);
    status.textContent = "אי אפשר להציג כאן את הארון בתלת-ממד. ההסבר על שלבי הבנייה מופיע בהמשך הדף.";
    return;
  }
  status.textContent = "";
  const canvas = renderer.domElement;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;  // redrawn only when a part moves, not when the camera does
  canvas.setAttribute("aria-hidden", "true");  // the same information is in the text below the story
  stage.append(canvas);

  // ---------- scene ----------
  const scene = new THREE.Scene(), body = gltf.scene;
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight(0xfff1dd, 2);
  sun.position.set(-3, 6, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.01;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5, near: 0.5, far: 18 });
  scene.add(sun, body);
  const parts = [];
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.geometry.computeBoundingBox();
    parts.push({ mesh: o, material: o.material, center: o.geometry.boundingBox.getCenter(new THREE.Vector3()) });
  });
  const fadeWalls = room ? addRoom(scene, room.scene) : addFloor(scene);
  const relight = lighting(scene, sun, room?.scene);

  const mixer = new THREE.AnimationMixer(body), clip = gltf.animations[0];
  mixer.clipAction(clip).play();
  let posed = -1;
  function pose(frame) {
    if (frame === posed) return;
    posed = frame;
    renderer.shadowMap.needsUpdate = true;
    mixer.setTime(Math.min(frame / FPS, clip.duration - 1e-3));
    body.position.z = room ? fromWall(frame) : 0;
    body.updateMatrixWorld(true);
  }

  // Dashed lines from every part to the place it belongs in, like an assembly drawing.
  pose(0);
  const offset = body.position.clone();
  for (const p of parts) p.home = p.mesh.localToWorld(p.center.clone()).sub(offset);
  const trails = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xc8955a, dashSize: 0.04, gapSize: 0.03, transparent: true }));
  trails.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(parts.length * 6), 3));
  trails.frustumCulled = false;
  scene.add(trails);
  const v = new THREE.Vector3();
  function drawTrails() {
    const at = trails.geometry.attributes.position;
    let far = 0;
    parts.forEach((p, i) => {
      const home = v.copy(p.home).add(body.position);
      at.setXYZ(i * 2, home.x, home.y, home.z);
      const now = p.mesh.localToWorld(v.copy(p.center));
      at.setXYZ(i * 2 + 1, now.x, now.y, now.z);
      far = Math.max(far, now.distanceTo(p.home));
    });
    at.needsUpdate = true;
    trails.computeLineDistances();
    trails.material.opacity = 0.85 * clamp01((state.frame - 125) / 45) * clamp01((396 - state.frame) / 30);
    trails.visible = !state.part && trails.material.opacity > 0.01 && far > 0.05;
  }

  // ---------- camera ----------
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 80);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enabled: false, enableDamping: true, dampingFactor: 0.08, minDistance: 0.7, maxDistance: 26,
                            maxPolarAngle: 1.55, zoomToCursor: true, maxTargetRadius: 3, rotateSpeed: 0.8 });
  controls.cursor.set(0, 1.1, 0.8);
  canvas.style.touchAction = "auto";  // the page scrolls by touch until the reader chooses to explore
  const HOME = new THREE.Vector3(0, 1.1, 0.4);
  const state = { frame: 0, goal: 0, exploring: false, playing: 0, shift: 1, fly: null, part: null, xray: false };
  const calm = () => document.documentElement.classList.contains("a11y-calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = () => matchMedia("(max-width: 760px)").matches;
  // Real screen pixels, so that the reader's text size (body zoom) does not shift the story.
  const measure = () => {
    const r = story.getBoundingClientRect();
    return { base: r.top + scrollY, tops: sections.map((s) => s.getBoundingClientRect().top - r.top), end: r.height - innerHeight };
  };

  function scrollCamera({ dist, turn }, small) {
    // Room for the text card: beside the wardrobe on wide screens, under it on phones.
    const w = stage.clientWidth, h = stage.clientHeight, free = small ? w / (h * 0.62) : (w - 420) / h;
    const d = dist * Math.max(1, 1.15 / free) * (small ? 1.42 : 1), a = THREE.MathUtils.degToRad(turn);
    return new THREE.Vector3(HOME.x + d * Math.sin(a), HOME.y + d * 0.16, HOME.z + d * Math.cos(a));
  }

  /** Moves the camera smoothly to a position and target. */
  function fly(to, target, seconds = 0.8) {
    state.fly = { from: camera.position.clone(), to, aim: controls.target.clone(), target, t: 0, seconds: calm() ? 0.001 : seconds };
    wake();
  }

  /** Swings around the target by these angles (radians), or moves closer by a factor. */
  function nudge(turn, tilt, zoom = 1) {
    const s = new THREE.Spherical().setFromVector3((state.fly?.to ?? camera.position).clone().sub(state.fly?.target ?? controls.target));
    s.theta += turn;
    s.phi = Math.min(controls.maxPolarAngle, Math.max(0.15, s.phi + tilt));
    s.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, s.radius * zoom));
    const target = (state.fly?.target ?? controls.target).clone();
    fly(new THREE.Vector3().setFromSpherical(s).add(target), target, 0.45);
  }

  // ---------- drawing ----------
  // On a computer that falls under 30 frames a second, the picture is less sharp while it moves
  // and fully sharp again when it rests (PRD, section 13).
  const SHARPNESS = [1, 0.75, 0.55];
  let slow = 0, level = 0, moving = false;
  function sharpen() {
    const ratio = Math.min(devicePixelRatio, 2) * (moving ? SHARPNESS[level] : 1);
    if (Math.abs(ratio - renderer.getPixelRatio()) > 0.01) renderer.setPixelRatio(ratio);
  }
  function resize() {
    sharpen();
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    wake();
  }

  function draw(dt) {
    const w = stage.clientWidth, h = stage.clientHeight, small = narrow();
    let busy = false;
    if (state.exploring) {
      if (state.playing) {
        state.goal += state.playing * dt * LAST / PLAY_SECONDS;
        if (state.goal >= LAST) { play(0); announce(STATES.at(-1)[1]); }
        state.goal = Math.min(LAST, Math.max(0, state.goal));
        state.frame = state.goal;
        busy = true;
      }
    } else {
      const { base, tops, end } = measure(), now = storyAt(scrollY - base, tops, end);
      state.goal = now.frame;
      camera.position.copy(scrollCamera(now, small));
      controls.target.copy(HOME);
      // On phones a card on its way out would cross the wardrobe, so it fades first.
      for (const card of cards) card.style.opacity = small && !card.contains(document.activeElement) ? clamp01((card.getBoundingClientRect().bottom / innerHeight - 0.6) / 0.2) : 1;
      bar.hidden = scrollY - base > end + 40;
    }
    // Follow the scroll or the slider with a little weight, unless motion should stay calm.
    const gap = state.goal - state.frame;
    state.frame = calm() || Math.abs(gap) < 0.3 ? state.goal : state.frame + gap * (1 - Math.exp(-dt * 11));
    if (state.frame !== state.goal) busy = true;
    pose(state.frame);
    drawTrails();

    if (state.fly) {
      const f = state.fly;
      f.t = Math.min(1, f.t + dt / f.seconds);
      const k = smooth(f.t);
      if (!state.exploring) { f.to.copy(camera.position); f.target.copy(HOME); }  // flying back to the scroll view
      controls.target.lerpVectors(f.aim, f.target, k);
      // Around the target, not through the wardrobe.
      const a = new THREE.Spherical().setFromVector3(v.copy(f.from).sub(f.aim)), b = new THREE.Spherical().setFromVector3(v.copy(f.to).sub(f.target));
      const turn = Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta));
      camera.position.setFromSpherical(new THREE.Spherical(lerp(a.radius, b.radius, k), lerp(a.phi, b.phi, k), a.theta + turn * k)).add(controls.target);
      if (f.t === 1) state.fly = null; else busy = true;
    }
    if (state.exploring && !state.fly) busy = controls.update(dt) || controls.autoRotate || busy;
    camera.lookAt(controls.target);

    const shift = state.exploring ? 0 : 1;
    state.shift = calm() || Math.abs(shift - state.shift) < 0.005 ? shift : lerp(state.shift, shift, 1 - Math.exp(-dt * 7));
    if (state.shift !== shift) busy = true;
    camera.aspect = w / h;
    camera.setViewOffset(w, h, (small ? 0 : 190) * state.shift, h * (small ? lerp(0.13, 0.19, state.shift) : lerp(0.07, 0, state.shift)), w, h);
    fadeWalls(camera.position, controls.target);
    renderer.render(scene, camera);

    if (state.exploring) syncSlider();
    stage.dataset.frame = Math.round(state.frame);  // for the e2e test
    stage.dataset.scroll = scrollY;
    stage.dataset.turn = Math.round(THREE.MathUtils.radToDeg(Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z)));
    stage.dataset.distance = camera.position.distanceTo(controls.target).toFixed(2);
    return busy;
  }

  // Draws only while something changes.
  let queued = false, last = 0;
  function wake() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(tick);
  }
  function tick(time) {
    const gap = time - last;
    last = time;
    queued = false;
    const steady = gap < 400;  // a long gap means the page was at rest
    if (steady && moving && gap > 34 && level < SHARPNESS.length - 1 && ++slow > 10) { level++; slow = 0; }
    sharpen();
    const busy = draw(steady ? Math.min(gap / 1000, 0.1) : 1 / 60);
    if (busy || (moving && level)) wake();  // one more, sharp frame when the motion ends
    moving = busy;
  }

  // ---------- exploring ----------
  const slider = $("t-step"), playBtn = $("t-play"), autoBtn = $("t-auto"), xrayBtn = $("t-xray"), picker = $("t-part"), info = $("part-info");
  const stateLine = $("t-state");
  function syncSlider() {
    slider.value = Math.round(state.frame);
    slider.style.setProperty("--done", `${state.frame / LAST * 100}%`);
    const text = STATES.find(([to]) => state.frame <= to)[1];
    if (stateLine.textContent === text) return;
    stateLine.textContent = text;
    slider.setAttribute("aria-valuetext", text);
    if (document.activeElement !== slider && !state.playing) announce(text);  // the slider reads its own value
  }
  function play(direction) {
    state.playing = direction;
    playBtn.textContent = calm() ? "לשלב הבא" : direction ? "עצירה" : "ניגון";
    playBtn.classList.toggle("on", !!direction);
    wake();
  }
  function setExploring(on) {
    if (on === state.exploring) return;
    const { base, tops, end } = measure();
    if (on) {
      scrollTo({ top: Math.min(base + end, Math.max(base, scrollY)), behavior: "instant" });
      state.goal = state.frame;  // freeze exactly here
    } else {
      play(0);
      controls.autoRotate = false;
      autoBtn.setAttribute("aria-pressed", "false");
      choose(null);
      setXray(false);
    }
    state.exploring = controls.enabled = on;
    canvas.style.touchAction = on ? "none" : "auto";
    document.documentElement.classList.toggle("exploring", on);
    // Everything outside the stage and its controls is out of view, so Tab must not go there.
    for (const el of [...sections, ...document.querySelectorAll(".skip, .site-head, .site-foot, .describe")]) el.inert = on;
    stage.tabIndex = on ? 0 : -1;
    tools.hidden = !on;
    bar.hidden = on;
    if (on) {
      soften();
      syncSlider();
      playBtn.focus({ preventScroll: true });
      announce(`${stateLine.textContent}. אפשר לסובב, להתקרב ולבחור חלק. Escape חוזר לגלילה.`);
    } else {
      scrollTo({ top: base + scrollFor(state.goal, tops, end), behavior: "instant" });
      state.fly = { from: camera.position.clone(), to: new THREE.Vector3(), aim: controls.target.clone(), target: HOME.clone(), t: 0, seconds: calm() ? 0.001 : 0.8 };
      enter.focus({ preventScroll: true });
    }
    wake();
  }

  // One part at a time: the others turn to glass, and the camera goes to it.
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb5ac, transparent: true, opacity: 0.13, roughness: 0.4, depthWrite: false });
  function dress() {
    for (const p of parts) {
      const clear = state.part ? p !== state.part : state.xray && /^(door|side|top|back|drawer_front)/.test(p.mesh.name);
      p.mesh.material = clear ? glass : p.material;
      p.mesh.castShadow = !clear;
    }
    renderer.shadowMap.needsUpdate = true;
    wake();
  }
  function setXray(on) {
    state.xray = on;
    xrayBtn.setAttribute("aria-pressed", String(on));
    dress();
  }
  function choose(part, approach = true) {
    if (part && !state.exploring) return;
    state.part = part;
    picker.value = part ? part.mesh.name : "";
    info.hidden = !part;
    dress();
    if (!part) return;
    play(0);
    const size = part.mesh.geometry.boundingBox.getSize(v), mm = [size.x, size.y, size.z].map((m) => Math.round(m * 1000)).sort((a, b) => b - a);
    const name = partName(part.mesh.name);
    $("part-name").textContent = name;
    $("part-size").textContent = `${ltr(mm.join(" × "))} מ״מ`;
    announce(`${name}, ${mm.join(" על ")} מילימטר`);
    if (approach) {
      const reach = size.length(), target = part.mesh.localToWorld(part.center.clone());
      const away = camera.position.clone().sub(controls.target).normalize().multiplyScalar(Math.max(1.6, reach * (narrow() ? 3.6 : 2.3)));
      away.y = Math.max(away.y, 0.25);
      fly(target.clone().add(away), target, 0.9);
    }
  }
  for (const p of [...parts].sort((a, b) => partName(a.mesh.name).localeCompare(partName(b.mesh.name), "he", { numeric: true }))) picker.add(new Option(partName(p.mesh.name), p.mesh.name));

  enter.addEventListener("click", () => {
    setExploring(true);
    // Step back far enough to see the wardrobe come apart.
    const away = camera.position.clone().sub(HOME), wide = scrollCamera({ dist: 11, turn: 0 }, narrow()).distanceTo(HOME);
    if (away.length() < wide * 0.95) fly(away.setLength(wide).add(HOME), HOME.clone());
  });
  $("t-exit").addEventListener("click", () => setExploring(false));
  playBtn.addEventListener("click", () => {
    if (state.playing) return play(0);
    if (state.frame >= LAST) state.goal = state.frame = 0;
    else if (calm()) state.goal = STOPS.find((f) => f > state.frame + 1) ?? LAST;  // no motion: from stage to stage
    if (calm()) return wake();
    play(1);
  });
  $("t-skip").addEventListener("click", () => { play(0); state.goal = state.frame = LAST; wake(); });
  slider.addEventListener("input", () => { play(0); state.goal = Number(slider.value); wake(); });
  // Turning and zooming change only the picture, so screen readers hear the new view.
  const sayView = () => {
    const to = (state.fly?.to ?? camera.position).clone().sub(state.fly?.target ?? controls.target);
    const side = ["מהחזית", "מהחזית ומימין", "מצד ימין", "מאחור ומימין", "מאחור", "מאחור ומשמאל", "מצד שמאל", "מהחזית ומשמאל"][(Math.round(Math.atan2(to.x, to.z) / (Math.PI / 4)) + 8) % 8];
    announce(`מבט ${side}, ממרחק ${to.length().toFixed(1)} מטר`);
  };
  const look = (...how) => { nudge(...how); sayView(); };
  $("t-in").addEventListener("click", () => look(0, 0, 0.75));
  $("t-out").addEventListener("click", () => look(0, 0, 1.33));
  $("t-right").addEventListener("click", () => look(Math.PI / 6, 0));
  $("t-left").addEventListener("click", () => look(-Math.PI / 6, 0));
  /** Follows "stop animations" and the device's reduced motion: no gliding and no automatic turning. */
  function soften() {
    const still = calm();
    controls.enableDamping = !still;
    autoBtn.hidden = still;
    if (still && controls.autoRotate) autoBtn.click();
    play(still ? 0 : state.playing);
  }
  autoBtn.addEventListener("click", () => {
    controls.autoRotate = !controls.autoRotate;
    controls.autoRotateSpeed = 3;
    autoBtn.setAttribute("aria-pressed", String(controls.autoRotate));
    wake();
  });
  xrayBtn.addEventListener("click", () => setXray(!state.xray));
  const reset = () => { choose(null); setXray(false); fly(scrollCamera(START, narrow()).sub(HOME).multiplyScalar(state.goal > 115 && state.goal < 370 ? 1.75 : 1.3).add(HOME), HOME.clone()); sayView(); };
  $("t-reset").addEventListener("click", reset);
  $("part-close").addEventListener("click", () => { choose(null); picker.focus(); });
  picker.addEventListener("change", () => choose(parts.find((p) => p.mesh.name === picker.value) || null));
  addEventListener("keydown", (e) => {
    if (!state.exploring || document.querySelector(".modal-back")) return;
    if (e.key === "Escape") return state.part ? choose(null) : setExploring(false);
    if (e.target !== stage) return;  // single keys work only while the 3D view has the focus (WCAG 2.1.4)
    const step = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
    if (step) { e.preventDefault(); look(...step); } else if (e.key === "+" || e.key === "=") look(0, 0, 0.8); else if (e.key === "-") look(0, 0, 1.25); else if (e.key === "0") reset();
  });

  // Dragging the wardrobe with a mouse starts exploring by itself; a click while exploring picks a part.
  let press = null;
  canvas.addEventListener("pointerdown", (e) => { press = { x: e.clientX, y: e.clientY, moved: false }; state.fly = state.exploring ? null : state.fly; });
  canvas.addEventListener("pointermove", (e) => {
    if (!press || !e.buttons) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
    press.moved = true;
    if (!state.exploring && e.pointerType === "mouse") {
      setExploring(true);
      // Hand the drag over to the orbit controls (a move event has no button of its own).
      canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: e.pointerId, pointerType: e.pointerType, clientX: e.clientX, clientY: e.clientY, button: 0, buttons: 1 }));
      press.moved = true;
    }
  });
  const ray = new THREE.Raycaster();
  canvas.addEventListener("pointerup", (e) => {
    const tap = press && !press.moved;
    press = null;
    if (!tap || !state.exploring) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
    const hits = ray.intersectObjects(parts.map((p) => p.mesh), false);
    const hit = hits.find((x) => x.object.material !== glass) || hits[0];
    choose(hit ? parts.find((p) => p.mesh === hit.object) : null);
  });
  controls.addEventListener("change", wake);
  controls.addEventListener("start", () => { if (controls.autoRotate) autoBtn.click(); });

  new ResizeObserver(resize).observe(stage);
  addEventListener("scroll", wake, { passive: true });
  const dark = matchMedia("(prefers-color-scheme: dark)");
  dark.addEventListener("change", () => { relight(); wake(); });
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", soften);
  new MutationObserver(() => { relight(); soften(); wake(); }).observe(document.documentElement, { attributeFilter: ["class", "data-size"] });
  resize();
  bar.hidden = false;
  stage.dataset.room = String(!!room);
  stage.dataset.ready = "true";
}

function addFloor(scene) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  return () => {};
}

/** Adds the bedroom. Returns a function that fades each wall while it stands between the camera and the wardrobe. */
function addRoom(scene, room) {
  room.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true;
    o.castShadow = !/^(wall|floor|sky|shade)/.test(o.name) && !["sky", "shade"].includes(o.material.name);
  });
  const outward = { side_back: [0, -1], side_left: [-1, 0], side_right: [1, 0], side_front: [0, 1] };
  const walls = Object.entries(outward).map(([name, [x, z]]) => {
    const node = room.getObjectByName(name), materials = new Map();
    node.traverse((o) => {
      if (!o.isMesh) return;
      if (!materials.has(o.material)) materials.set(o.material, o.material.name === "sky" ? o.material : o.material.clone());
      o.material = materials.get(o.material);
    });
    return { node, x, z, materials: [...materials.values()] };
  });
  scene.add(room);
  return (from, target) => {
    const dx = from.x - target.x, dz = from.z - target.z, far = Math.hypot(dx, dz, from.y - target.y) || 1;
    for (const w of walls) {
      const open = 1 - clamp01(((dx * w.x + dz * w.z) / far - 0.02) / 0.14);
      w.node.visible = open > 0.01;
      for (const m of w.materials) {
        if (m.transparent !== open < 1) { m.transparent = open < 1; m.needsUpdate = true; }
        m.opacity = open;
      }
    }
  };
}

/** Daylight in light mode, an evening with the lamp on in dark mode. */
function lighting(scene, sun, room) {
  const found = {};
  room?.traverse((o) => { if (o.isMesh) found[o.material.name] = o.material; });
  const lamp = new THREE.PointLight(0xffc27a, 0, 7, 1.6);
  lamp.position.set(1.78, 0.95, 0.42);
  scene.add(lamp);
  const apply = () => {
    const night = matchMedia("(prefers-color-scheme: dark)").matches;
    scene.background = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue("--stage").trim() || "#eee9e0");
    scene.environmentIntensity = room && night ? 0.22 : 0.6;
    sun.intensity = room && night ? 0.75 : 2;
    sun.color.set(room && night ? 0xc9d6ff : 0xfff1dd);
    lamp.intensity = room && night ? 5 : 0;
    lamp.visible = lamp.intensity > 0;
    if (!room) return;
    found.sky.color.set(night ? 0x1b2740 : 0xdcebf5);
    found.sky.emissive.set(night ? 0x1b2740 : 0xdcebf5);
    found.shade.emissiveIntensity = night ? 1.6 : 0.35;
  };
  apply();
  return apply;
}
