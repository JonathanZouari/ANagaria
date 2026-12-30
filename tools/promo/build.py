"""Builds frontend/video/promo.mp4 from this folder. See README.md for what has to be on PATH."""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
FRONTS = REPO / "frontend" / "img" / "fronts"
OUT = REPO / "frontend" / "video"
HYPERFRAMES = "hyperframes@0.10.66"


def run(*args, cwd=None):
    exe = shutil.which(args[0]) or sys.exit(f"{args[0]} is not on PATH, see README.md")
    subprocess.run([exe, *map(str, args[1:])], cwd=cwd, check=True, env={**os.environ, "HYPERFRAMES_NO_TELEMETRY": "1", "DO_NOT_TRACK": "1"})


with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    (work / "img").mkdir()
    for name in ("index.html", "promo.js"):
        shutil.copy(HERE / name, work)
    for code in ("great-wave", "hero-nova", "eiffel"):
        for kind in ("", "-guide"):
            shutil.copy(FRONTS / f"{code}{kind}.webp", work / "img")
    run("npx", "--yes", HYPERFRAMES, "render", ".", "-q", "delivery", "-w", "3", "-o", work / "silent.mp4", cwd=work)
    subprocess.run([sys.executable, str(HERE / "score.py"), str(work / "score.wav")], check=True)
    OUT.mkdir(exist_ok=True)
    run("ffmpeg", "-v", "error", "-y", "-i", work / "silent.mp4", "-i", work / "score.wav", "-af", "loudnorm=I=-17:TP=-2", "-ar", "48000",
        "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-t", "15", "-movflags", "+faststart", OUT / "promo.mp4")
print(OUT / "promo.mp4")
