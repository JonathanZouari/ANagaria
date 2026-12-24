// Live voice + camera call with Noa. Media goes from the browser to OpenAI over WebRTC; the server holds the key,
// changes the design and ends the call, so this file only connects, shows and reports.
import { api } from "./api.js";

const POLL_MS = 1000, SAME_TURN_MS = 1200;

/** Same grouping as Call.hear() in live.py: both sides can talk at once, so each keeps its own open caption. */
export function captionTracker(add, update) {
  const open = {};
  let last = null;
  return (who, { delta, start_ms: start = 0, end_ms: end = 0 }) => {
    const mine = open[who];
    if (mine && (last === mine || start - mine.end < SAME_TURN_MS)) {
      mine.entry.text += delta;
      mine.end = end;
      update(mine.entry);
    } else if (delta.trim()) {
      const entry = { who, text: delta.trimStart() };
      last = open[who] = { entry, end };
      add(entry);
    }
  };
}

const iceReady = (pc) => new Promise((done) => {
  if (pc.iceGatheringState === "complete") return done();
  const timer = setTimeout(done, 3000);
  pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(timer); done(); } });
});

/**
 * on: caption(who, event), started(maxSeconds), version(n) when the server's design moved on, warned(count) about going
 * off topic, ended(reason).
 * Throws an Error with a Hebrew message when the call cannot start.
 */
export async function startLive({ configId, conversationId, audio, on }) {
  let mic;
  try {
    if (!navigator.mediaDevices || !window.RTCPeerConnection) throw new Error("unsupported");
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch { throw new Error("אין גישה למיקרופון. אפשר לאשר אותו בהגדרות הדפדפן, או לכתוב לנועה."); }

  const pc = new RTCPeerConnection();
  // A phone that locks its screen cuts the microphone. Not supported everywhere, and the call works without it.
  const awake = navigator.wakeLock?.request("screen").catch(() => null);
  const sleep = () => awake?.then((lock) => lock?.release());
  let camera = null, over = false, poll = null, giveUp = null, res = null;
  const send = (msg) => { if (events.readyState === "open") events.send(JSON.stringify(msg)); };

  function finish(reason) {
    if (over) return;
    over = true;
    clearTimeout(poll);
    clearTimeout(giveUp);
    [mic, camera].forEach((s) => s?.getTracks().forEach((t) => t.stop()));
    audio.srcObject = null;
    pc.close();
    sleep();
    removeEventListener("pagehide", hangUp);
    on.ended(reason, res?.conversation_id ?? conversationId);
  }
  // Closing the session first lets the server save the transcript; if no answer comes, leave anyway.
  function hangUp() {
    if (over || giveUp) return;
    send({ type: "session.close" });
    giveUp = setTimeout(() => finish("customer"), 4000);
  }
  /** The server knows why the call ended (time, silence, off topic). Ask it before telling the customer. */
  async function askWhy(fallback) {
    for (let i = 0; i < 4 && res && !over; i += 1) {
      try {
        const s = await api(`/agent/live/${res.id}`, { configId });
        on.version(s.version);
        if (s.state === "ended") return finish(s.reason);
      } catch { break; }
      await new Promise((r) => setTimeout(r, 300));
    }
    finish(fallback);
  }
  async function watch() {
    if (over) return;
    try {
      const s = await api(`/agent/live/${res.id}`, { configId });
      if (over) return;
      on.version(s.version);
      on.warned(s.warnings);
      if (s.state === "ended") return finish(s.reason);
    } catch (err) {
      if (err.status === 404) return finish("connection");  // the server restarted: nobody is guarding this call
    }
    poll = setTimeout(watch, POLL_MS);
  }

  pc.addTrack(mic.getAudioTracks()[0], mic);
  const video = pc.addTransceiver("video", { direction: "sendonly" });  // offered now, so the camera can join later
  const events = pc.createDataChannel("oai-events");
  pc.ontrack = (e) => { if (e.track.kind === "audio") audio.srcObject = new MediaStream([e.track]); };
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") askWhy("connection"); };
  events.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "session.started") on.started(res.max_seconds);
    else if (m.type === "session.input_transcript.delta") on.caption("me", m);
    else if (m.type === "session.output_transcript.delta") on.caption("noa", m);
    else if (m.type === "session.closed") askWhy("customer");
  };

  try {
    await pc.setLocalDescription(await pc.createOffer());
    await iceReady(pc);
    res = await api("/agent/live", { method: "POST", configId,
      body: { config_id: configId, conversation_id: conversationId, sdp: pc.localDescription.sdp } });
    await pc.setRemoteDescription({ type: "answer", sdp: res.sdp });
  } catch (err) {
    over = true;
    mic.getTracks().forEach((t) => t.stop());
    pc.close();
    sleep();
    throw err.status ? err : new Error("לא הצלחנו להתחבר לשיחה. נסו שוב, או כתבו לנועה.");
  }
  addEventListener("pagehide", hangUp);
  poll = setTimeout(watch, POLL_MS);

  return {
    hangUp,
    /** Opens or closes the camera. Resolves to the stream to preview, or null when it is off. */
    async toggleCamera() {
      if (camera) {
        camera.getTracks().forEach((t) => t.stop());
        camera = null;
        await video.sender.replaceTrack(null);
        send({ type: "session.thinking.append", delegation_id: null, content: "The customer closed the camera. Do not describe the room as if you still see it." });
        return null;
      }
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } }); }
      catch { throw new Error("אין גישה למצלמה. אפשר להמשיך לדבר בלעדיה."); }
      if (over) { stream.getTracks().forEach((t) => t.stop()); return null; }
      camera = stream;
      await video.sender.replaceTrack(stream.getVideoTracks()[0]);
      send({ type: "session.thinking.append", delegation_id: null, content: "The customer opened the camera and is showing you the place for the wardrobe." });
      return stream;
    },
  };
}
