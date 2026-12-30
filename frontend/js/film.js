// The time machine's film: the design's own history played as one camera move, on the live 3D view.
// Display only. It can be recorded to a video file while it plays; nothing is sent to the server.

export const MAX_CHAPTERS = 18;  // a longer history is told in fewer, bigger steps, so the film stays under half a minute
const T = { first: 1.2, chapter: 1.35, morph: 0.6, doors: 0.7, dusk: 1.1, finale: 3.2 };  // seconds
const TIGHT = { screen: 0.98, tape: 0.8 };  // camera distance against the working view: on screen the caption and the slider need room
const FRAME_CAP = 0.1; // a hidden tab stops drawing; the film waits for it instead of jumping ahead
const VIDEO = 1080, HEAD = 96, FOOT = 210, FPS = 30;

const clamp01 = (k) => Math.max(0, Math.min(1, k));
const smooth = (k) => { const t = clamp01(k); return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;

/** Indexes of the versions the film stops at: always the first and the last, evenly spread between them. Pure. */
export function chapterIndexes(count, max = MAX_CHAPTERS) {
  if (count <= max) return Array.from({ length: count }, (_, i) => i);
  return Array.from({ length: max }, (_, i) => Math.round((i * (count - 1)) / (max - 1)));
}

/** The design on its way from a to b: sizes slide, everything else is already b. Pure. */
export function blend(a, b, k) {
  if (k >= 1 || a.category !== b.category || a.walls.length !== b.walls.length) return b;
  const mm = (x, y) => Math.round(lerp(x, y, k));
  return { ...b, height: mm(a.height, b.height), depth: mm(a.depth, b.depth),
           walls: b.walls.map((w, i) => ({ ...w, width: mm(a.walls[i].width, w.width) })) };
}

export const filmSeconds = (chapters) => T.first + (chapters - 1) * T.chapter + T.finale;

/** What is on screen at second t: which chapter, how far into it, and how dark the room is. Pure. */
export function moment(t, chapters) {
  const story = T.first + (chapters - 1) * T.chapter;
  const i = t < T.first ? 0 : Math.min(chapters - 1, 1 + Math.floor((t - T.first) / T.chapter));
  const since = i ? t - T.first - (i - 1) * T.chapter : t;
  return { i, since, finale: t >= story, night: clamp01((t - story) / T.dusk), done: t >= story + T.finale };
}

/**
 * Plays the film. steps: [{ data, lines, note }], one per chapter. Returns stop().
 * hooks: onStep(i), caption({ lines, note, dark }), onEnd(finished).
 * tape (from recordFilm): the film then advances exactly one video frame per drawn frame, and waits while the encoder is behind.
 * With motion turned off (still) the versions simply follow each other: no camera move, no sliding.
 */
export function playFilm(viewer, constraints, steps, { still, finale, onStep, caption, onEnd, tape }) {
  const poses = steps.map(({ data }) => viewer.filmPose(data, constraints));
  let t = 0, last = null, shown = "", step = -1, said = null, current = null;
  const total = filmSeconds(steps.length);

  function frame(now) {
    if (tape?.busy) return;
    if (last !== null) t += tape ? 1 / FPS : Math.min(FRAME_CAP, (now - last) / 1000);
    last = now;
    const m = moment(t, steps.length);
    if (m.done) return end(true);
    const prev = steps[Math.max(0, m.i - 1)].data, next = steps[m.i].data;
    const k = still || !m.i ? 1 : smooth(m.since / T.morph);
    const data = blend(prev, next, k), key = JSON.stringify(data);
    if (key !== shown) { shown = key; viewer.filmDesign(data, constraints); }
    const newDoors = m.i > 0 && prev.doors !== next.doors;
    viewer.filmLight(newDoors && !still ? clamp01(m.since / T.doors) : 1, m.night);
    const from = poses[Math.max(0, m.i - 1)], to = poses[m.i];
    const swing = still ? 0 : Math.cos((t / total) * Math.PI) * to.swing;  // one slow pass from side to side
    viewer.filmCamera(from.target.clone().lerp(to.target, k), lerp(from.distance, to.distance, k) * (tape ? TIGHT.tape : TIGHT.screen) * (still ? 1 : lerp(1.06, 0.94, t / total)), to.yaw + swing);
    if (m.i !== step) { step = m.i; onStep(step); }
    const dark = m.night > 0.45, now2 = m.finale ? finale : steps[m.i], id = `${m.finale ? "end" : m.i}${dark}`;
    if (id !== said) { said = id; caption({ ...now2, dark }); }
    current = tape && { ...now2, dark };
  }
  function end(finished) {
    viewer.endFilm();
    onEnd(finished);
  }
  viewer.startFilm({ frame, painted: (view) => { if (current) tape?.add(view, current); current = null; } });
  return () => end(false);
}

// ---------- video file ----------

const CODECS = ["avc1.640028", "avc1.4d0028", "avc1.420028"];  // H.264: the format every phone and WhatsApp can play
const MUXER = "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.mjs";  // loaded only when a video is asked for
export const canRecord = () => typeof VideoEncoder === "function" && typeof VideoFrame === "function";

/**
 * The film as a square MP4: brand on top, the 3D view, the caption below. Frames are encoded one by one and not filmed off
 * the screen, so a slow computer takes longer but never drops a picture. Returns { busy, add(view, caption), finish() → Blob, cancel() }.
 */
export async function recordFilm() {
  const config = { width: VIDEO, height: VIDEO, bitrate: 6_000_000, framerate: FPS };
  let codec = null;
  for (const c of CODECS) if (!codec && (await VideoEncoder.isConfigSupported({ ...config, codec: c })).supported) codec = c;
  if (!codec) throw new Error("no H.264 encoder");
  const [{ Muxer, ArrayBufferTarget }] = await Promise.all([import(MUXER),
    ...["700 56px Heebo", "500 32px Heebo"].map((f) => document.fonts.load(f, "הנגריה").catch(() => null))]);
  const muxer = new Muxer({ target: new ArrayBufferTarget(), fastStart: "in-memory", video: { codec: "avc", width: VIDEO, height: VIDEO, frameRate: FPS } });
  let failed = null, frames = 0;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (err) => { failed = err; } });
  encoder.configure({ ...config, codec });
  const out = document.createElement("canvas"), g = out.getContext("2d");
  out.width = out.height = VIDEO;

  function text(words, y, size, weight, color) {
    let px = size;
    do g.font = `${weight} ${px}px Heebo, sans-serif`; while (g.measureText(words).width > VIDEO - 100 && (px -= 2) > 20);
    g.fillStyle = color;
    g.fillText(words, VIDEO / 2, y);
  }
  function paint({ canvas, background }, { lines, note }) {
    const [r, gr, b] = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
    const dark = r + gr + b < 384;  // at night, and all along in the dark theme
    const ink = dark ? "#f5efe5" : "#1f1d1a", soft = dark ? "#d8cfc2" : "#665f55";
    g.fillStyle = background;
    g.fillRect(0, 0, VIDEO, VIDEO);
    // The middle square of the stage: the wardrobe is fitted to the stage's narrow side, so it is always inside.
    const side = Math.min(canvas.width, canvas.height), room = VIDEO - HEAD - FOOT, scale = Math.min(VIDEO, room * 1.25) / side;
    const w = canvas.width * scale, h = canvas.height * scale;
    g.save();
    g.beginPath(); g.rect(0, HEAD, VIDEO, room); g.clip();
    g.drawImage(canvas, (VIDEO - w) / 2, HEAD + (room - h) / 2, w, h);
    g.restore();
    g.direction = "rtl";
    g.textAlign = "center";
    g.textBaseline = "middle";
    text("הנגריה", 56, 44, 700, ink);
    const top = VIDEO - FOOT + (lines.length > 1 ? 24 : 50);
    lines.forEach((line, i) => text(line, top + i * 58, 50, 700, ink));
    text(note, top + lines.length * 58, 30, 500, soft);
    text("הדמיה להמחשה בלבד, לא שרטוט ייצור", VIDEO - 22, 22, 400, soft);
  }
  const close = () => { if (encoder.state !== "closed") encoder.close(); };
  return {
    get busy() { return !failed && encoder.encodeQueueSize > 4; },
    add(view, caption) {
      if (failed) return;
      paint(view, caption);
      const frame = new VideoFrame(out, { timestamp: Math.round((frames * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: frames % (FPS * 2) === 0 });
      frame.close();
      frames += 1;
    },
    async finish() {
      if (!failed) await encoder.flush();
      if (failed) throw failed;
      close();
      muxer.finalize();
      return new Blob([muxer.target.buffer], { type: "video/mp4" });
    },
    cancel: close,
  };
}
