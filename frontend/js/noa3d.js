// Noa's 3D figure: a realistic animated woman with a porcelain robot shell, who walks to the wardrobe and points.
// Display only, never part of the order. Moved from feat/noa-presenter (Guy's branch), without the sample clothes.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

// Noa as a realistic animated woman: the "Michelle" character and the "Xbot" walk and idle clips from the three.js
// examples (both Mixamo rigs with the same bones). Until they load, or if they fail, the simple figure below stands in.
let rig = null;
export const noaReady = (() => {
  const load = (f) => new GLTFLoader().loadAsync(new URL(`../models/${f}`, import.meta.url).href);
  return Promise.all([load("Michelle.glb"), load("Xbot.glb")]).then(([body, moves]) => {
    const clip = (name) => bakeClip(body.scene, moves, name);
    const size = new THREE.Box3().setFromObject(body.scene).getSize(new THREE.Vector3());
    body.scene.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    rig = { scene: body.scene, scale: 1.65 / size.y, walk: clip("walk"), idle: clip("idle") };
  }).catch(() => {});
})();

const mat = (color, roughness = 0.95) => new THREE.MeshStandardMaterial({ color, roughness });
const PORCELAIN = new THREE.MeshPhysicalMaterial({ color: 0xece6de, roughness: 0.32, metalness: 0.1, clearcoat: 0.7, clearcoatRoughness: 0.25 });

function bakeClip(body, moves, name, fps = 30) {
  const src = moves.animations.find((a) => a.name === name), wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  const bones = [], from = {};
  body.traverse((o) => { if (o.isBone) bones.push(o); });  // parents come before their children
  moves.scene.traverse((o) => { if (o.isBone) from[o.name] = o; });
  body.updateMatrixWorld(true);
  moves.scene.updateMatrixWorld(true);
  const rest = new Map(bones.map((o) => [o, wq(o)])), parentRest = new Map(bones.map((o) => [o, wq(o.parent)]));
  const fromRestInv = Object.fromEntries(Object.entries(from).map(([n, o]) => [n, wq(o).invert()]));
  const mixer = new THREE.AnimationMixer(moves.scene), action = mixer.clipAction(src).play();
  const n = Math.max(2, Math.round(src.duration * fps) + 1), times = [], values = new Map(bones.map((o) => [o, []]));
  for (let i = 0; i < n; i++) {
    const t = (src.duration * i) / (n - 1), world = new Map();
    times.push(t);
    mixer.setTime(t);
    moves.scene.updateMatrixWorld(true);
    for (const o of bones) {
      const s = from[o.name], parent = world.get(o.parent) || parentRest.get(o);
      const w = s ? wq(s).multiply(fromRestInv[o.name]).multiply(rest.get(o)) : parent.clone().multiply(o.quaternion);
      world.set(o, w);
      values.get(o).push(...parent.clone().invert().multiply(w).toArray());
    }
  }
  action.stop();
  return new THREE.AnimationClip(name, src.duration, bones.map((o) => new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, values.get(o))));
}

export function makeNoa() {
  if (rig) {
    const fig = cloneSkinned(rig.scene);
    fig.scale.setScalar(rig.scale);
    const mixer = new THREE.AnimationMixer(fig);
    const walk = mixer.clipAction(rig.walk).play(), idle = mixer.clipAction(rig.idle).play();
    const arms = ["mixamorigLeftArm", "mixamorigRightArm"].map((n) => fig.getObjectByName(n));
    // Noa is half human, half robot: a porcelain shell and a glowing amber ring at the neck that pulses while she talks.
    fig.traverse((o) => { if (o.isSkinnedMesh) o.material = PORCELAIN; });
    const neck = fig.getObjectByName("mixamorigNeck"), head = fig.getObjectByName("mixamorigHead");
    const glow = new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff9a2e, emissiveIntensity: 1.2, roughness: 0.4 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.006, 8, 32), glow);
    ring.rotation.x = Math.PI / 2;
    if (neck) { fig.updateMatrixWorld(true); neck.add(ring); ring.scale.setScalar(1 / neck.getWorldScale(X).x); }
    fig.userData = { mixer, walk, idle, arms, head, glow, ring };
    return fig;
  }
  const skin = mat(0xc99b7a, 0.8), top = mat(0x2f5d50, 0.9), pants = mat(0x2b2f36), hair = mat(0x3a2418, 0.7);
  const fig = new THREE.Group();
  const part = (geo, m, [x, y, z], parent = fig, scale) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    if (scale) mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
  };
  const joint = (x, y) => { const j = new THREE.Group(); j.position.set(x, y, 0); fig.add(j); return j; };
  const legs = [-0.08, 0.08].map((x) => {
    const hip = joint(x, 0.86);
    part(new THREE.CapsuleGeometry(0.055, 0.68, 4, 10), pants, [0, -0.41, 0], hip);
    part(new THREE.BoxGeometry(0.1, 0.06, 0.2), mat(0x1b1b1b, 0.6), [0, -0.83, 0.04], hip);  // shoe
    return hip;
  });
  part(new THREE.CapsuleGeometry(0.15, 0.36, 4, 14), top, [0, 1.17, 0], fig, [1, 1, 0.62]);
  part(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 10), skin, [0, 1.43, 0]);
  part(new THREE.SphereGeometry(0.105, 18, 14), skin, [0, 1.55, 0.005]);
  part(new THREE.SphereGeometry(0.112, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, [0, 1.565, -0.01]);
  part(new THREE.CapsuleGeometry(0.04, 0.16, 4, 8), hair, [0, 1.47, -0.11]);  // ponytail
  const arms = [-0.2, 0.2].map((x) => {
    const shoulder = joint(x, 1.36);
    part(new THREE.CapsuleGeometry(0.042, 0.5, 4, 8), top, [0, -0.28, 0], shoulder);
    part(new THREE.SphereGeometry(0.045, 10, 8), skin, [0, -0.58, 0], shoulder);  // hand
    return shoulder;
  });
  fig.userData = { legs, arms };
  return fig;
}

/** Pose for one frame: walk swings legs and arms; reach (0 to 1) raises both arms toward a height in metres. */
const X = new THREE.Vector3(), Q = new THREE.Quaternion(), R = new THREE.Quaternion();
export function poseNoa(fig, { walk, phase, reach, height, t, talk = 0 }) {
  if (fig.userData.mixer) {
    const { mixer, arms, head, glow } = fig.userData;
    fig.userData.walk.setEffectiveWeight(walk);
    fig.userData.idle.setEffectiveWeight(1 - walk);
    if (Number.isFinite(t)) mixer.setTime(t);  // a function of time only: the same frame every time (also for video renders)
    // The model has no mouth to move, so speech shows as a pulsing neck light and small nods.
    const tt = Number.isFinite(t) ? t : 0;
    glow.emissiveIntensity = 1.2 + talk * (0.9 + 0.9 * Math.sin(tt * 11));
    if (head && talk) head.rotation.x += 0.05 * Math.sin(tt * 4.5);
    if (reach > 0) {
      // Raise both arms forward toward the item's height: turn each upper arm about her sideways axis, in its parent's space.
      fig.updateMatrixWorld(true);
      const up = THREE.MathUtils.clamp((height - 0.75) * 1.9, 0.6, 2.9) * reach;
      for (const a of arms) {
        X.set(1, 0, 0).applyQuaternion(fig.getWorldQuaternion(Q)).applyQuaternion(a.parent.getWorldQuaternion(R).invert());
        a.quaternion.premultiply(Q.setFromAxisAngle(X.normalize(), -up));
      }
    }
    return;
  }
  const { legs, arms } = fig.userData, swing = Math.sin(phase) * 0.5 * walk;
  legs[0].rotation.x = swing;
  legs[1].rotation.x = -swing;
  const up = THREE.MathUtils.clamp((height - 0.75) * 1.9, 0.6, 2.9);  // shoulder rotation that points the hands at that height
  arms.forEach((a, k) => {
    a.rotation.x = -up * reach + (k ? swing : -swing) * 0.6 * (1 - reach);
    a.rotation.z = (k ? -1 : 1) * 0.08;
  });
}

export function disposeTree(obj) {
  if (obj.userData.mixer) return obj.userData.mixer.stopAllAction();  // a clone shares its geometry with the loaded model
  obj.traverse((o) => o.geometry?.dispose());
}
