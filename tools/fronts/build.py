"""Builds the door pictures in frontend/img/fronts/ from their sources.

    python tools/fronts/build.py <folder with great-wave.jpg and eiffel.jpg> <path to Edge or Chrome>

Needs Pillow and numpy (not part of the app). Each picture <code> gets three files:
  <code>.webp        the picture
  <code>-thumb.webp  the still gallery tile
  <code>-guide.webp  how it moves: R = depth (0 far, 1 near), G = sway (cloth, water, leaves), B = drifting light (sky)
frontend/js/viewer3d.js shifts the pixels by the guide, so the picture itself is never cut. Sources: CREDITS.md there.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "img" / "fronts"
GUIDE = 512  # longest side of the guide; it is smooth, so it can be small


def poly(size, points):
    im = Image.new("L", size, 0)
    ImageDraw.Draw(im).polygon([(x * size[0], y * size[1]) for x, y in points], fill=255)
    return arr(im)


def arr(im):
    return np.asarray(im.convert("L"), dtype=float) / 255


def blur(a, r):
    return arr(Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(r)))


def layer(depth, mask, value):
    return depth * (1 - mask) + value * mask


def grid(size):
    return np.meshgrid(np.linspace(0, 1, size[0]), np.linspace(0, 1, size[1]))


def save(code, picture, long_side, depth, sway, light, focus):
    picture = picture.convert("RGB")
    picture.thumbnail((long_side, long_side), Image.LANCZOS)
    picture.save(OUT / f"{code}.webp", quality=82, method=6)
    w, h = picture.size
    side = min(w, h)
    x, y = (w - side) * focus[0], (h - side) * focus[1]
    picture.crop((int(x), int(y), int(x) + side, int(y) + side)).resize((320, 320), Image.LANCZOS).save(
        OUT / f"{code}-thumb.webp", quality=80, method=6)
    # Smooth steps between depths, otherwise edges tear when the picture shifts.
    rgb = np.stack([blur(depth, 7), blur(sway, 7), blur(light, 9)], axis=-1)
    Image.fromarray((rgb * 255).astype("uint8")).save(OUT / f"{code}-guide.webp", quality=90, method=6)


def guide_size(im):
    k = GUIDE / max(im.size)
    return round(im.width * k), round(im.height * k)


def hero(browser, tmp):
    page = (ROOT / "tools" / "fronts" / "hero.html").as_uri()

    def shot(part):
        f = tmp / f"{part or 'all'}.png"
        subprocess.run([browser, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={tmp / 'profile'}",
                        "--window-size=1600,1600", f"--screenshot={f}", page + (f"#{part}" if part else "")],
                       check=True, capture_output=True, timeout=60)
        return Image.open(f)

    size = (GUIDE, GUIDE)
    m = {p: arr(shot(p).resize(size, Image.LANCZOS)) for p in ("clouds", "far", "mid", "near", "cape", "hero", "stars")}
    depth = np.zeros((GUIDE, GUIDE))
    for part, value in (("clouds", .15), ("far", .28), ("mid", .5), ("near", .8), ("cape", .75), ("hero", .85), ("stars", .6)):
        depth = layer(depth, m[part], value)
    x, y = grid(size)
    free = np.clip(np.hypot(x - .47, y - .4) * 2.6 - .25, 0, 1)  # the cape is pinned at the shoulders
    save("hero-nova", shot(""), 1400, depth, m["cape"] * (1 - m["hero"]) * free, m["clouds"] * .8, (.5, .5))


def wave(src):
    im = Image.open(src / "great-wave.jpg")
    size = guide_size(im)
    sea = poly(size, [(0, .36), (.07, .345), (.15, .25), (.24, .14), (.34, .09), (.42, .1), (.5, .16), (.5, .22), (.57, .26), (.59, .34),
                      (.57, .44), (.5, .4), (.44, .36), (.4, .42), (.41, .55), (.45, .66), (.5, .73), (.57, .74), (.7, .73), (.8, .66),
                      (.88, .55), (.95, .45), (1, .4), (1, 1), (0, 1)])
    near = poly(size, [(0, .78), (.2, .73), (.34, .56), (.42, .65), (.5, .8), (.62, .92), (.8, .86), (1, .66), (1, 1), (0, 1)])
    fuji = poly(size, [(.575, .74), (.635, .64), (.7, .74)])
    depth = layer(layer(layer(np.zeros(size[::-1]), fuji, .12), sea, .62), near, 1)
    save("great-wave", im, 1600, depth, sea * .75 + near * .25, (1 - np.maximum(sea, fuji)) * .5, (.3, .5))


def eiffel(src):
    im = Image.open(src / "eiffel.jpg")
    size = guide_size(im)
    x, y = grid(size)
    tower = poly(size, [(.49, .05), (.51, .05), (.53, .11), (.545, .48), (.57, .6), (.645, .6), (.66, .67), (.7, .76), (.29, .76), (.34, .67),
                        (.355, .6), (.43, .6), (.455, .48), (.47, .11)])
    ground = np.clip((y - .69) / .31, 0, 1)
    depth = np.maximum(tower * .5, np.where(y > .69, .4 + .6 * ground, 0))
    trees = ((y > .69) & (y < .78) & ((x < .2) | (x > .77))).astype(float)
    save("eiffel", im, 1700, depth, trees * .45, np.clip((.66 - y) * 6, 0, 1) * (1 - blur(tower, 4)), (.5, .12))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    source = Path(sys.argv[1])
    wave(source)
    eiffel(source)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        hero(sys.argv[2], Path(t))
