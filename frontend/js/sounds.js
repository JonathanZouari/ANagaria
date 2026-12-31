// Short wood sounds made in code with Web Audio, no audio files (task 22). Silent until the user turns the sound on.

const tone = (at, dur, freq, to, gain, type = "sine") => ({ kind: "tone", at, dur, freq, to, gain, type });
const noise = (at, dur, freq, to, gain, q = 1) => ({ kind: "noise", at, dur, freq, to, gain, q });

/** The voices of one sound. `size` is the area of the part in square metres: a bigger board sounds deeper. */
export function voices(event, size = 0.5) {
  const deep = Math.max(0.6, Math.min(1.5, 1.25 - size * 0.35));
  switch (event) {
    case "door-open":  // a latch, then a hinge creaking in small steps
      return [noise(0, 0.03, 1900 * deep, 1200 * deep, 0.3, 2), tone(0, 0.07, 210 * deep, 120 * deep, 0.22),
        ...[0, 1, 2, 3, 4].map((i) => tone(0.09 + i * 0.075, 0.06, (260 + i * 38) * deep, (300 + i * 38) * deep, 0.05 - i * 0.006, "sawtooth")),
        noise(0.08, 0.4, 700 * deep, 1100 * deep, 0.05, 5)];
    case "door-close": return [noise(0, 0.05, 900 * deep, 300 * deep, 0.4), tone(0, 0.16, 150 * deep, 70 * deep, 0.4), tone(0.05, 0.05, 420 * deep, 260 * deep, 0.08)];
    case "slide": return [noise(0, 0.42, 380 * deep, 640 * deep, 0.22, 1.5), noise(0.38, 0.04, 1300 * deep, 700 * deep, 0.18, 2)];
    case "drawer-open": return [noise(0, 0.3, 520 * deep, 980 * deep, 0.26, 1.4), tone(0.27, 0.07, 240 * deep, 170 * deep, 0.18)];
    case "drawer-close": return [noise(0, 0.05, 1100 * deep, 420 * deep, 0.32), tone(0, 0.12, 200 * deep, 95 * deep, 0.34)];
    case "blocked": return [tone(0, 0.07, 180, 140, 0.3), tone(0.12, 0.07, 170, 130, 0.24), noise(0, 0.03, 800, 500, 0.2), noise(0.12, 0.03, 800, 500, 0.16)];
    case "whisper": return [1046.5, 1318.5, 1568, 2093, 2637].map((f, i) => tone(0.12 + i * 0.09, 0.5, f, f, 0.09 - i * 0.01));
    default: return [];
  }
}

/** Which sounds go with a part that starts to move or shuts (Viewer.onMove). */
export function soundsOf({ kind, sliding, opening, shut, whisper }) {
  if (shut) return [kind === "drawer" ? "drawer-close" : "door-close"];
  if (kind === "door" && sliding) return ["slide"];
  if (!opening) return [];  // a hinged door or a drawer is heard when it shuts
  return [kind === "drawer" ? "drawer-open" : "door-open", ...(whisper ? ["whisper"] : [])];
}

/** Schedule voices on an audio context (live or offline), starting at `when`. */
export function schedule(ctx, list, when = ctx.currentTime, volume = 1) {
  for (const v of list) {
    const t = when + v.at, end = t + v.dur, gain = ctx.createGain();
    let source;
    if (v.kind === "noise") {
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * v.dur), ctx.sampleRate), px = buffer.getChannelData(0);
      for (let i = 0; i < px.length; i++) px[i] = Math.random() * 2 - 1;
      source = ctx.createBufferSource();
      source.buffer = buffer;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.Q.value = v.q;
      band.frequency.setValueAtTime(v.freq, t);
      band.frequency.exponentialRampToValueAtTime(v.to, end);
      source.connect(band).connect(gain);
    } else {
      source = ctx.createOscillator();
      source.type = v.type;
      source.frequency.setValueAtTime(v.freq, t);
      source.frequency.exponentialRampToValueAtTime(v.to, end);
      source.connect(gain);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(v.gain * volume, t + Math.min(0.008, v.dur / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(ctx.destination);
    source.start(t);
    source.stop(end);
  }
}

export function createSounds() {
  let ctx = null, on = false, recent = [];
  return {
    get on() { return on; },
    /** Call from a click: browsers allow sound only after one. Returns whether sound is on now. */
    toggle() {
      on = !on;
      if (on) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) { on = false; return false; }
        ctx ??= new Context();
        ctx.resume().catch(() => {});
      } else ctx?.suspend();
      return on;
    },
    play(event, size) {
      if (!on) return;
      if (ctx.state !== "running") ctx.resume().catch(() => {});  // a phone call or a locked screen can pause it
      recent = recent.filter((t) => ctx.currentTime - t < 0.5);
      if (recent.length >= 6) return;                      // many doors at once are a wave, not a crash
      recent.push(ctx.currentTime);
      schedule(ctx, voices(event, size), ctx.currentTime + 0.005, 1 / recent.length ** 0.5);
    },
  };
}
