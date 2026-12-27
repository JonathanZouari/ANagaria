"""Calm, warm background music for the promo video, made in code so there is no licence question.

Four slow chords (Cmaj9, Am9, Fmaj7, G6/9) as a soft pad, a gentle plucked melody on top, fade in and out.
Deterministic: same file every run. Pure Python (no numpy), writes assets/music.wav (mono, 22.05 kHz, 16-bit).

    python tools/music.py
"""
import math
import struct
import wave
from pathlib import Path

RATE, SECONDS = 22050, 30.0
N = int(RATE * SECONDS)
BAR = 3.75                                   # 8 bars of 3.75 s = 30 s, 64 bpm feel

def hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)

CHORDS = [[48, 55, 59, 62, 64], [45, 52, 55, 59, 60], [41, 48, 52, 55, 57], [43, 50, 54, 57, 59]]   # C, Am, F, G
MELODY = [  # (bar, beat 0..3, midi): a slow, rising four-note phrase per chord
    (0, 0, 72), (0, 2, 76), (1, 0, 74), (1, 2, 72), (2, 0, 69), (2, 2, 72), (3, 0, 71), (3, 2, 74),
    (4, 0, 76), (4, 2, 79), (5, 0, 76), (5, 2, 74), (6, 0, 72), (6, 2, 69), (7, 0, 71), (7, 2, 72)]

out = [0.0] * N
# pad: each chord note as two slightly detuned sines, slow swell per bar
for bar in range(8):
    start = int(bar * BAR * RATE)
    length = int((BAR + 1.2) * RATE)          # overlaps the next bar for a smooth change
    for note in CHORDS[bar % 4]:
        f1, f2 = hz(note), hz(note) * 1.003
        for i in range(length):
            k = start + i
            if k >= N:
                break
            t = i / RATE
            env = min(1.0, t / 1.4) * max(0.0, min(1.0, (BAR + 1.2 - t) / 1.2))
            out[k] += 0.035 * env * (math.sin(2 * math.pi * f1 * t) + 0.6 * math.sin(2 * math.pi * f2 * t + 1.1))
# melody: soft pluck (fast attack, exponential decay, a little second harmonic)
for bar, beat, note in MELODY:
    start = int((bar * BAR + beat * BAR / 4) * RATE)
    f = hz(note)
    for i in range(int(2.4 * RATE)):
        k = start + i
        if k >= N:
            break
        t = i / RATE
        env = min(1.0, t / 0.01) * math.exp(-t * 2.2)
        out[k] += 0.11 * env * (math.sin(2 * math.pi * f * t) + 0.25 * math.sin(4 * math.pi * f * t))
# master fade in/out and soft limit
for k in range(N):
    t = k / RATE
    fade = min(1.0, t / 1.5, (SECONDS - t) / 2.5)
    out[k] = math.tanh(1.4 * out[k] * max(0.0, fade)) * 0.8

path = Path(__file__).resolve().parents[1] / "assets" / "music.wav"
with wave.open(str(path), "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(RATE)
    w.writeframes(b"".join(struct.pack("<h", int(max(-1.0, min(1.0, s)) * 32000)) for s in out))
print(f"wrote {path.name}: {SECONDS:.0f} s")
