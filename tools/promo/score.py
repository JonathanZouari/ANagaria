"""Original soundtrack of the promo video, synthesised here, so it needs no license. Usage: python score.py score.wav"""
import sys, wave
import numpy as np

SR, LEN = 48000, 15.0
N = int(SR * LEN)
t = np.arange(N) / SR
rng = np.random.default_rng(5)
bus = np.zeros((N, 2))
REVEALS = (3.65, 6.35, 9.35)  # when each picture lands on the doors (promo.js: pick + FLY)


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def add(at, sound, pan=0.0):
    i = int(at * SR)
    sound = sound[: N - i]
    bus[i:i + len(sound), 0] += sound * np.cos((pan + 1) * np.pi / 4)
    bus[i:i + len(sound), 1] += sound * np.sin((pan + 1) * np.pi / 4)


def piano(midi, vol, dur=5.0):
    x, f = np.arange(int(dur * SR)) / SR, hz(midi)
    tone = sum(np.sin(2 * np.pi * f * k * np.sqrt(1 + 0.0004 * k * k) * x) * np.exp(-x * (0.7 + 0.55 * k)) / k ** 1.7 for k in range(1, 8))
    return vol * tone * np.minimum(1, x / 0.006) * np.minimum(1, (dur - x) / 0.3)


def pad(midi, start, end, vol, fade=1.4):
    x = np.arange(int((end - start) * SR)) / SR
    env = np.clip(x / fade, 0, 1) * np.clip((end - start - x) / fade, 0, 1)
    voices = sum(np.sin(2 * np.pi * hz(midi) * d * x + p) for d, p in ((0.997, 0), (1, 2), (1.003, 4)))
    return vol * voices * np.sin(env * np.pi / 2) ** 2


def noise(dur, low, high):
    n = int(dur * SR)
    spec, f = np.fft.rfft(rng.standard_normal(n)), np.fft.rfftfreq(n, 1 / SR)
    spec *= np.exp(-(np.log(np.maximum(f, 1) / np.sqrt(low * high)) / np.log(high / low) * 2) ** 2)
    y = np.fft.irfft(spec, n)
    return y / np.abs(y).max()


# Chords: D, B minor, G, A, back to D. One per scene.
for start, end, notes in ((0, 4.4, (38, 45, 50, 57)), (3.4, 7.1, (35, 47, 54, 62)), (6.1, 10.1, (43, 50, 59, 62)), (9.1, 13.2, (45, 52, 57, 64)), (12.2, 15, (38, 50, 57, 66))):
    for k, note in enumerate(notes):
        add(start, pad(note, start, end, 0.05 if k else 0.075), (k - 1.5) * 0.35)
for at, note, vol in ((1.0, 69, .13), (1.35, 74, .13), (1.7, 78, .13), (2.5, 76, .12), (3.65, 78, .2), (3.65, 59, .17), (4.3, 74, .12), (4.95, 71, .12), (5.6, 73, .12),
                      (6.35, 79, .21), (6.35, 55, .18), (6.95, 74, .13), (7.55, 71, .12), (8.3, 74, .12), (9.35, 81, .2), (9.35, 57, .18), (9.95, 76, .13), (10.6, 73, .12), (11.3, 76, .11),
                      (12.75, 74, .2), (12.75, 50, .2), (12.75, 66, .13), (13.35, 78, .1), (13.95, 81, .08)):
    add(at, piano(note, vol), (note - 68) / 40)

for at in REVEALS:  # the light line that crosses the doors, left to right
    n = int(1.1 * SR)
    x = np.arange(n) / n
    sweep = noise(1.1, 900, 5200) * np.sin(np.pi * x) ** 2 * 0.11
    i = int((at - 0.2) * SR)
    bus[i:i + n, 0] += sweep * (1 - x)
    bus[i:i + n, 1] += sweep * x
sea = noise(3.2, 180, 1500)  # water for the wave, then a cape in the wind
x = np.arange(len(sea)) / SR
add(3.7, sea * np.sin(np.pi * x / 3.2) ** 1.5 * (0.7 + 0.3 * np.sin(2 * np.pi * 0.6 * x)) * 0.16, -0.2)
cape = noise(2.4, 250, 900)
x = np.arange(len(cape)) / SR
add(6.5, cape * np.sin(np.pi * x / 2.4) * np.clip(np.sin(2 * np.pi * 3.1 * x), 0, 1) ** 2 * 0.07, 0.2)

tail = int(2.6 * SR)  # a soft room
room = np.random.default_rng(9).standard_normal((tail, 2)) * np.exp(-np.arange(tail) / SR * 2.6)[:, None]
size = N + tail
wet = np.stack([np.fft.irfft(np.fft.rfft(bus[:, c], size) * np.fft.rfft(room[:, c], size), size)[:N] for c in (0, 1)], 1)
mix = bus + wet * (0.45 * np.abs(bus).max() / np.abs(wet).max())
mix *= (np.clip(t / 0.4, 0, 1) * np.clip((LEN - t) / 1.6, 0, 1))[:, None]
mix *= 0.7 / np.abs(mix).max()
with wave.open(sys.argv[1], "wb") as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR)
    f.writeframes((mix * 32767).astype("<i2").tobytes())
