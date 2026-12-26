// Live voice and video call with Noa (GPT-Live over WebRTC). Transport only: chat.js owns the screen.
// The server opens the session with its own key (/live/session); the browser never sees a key.
// GPT-Live only talks. Requests that touch the design arrive as "delegate" events, which chat.js sends
// to the text agent; the result comes back here with say() and Noa speaks it.
import { api } from "./api.js";

const FRAME_EDGE = 1280;

export async function startCall({ configId, address, onEvent }) {
  const emit = (type, extra = {}) => onEvent({ type, ...extra });
  let mic, cam = null, pc = null, channel = null, videoSender = null, limit = null, closed = false, muted = false, n = 0;
  let markClosed;
  const whenClosed = new Promise((ok) => { markClosed = ok; });
  const audio = Object.assign(document.createElement("audio"), { autoplay: true });
  const camView = Object.assign(document.createElement("video"), { muted: true, playsInline: true, autoplay: true });

  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    throw new Error("אין הרשאה למיקרופון. אפשר לאשר אותה בהגדרות הדפדפן, או לכתוב לנועה בצ'אט.");
  }
  try {
    pc = new RTCPeerConnection();
    pc.ontrack = (e) => { audio.srcObject = e.streams[0]; };
    pc.onconnectionstatechange = () => {
      if (["failed", "disconnected"].includes(pc.connectionState) && !closed) finish("connection_lost");
    };
    mic.getTracks().forEach((t) => pc.addTrack(t, mic));
    const video = pc.addTransceiver("video", { direction: "sendonly" });  // negotiated now, camera attached later
    channel = pc.createDataChannel("oai-events");
    channel.onmessage = (e) => {
      let ev;
      try { ev = JSON.parse(e.data); } catch { return; }
      switch (ev.type) {
        case "session.started": return emit("state", { state: "live" });
        case "session.input_transcript.delta": return emit("heard", { delta: ev.delta || "" });
        case "session.output_transcript.delta": return emit("said", { delta: ev.delta || "" });
        case "session.delegation.created": return emit("delegate", { id: ev.delegation?.id });
        case "session.closed": return finish(ev.reason || "closed");
        case "error": return emit("problem", { message: ev.error?.message || "" });
      }
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const res = await api("/live/session", { method: "POST", configId, body: { config_id: configId, sdp: offer.sdp, address } });
    await pc.setRemoteDescription({ type: "answer", sdp: res.sdp });
    limit = setTimeout(() => finish("expired"), res.max_seconds * 1000);
    videoSender = video.sender;
  } catch (err) {
    stopAll();
    throw err;
  }

  function send(event) {
    if (channel?.readyState !== "open") return false;
    channel.send(JSON.stringify({ event_id: `noa_${Date.now()}_${++n}`, ...event }));
    return true;
  }

  function stopAll() {
    mic?.getTracks().forEach((t) => t.stop());
    cam?.getTracks().forEach((t) => t.stop());
    try { pc?.close(); } catch { /* already closed */ }
    audio.srcObject = null;
  }

  function finish(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(limit);
    stopAll();
    markClosed();
    emit("closed", { reason });
  }

  return {
    camView,
    get muted() { return muted; },
    get cameraOn() { return !!cam; },
    // Spoken by Noa: the agent's result for a delegation, or a session-wide note (delegationId null).
    say(text, delegationId = null) {
      return send({ type: "session.commentary.append", delegation_id: delegationId, content: text.slice(0, 1500) });
    },
    mute(on) {
      muted = on;
      mic.getAudioTracks().forEach((t) => { t.enabled = !on; });
      send({ type: on ? "session.input_audio.mute" : "session.input_audio.unmute" });
    },
    async camera(on) {
      if (!on) {
        await videoSender.replaceTrack(null);
        cam?.getTracks().forEach((t) => t.stop());
        cam = null;
        camView.srcObject = null;
        return false;
      }
      try {
        cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } });
      } catch {
        throw new Error("אין הרשאה למצלמה. אפשר לאשר אותה בהגדרות הדפדפן.");
      }
      await videoSender.replaceTrack(cam.getVideoTracks()[0]);
      camView.srcObject = cam;
      return true;
    },
    // One still frame of what the camera shows, for the agent's size estimate (deleted after its reply).
    async frame() {
      if (!cam || !camView.videoWidth) return null;
      const k = Math.min(1, FRAME_EDGE / Math.max(camView.videoWidth, camView.videoHeight));
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(camView.videoWidth * k), height: Math.round(camView.videoHeight * k) });
      canvas.getContext("2d").drawImage(camView, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.85);
      return { media_type: "image/jpeg", data: url.split(",")[1], url };
    },
    async hangup() {
      if (closed) return;
      // Ask OpenAI to end the session and wait briefly for session.closed, then release the microphone either way.
      if (send({ type: "session.close" })) await Promise.race([whenClosed, new Promise((ok) => setTimeout(ok, 1500))]);
      finish("close_requested");
    },
  };
}
