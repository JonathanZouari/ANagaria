# REVIEW: Yongar promo, 10 s, 1080×1920

## Creative calls
- One continuous shot: the camera travels down one tall world in two vertical moves (2.6 s and 6.95 s, 0.6 s each, `power2.inOut`, blur peaking at 9 px mid-move). No cuts.
- Stop 1 (0–2.6 s): the owner's logo badge and "הנגר שלך, אונליין" are on screen at frame 0 (the thumbnail); the accent word is underlined at 0.55 s.
- Stop 2 (3.2–6.95 s): Noa's chat card in the site's own chat style (green user bubble, beige Noa bubble, "העוזרת הדיגיטלית · AI"). The customer's request arrives as the camera lands; the wardrobe assembles piece by piece on the music's hits (3.23, 3.63, 3.87 s), then drawers, hanging clothes and folded stacks; Noa types and answers at 5.3 s.
- Stop 3 (7.45–10 s): logo, "התחילו לעצב" and the site address; the address holds the last 2.09 s.
- Palette from the logo (dark brown #3a2414, light wood #efdcbf, rust accent #9a4a1f); the site's green only inside the chat, as on the site.
- Music: the owner's track, first 10 s, 0.8 s fade-out. No sound effects, no voice (as specified).

## Measured / inspected
- `hyperframes check`: no errors. Two warnings kept on purpose: `outside_safe_zone` (TikTok right rail only) for the headline and Noa's bubble; the frame stays centred. For a TikTok-only cut, shift stop 2 and the headline ~40 px left.
- Snapshots inspected at 0, 1.2, 2.9, 3.5, 4.4, 5.1, 5.2, 6.4, 7.7, 9.5, 9.75 s. Fixed a P0: the clothes and folded stacks were drawn outside the wardrobe (group boxes had no frame in RTL).
- Render `renders/yongar-promo.mp4`: 1080×1920, 30 fps, 10.0 s, H.264 + AAC, 2.5 MB. Audio measured (not heard): music from 0.12 s, no silence, -18.7 LUFS integrated, true peak -4.2 dB, no clipping; hits at 3.23, 3.63, 3.87, 7.52 and 7.91 s land with the wardrobe pieces and the end card; the tail fades out by 9.95 s.

## Weakest shot / next
- Stop 2 leaves empty ground above and below the chat card; a slightly larger card (or the logo small above it) would fill the frame.
- The site address is a placeholder (`www.yongar.example`, variable `site_url`).

## Cut to 5 s (owner's request)
- Root and film now 5 s; the frames are the first 5 s of the 10 s cut, unchanged. New logo ("יונגר, סוכן ארונות") and new song.
- Music: seconds 11-15 of the new song only (`data-media-start="11"`, 4 s, 0.4 s fade). Measured against the source: identical loudness per half second; 4-5 s is silent.
- Render `renders/yongar-promo-5s.mp4`: 1080×1920, 5.0 s, 1.4 MB. The 10 s render is kept as `renders/yongar-promo.mp4` (old logo and song).
- Open: the film now ends while Noa is typing (her answer came at 5.3 s) and without the end card.

## 11 s cut (owner's request: the whole "יונגר, יונגר, אין כזה נגר כבר" line)
- Lyrics located by a local whisper transcription (medium, Hebrew): "יונגר" from ~8.3 s, "כבר" ends ~19.3 s in the new song.
- Music `data-media-start="8.3"`, 11 s, 0.3 s fade. Per-second loudness identical to the source over 8.3-19.3 s.
- Root and film 11 s: the 10 s film plus a 1 s hold on the end card. Render `renders/yongar-promo-11s.mp4`, 11.0 s, 2.6 MB. End frame checked (new logo, CTA, address).
- The wardrobe hits were timed to the old song; with the new song they no longer land on beats.
