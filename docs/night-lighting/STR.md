# STR: night lighting (LIGHT)

- Date: 2026-12-21
- Branch: feat/night-lighting, base commit ac07d3a plus uncommitted feature changes (frontend/js/viewer3d.js, designer.js, designer.html, designer.css, e2e/playwright.config.js)
- Run by: QA agent (roles 6 and 7)
- Environment: Windows 10 Pro, Google Chrome (Playwright channel chrome), locale he-IL, workers 1. Backend: clean copy at `C:\ANagaria-team\backend` (`E2E_BACKEND_DIR=../../ANagaria-team/backend`) because `backend/app/domain.py` in the repo has a stray uncommitted edit. Test ports 8010 and 5183.

## Results (from the real run: `light.spec.js` 25 passed, 0 failed, 5.1 min)

| ID | Result | Note |
|---|---|---|
| LIGHT-01 | passed | 2 tests, including exact announcements |
| LIGHT-02 | passed | |
| LIGHT-03 | passed | |
| LIGHT-04 | passed | 3 tests (gradual both ways, no doors, closed doors) |
| LIGHT-05 | passed | |
| LIGHT-06 | passed | |
| LIGHT-07 | passed | 3 tests (OS setting, site setting, control without reduced motion) |
| LIGHT-08 | passed | 8 tests (axe x2, hint contrast x2, switch contrast and size x2, 320px, tool row) |
| LIGHT-09 | passed | |
| LIGHT-10 (automated, relative) | passed | see measurement below |
| LIGHT-10 (normal laptop) | manual-pending | steps in STD.md; not done by QA |
| LIGHT-11 | passed | see limit below |
| LIGHT-12 | passed | |
| LIGHT-13 | passed | |

Full e2e suite (all spec files, same environment): 112 passed, 0 failed, 9.5 min. No regression in the existing 87 tests.

## LIGHT-10 measurement
Method: `requestAnimationFrame` frames counted over 3000 ms windows after a 1500 ms warm-up, 7 alternating rounds (off, on, off, on...), same design (wardrobe, doors open, 1280x800), median compared.
Machine: this Windows PC, Chrome headless, renderer ANGLE (NVIDIA GeForce GT 740, Direct3D11), so a real GPU, not software.
Numbers: off [59.9, 59.8, 59.6, 59.7, 59.7, 59.6, 58.8] median 59.7; on [58.9, 59.8, 60.0, 59.9, 59.1, 59.7, 59.3] median 59.7; ratio on/off 1.000 (threshold 0.9).
Reading: both runs sit at the 60 FPS display cap, so this shows lighting does not push the frame time over the 16.7 ms budget on this GPU; it does not measure headroom. The ratio is the judged value, headless absolute FPS is not a claim about a user's laptop. The "normal laptop" check stays manual-pending.

## Mutation proof (product file restored byte for byte after each; sha256 of frontend/js/viewer3d.js verified equal to the original, 0176a422...354be, and `git status` shows the same modified set as before)

| Mutation (temporary, in viewer3d.js) | Test run | Result |
|---|---|---|
| Inside light ignores the doors (`inside = night`) | LIGHT-04 | killed: 2 of 3 tests failed (gradual, closed doors) |
| Lines view lit (`night = this.lightT`) | LIGHT-05 | killed: failed |
| Reduced motion ignored (`reduced = () => false`) | LIGHT-07 | killed: 2 of 3 failed (the control test correctly still passes) |
| Strips and glow always visible (`visible = true`) | LIGHT-11 | SURVIVED: passed |
| Strips and glow stay visible after the first switch-on | LIGHT-11 | killed: failed with differing pixels |

The survivor is a real limit of LIGHT-11 as specified (compare before first use with after use): if the strips were visible from page load, both screenshots contain them. Closing it needs a strip-free reference, which the tests cannot get without product code. It is recorded as a known gap, not a pass for that case.

## Open defects
None found by the tests.

## Gaps and open items
- LIGHT-10 on a normal laptop: manual-pending.
- LIGHT-11: cannot detect strips drawn in the default view from the start (see above); review only.
- Screen reader behaviour of the announcements is not tested with a real screen reader (live region text is asserted).
- Reviewer findings: QA was not given a list of reviewer findings to close; the lead must confirm none are open.
- Backend pytest was not run by QA (no backend change in the feature; `domain.py` stray edit is outside this feature).

QA sign-off: granted for all automated scenarios (conditional on no open reviewer finding and on the manual LIGHT-10 laptop check, which stays pending).

## Review findings
The code review, deep review and security review ran on the first version. All findings were fixed before this run: strips and glow hidden while the light is off, one inside light at the centre of the wardrobe with a range scaled to its size, an announcement in the lines view, cached stage colour and fewer per-frame writes, a documented fixed hint colour with a smooth change, and a light refresh in `setDoors`. Not changed: none open. Security review: no findings.
