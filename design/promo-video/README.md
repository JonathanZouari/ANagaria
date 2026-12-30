# Promo video (HyperFrames)

A 30 s, 16:9 Hebrew promo for the site, made with [HyperFrames](https://hyperframes.heygen.com) (HTML → MP4).
The choices behind it (style, story, colours, pace) come from the promo-video questionnaire of 27.12.2026.

- `index.html` is the whole video. Every frame is a pure function of time (`render(t)`), so HyperFrames can seek any frame.
- The 3D wardrobe is the site's own model: `assets/site/` holds copies of `frontend/js/landing-model.js` and
  `landing-timeline.js` (HyperFrames renders offline, so they are copied, not imported). Keep them in sync.
- `assets/vendor/three.module.js` is Three.js 0.170 (MIT), the version the site uses. `assets/fonts/` is Heebo (OFL).
- `assets/music.wav` is made by `python tools/music.py` (no licence question).
- The price on screen (₪13,670) is `pricing.calculate` for the default design (`domain.new_config("wardrobe", …, "oak")`).
  If the pricing changes, recompute it and update `PRICE` in `index.html`.

Needs Node 22.19+ and FFmpeg (`winget install Gyan.FFmpeg`).

```bash
npx hyperframes check                          # layout, overlap, contrast
npx hyperframes snapshot --at 2,10,18,28       # frames to look at
npm run render -- --quality high -o renders/nagaria-promo.mp4
```
