// Finds a hand in camera frames, off the main thread, so loading and detection never freeze the page.
// A classic worker on purpose: this version of the library loads its WebAssembly with importScripts().
//
// The version is pinned on purpose. From 1.0.0 the library reports usage metrics to Google, which needs the customer's
// consent: do not upgrade without handling that. The CPU is used because the GPU takes about 9 seconds to start.
const LIB = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
let detector = null;

async function load() {
  const { FilesetResolver, HandLandmarker } = await import(`${LIB}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
  detector = await HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate: "CPU" }, runningMode: "VIDEO", numHands: 1 });
}

// In: { type: "load" } or { type: "frame", bitmap }. Out: "ready", { type: "hand", hand: landmarks | null } or "error".
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      if (!detector) await load();
      return self.postMessage({ type: "ready" });
    }
    const { landmarks } = detector.detectForVideo(data.bitmap, performance.now());
    data.bitmap.close();
    self.postMessage({ type: "hand", hand: landmarks[0] || null });
  } catch (err) {
    self.postMessage({ type: "error", message: String(err?.message || err) });
  }
};
