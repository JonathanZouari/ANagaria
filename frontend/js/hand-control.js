// "שליטה בידיים": moves the 3D view and opens the doors and drawers with hand movements. Display only, the design never changes.
// start() turns the camera on, so call it only after the customer agreed (hand-consent.js).
// Frames go to a worker in this browser. None is sent or stored, and the camera is on only while the switch is on.
import { createGestures } from "./gestures.js";

const TEXT = {
  asking: "מחכים לאישור של הדפדפן…",
  loading: "טוענים את זיהוי הידיים…",
  search: "הרימו יד מול המצלמה",
  none: "הצביעו כדי לסובב",
  point: "מסובבים",
  zoom: "מקרבים ומרחיקים",
  open: "יד פתוחה",
  fist: "אגרוף",
};
const ERRORS = {
  NotAllowedError: "הדפדפן חוסם את המצלמה. אפשר לאשר אותה בהגדרות האתר ולנסות שוב.",
  NotFoundError: "לא נמצאה מצלמה במכשיר.",
  NotReadableError: "המצלמה תפוסה בתוכנה אחרת. סגרו אותה ונסו שוב.",
};
const NO_CAMERA = "הדפדפן לא מאפשר מצלמה בדף הזה.";
const NO_LIBRARY = "לא הצלחנו לטעון את זיהוי הידיים. בדקו את החיבור לאינטרנט ונסו שוב.";
const FAILED = "לא הצלחנו להפעיל את השליטה בידיים.";
const GLIDE = 70;  // ms: spreads each detection over the drawn frames, because the camera is slower than the screen

/**
 * box holds the preview: <video> and a [data-status] line. The dots are drawn on a canvas that is there only while the camera is on.
 * onMove({ yaw, zoom }) and onAction("open" | "close") follow the hand, canClose() tells if anything is open,
 * onChange(state, message) gets "on", "off" or "error".
 */
export function createHandControl(box, { onMove, onAction, canClose, onChange }) {
  const video = box.querySelector("video"), canvas = document.createElement("canvas"), status = box.querySelector("[data-status]");
  const gestures = createGestures();
  let session = 0, active = false, stream = null;  // session: stopping while something still loads cancels that start
  let worker = null, answer = null;                // the worker is kept between uses, so the next start is quick

  const say = (key) => { if (status.textContent !== TEXT[key]) status.textContent = TEXT[key]; };

  /** One question at a time to the worker. */
  function ask(message, transfer = []) {
    worker ||= new Worker("js/hand-worker.js");
    return new Promise((resolve, reject) => {
      answer = { resolve, reject };
      worker.onmessage = ({ data }) => (data.type === "error" ? reject(new Error(data.message)) : resolve(data));
      worker.onerror = () => reject(new Error("worker"));
      worker.postMessage(message, transfer);
    });
  }
  function dropWorker() {
    worker?.terminate();
    worker = null;
    answer?.reject(new Error("stopped"));
    answer = null;
  }

  function release() {
    session += 1;
    active = false;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    canvas.remove();
    gestures.reset();
    box.hidden = true;
  }
  function stop() {
    if (!active) return;
    release();
    onChange("off");
  }
  function fail(message) {
    release();
    dropWorker();
    onChange("error", message);
  }

  async function start() {
    if (active) return;
    active = true;
    const mine = ++session, stale = () => mine !== session;
    if (!navigator.mediaDevices?.getUserMedia) return fail(NO_CAMERA);
    video.after(canvas);
    box.hidden = false;
    say("asking");
    let got;
    try {
      got = await navigator.mediaDevices.getUserMedia({ audio: false,
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
    } catch (err) { return stale() ? undefined : fail(ERRORS[err.name] || FAILED); }
    if (stale()) return got.getTracks().forEach((track) => track.stop());
    stream = got;
    stream.getVideoTracks()[0]?.addEventListener("ended", () => { if (!stale()) fail("המצלמה התנתקה."); });
    say("loading");
    try {
      video.srcObject = stream;
      await video.play();
    } catch { return stale() ? undefined : fail(FAILED); }
    if (stale()) return;
    dropWorkerIfBusy();
    try { await ask({ type: "load" }); } catch { return stale() ? undefined : fail(NO_LIBRARY); }
    answer = null;
    if (stale()) return;
    onChange("on");
    const pending = { yaw: 0, zoom: 0 };
    glide(pending, stale);
    try { await watch(pending, stale); } catch { if (!stale()) fail(FAILED); }
  }

  /** A start that was cancelled in the middle of loading leaves a question open: begin with a new worker. */
  function dropWorkerIfBusy() { if (answer) dropWorker(); }

  async function watch(pending, stale) {
    let seen = -1;
    while (!stale()) {
      if (video.readyState < 2 || video.currentTime === seen) { await new Promise((r) => { setTimeout(r, 8); }); continue; }
      seen = video.currentTime;
      const bitmap = await createImageBitmap(video);
      if (stale()) return bitmap.close();
      const { hand } = await ask({ type: "frame", bitmap }, [bitmap]);
      answer = null;
      if (stale()) return;
      const move = gestures.update(hand, performance.now(), { aspect: video.videoWidth / video.videoHeight || 4 / 3, canClose: canClose() });
      draw(hand, move.pose);
      say(hand ? move.pose : "search");
      pending.yaw += move.yaw;
      pending.zoom += Math.log(move.zoom);
      if (move.action) onAction(move.action);
    }
  }

  function glide(pending, stale) {
    let last = performance.now();
    const frame = (now) => {
      if (stale()) return;
      const k = 1 - Math.exp(-Math.max(0, now - last) / GLIDE);
      last = now;
      if (Math.abs(pending.yaw) > 1e-4 || Math.abs(pending.zoom) > 1e-4) {
        const yaw = pending.yaw * k, zoom = pending.zoom * k;
        pending.yaw -= yaw;
        pending.zoom -= zoom;
        onMove({ yaw, zoom: Math.exp(zoom) });
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** Dots on the joints, larger on the fingertips in use. CSS mirrors the canvas together with the video. */
  function draw(hand, pose) {
    const w = video.videoWidth, h = video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const g = canvas.getContext("2d");
    g.clearRect(0, 0, w, h);
    g.lineWidth = w / 200;
    g.strokeStyle = "#1f1d1a";
    hand?.forEach((p, i) => {
      const used = (i === 8 && (pose === "point" || pose === "zoom")) || (i === 4 && pose === "zoom");
      g.fillStyle = used ? "#8cc4b2" : "#ffffff";
      g.beginPath();
      g.arc(p.x * w, p.y * h, w / (used ? 32 : 90), 0, Math.PI * 2);
      g.fill();
      g.stroke();
    });
  }

  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  return { start, stop, get active() { return active; } };
}
