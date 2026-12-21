# STD: night lighting (LIGHT)

Scope: the "תאורת לילה" switch in the designer (3D stage): dimmed room, warm LED strips and glow, inside light that follows the doors, lines view unlit, reduced motion, accessibility, price untouched, performance.
Out of scope: backend, pricing, design data (must stay untouched, see LIGHT-09); a real screen reader; a real laptop FPS check (manual, LIGHT-10).
Source of scenarios: the approved plan `docs/plans/feat-night-lighting.md` and the review requirements (LIGHT-11..13). They were written from the requirements, not from the code.

Run: `cd e2e && $env:E2E_BACKEND_DIR="../../ANagaria-team/backend"; npx playwright test tests/light.spec.js --workers=1` (the clean backend copy is needed while `backend/app/domain.py` has an uncommitted edit).

Hooks used by the tests: `#light-btn` (aria-pressed), `#stage` attributes `data-light` (on/off), `data-light-level` and `data-light-inside` (0..1, follow the animation), `#doors-btn`, `[data-mode]`, `#announce`, `#price`.

| ID | Scenario | Action | Expected result | Type | Test |
|---|---|---|---|---|---|
| LIGHT-01 | Fresh designer page | Press the switch on, then off; reload | Off by default, aria-pressed follows, stage state follows, announcements "תאורת לילה הופעלה" / "תאורת לילה כובתה"; off again after reload (not remembered) | auto | light.spec.js: LIGHT-01 (2 tests) |
| LIGHT-02 | Keyboard only | Tab to the switch, Space, Enter | Operable, focus stays on the switch, visible focus outline | auto | LIGHT-02 |
| LIGHT-03 | Lighting on versus off, same view | Switch on, capture the canvas | Clearly darker (mean luminance < 75% of off), bright warm LED pixels present; switching off restores the look | auto | LIGHT-03 |
| LIGHT-04 | Hinged doors open / closing | Toggle doors with lighting on | Inside light moves gradually (intermediate values, monotonic) in both directions; room stays dark | auto | LIGHT-04 (gradual) |
| LIGHT-04 | No doors | Toggle lighting | Inside light equals room light at every frame | auto | LIGHT-04 (no doors) |
| LIGHT-04 | Doors closed, then lighting on | Order of clicks reversed | Inside stays dark | auto | LIGHT-04 (closed doors) |
| LIGHT-05 | Lines view | Switch on in lines view | Pixels unchanged, stage state stays off; returning to wood shows the light | auto | LIGHT-05 |
| LIGHT-06 | Design edits | Change height, next/prev step, material, doors | Switch and stage keep the lighting state | auto | LIGHT-06 |
| LIGHT-07 | prefers-reduced-motion: reduce | Toggle light and doors | Final value in the same task as the click, no intermediate frames | auto | LIGHT-07 (OS setting) |
| LIGHT-07 | Site setting "stop animations" in the accessibility panel | Enable, toggle light | Same, instant | auto | LIGHT-07 (site setting) |
| LIGHT-07 | No reduced motion (control) | Toggle light | Level not final at click, passes through intermediate values | auto | LIGHT-07 (control) |
| LIGHT-08 | Light and dark theme | axe (wcag2a/aa, 2.1, best-practice) with lighting on | No violations | auto | LIGHT-08 axe x2 |
| LIGHT-08 | Light and dark theme | Stage hint text over the dimmed scene | Contrast >= 4.5:1 against the real pixels behind it | auto | LIGHT-08 hint x2 |
| LIGHT-08 | Light and dark theme | Switch label | Contrast >= 4.5:1, size >= 24px | auto | LIGHT-08 switch x2 |
| LIGHT-08 | 320px width | Switch on | No horizontal scroll, switch not covered | auto | LIGHT-08 320px |
| LIGHT-08 | 1100, 1280, 1440px | Inspect tool row | No tool button covered (regression TOOLS-01) | auto | LIGHT-08 tools |
| LIGHT-08 | RTL | Hebrew RTL page is the whole suite's setting (locale he-IL) | Layout checks above hold | auto | covered by the above, no separate test |
| LIGHT-09 | Any design | Toggle lighting several times, also in lines view | No mutating API call, no price or operation request, price and design text unchanged, URL unchanged | auto | LIGHT-09 |
| LIGHT-10 | Same design, lighting off versus on | requestAnimationFrame counted for 3 s windows, 7 alternating rounds | Median FPS on >= 90% of off | auto (relative) | LIGHT-10 |
| LIGHT-10 | A normal laptop, real GPU | Open the designer, switch lighting on, rotate the model, watch smoothness | No visible stutter | manual | gap (manual-pending) |
| LIGHT-11 | Light never switched on, then on, then off | Screenshot the stage before and after | Pixel-identical (no LED strips or glow left over); control: on really differs | auto | LIGHT-11 |
| LIGHT-12 | Lines view | Switch on | Announcement "תאורת הלילה תוצג במבט עץ"; after returning to wood the light is on and LEDs visible | auto | LIGHT-12 |
| LIGHT-13 | Walk-in (?category=walkin) | Switch on, then off | No page or console errors, stage state correct, LEDs visible | auto | LIGHT-13 |

Known limit of LIGHT-11: it proves the view returns to the original after use. It cannot detect strips that are drawn in the default view from the very start, because there is no strip-free reference image; that case is covered by the code review only.
Manual steps for LIGHT-10: open `/designer.html?category=wardrobe` on a normal laptop with real graphics, enable the browser's FPS meter (Chrome DevTools, Rendering, "Frame Rendering Stats"), note the FPS with lighting off and on while rotating the model, and compare; on must stay within 10% of off.
