# Plan: night lighting (task 1)

Plan approved by user: 2026-12-20

## Request and story
Task 1 from TASKS.md: a "Lighting" switch in the designer. Warm LED strips under the shelves, the room dims, and when a door opens the light inside turns on gradually.
Done when: the switch works; no FPS drop on a normal laptop; the animation is off under `prefers-reduced-motion`.
The user saw a prototype on 2026-12-20 and said it looks good.

## Requirements
- Exists: `frontend/js/viewer3d.js` (lights, door animation, mode), `designer.js` (view settings `mode`, `doorsOpen`), `designer.html` (tool row), motion setting from `a11y.js` (branch `feat/accessibility`).
- Must not change: design data, price, `domain.apply_op()`, the lines view.

## Decisions (approved)
1. Stacked on `feat/accessibility` (needs its motion setting). Moves onto `dev` after that branch is merged.
2. Cheap drawing: emissive strips, a painted glow on the back wall, one warm light inside (constant light count).
3. Lines view: no lighting.
4. Inside light follows how far the doors are open; with no doors it is immediate.
5. Off by default, not remembered.
6. View setting only: never through `apply_op`, never changes the price.
7. Reduced motion or the site's "stop motion": the switch is instant.

## Files
`frontend/js/viewer3d.js`, `frontend/js/designer.js`, `frontend/designer.html`, `frontend/css/designer.css`, `e2e/tests/light.spec.js`, `e2e/playwright.config.js` (backend folder override for tests), `docs/night-lighting/STD.md`, `docs/night-lighting/STR.md`.

## Test scenarios (STD)
LIGHT-01 toggle and aria-pressed · LIGHT-02 keyboard · LIGHT-03 stage darker and LEDs visible · LIGHT-04 doors link, no-doors immediate · LIGHT-05 lines view unlit · LIGHT-06 state survives a design change · LIGHT-07 reduced motion instant · LIGHT-08 no overflow at 320px, axe and text contrast in light and dark · LIGHT-09 price and design data unchanged · LIGHT-10 FPS: lighting on within 10% of off, relative measurement.

## Open questions
None. `backend/app/domain.py` is not touched; tests use the backend from a clean `dev` copy.
