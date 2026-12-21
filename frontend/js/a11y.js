// Accessibility settings (display options for visitors). Complements the accessible markup; it does not replace it.
// Settings persist in localStorage and are applied as classes on <html> as soon as this module loads.
const KEY = "nagaria-a11y";
export const OPTIONS = [
  { id: "contrast", label: "ניגודיות גבוהה" },
  { id: "links", label: "הדגשת קישורים" },
  { id: "font", label: "גופן קריא" },
  { id: "spacing", label: "ריווח טקסט מוגדל" },
  { id: "focus", label: "מסגרת פוקוס מודגשת" },
  { id: "cursor", label: "סמן עכבר גדול" },
  { id: "motion", label: "עצירת אנימציות" },
];
const SIZES = [0, 1, 2, 3];  // 100%, 115%, 130%, 150%
const root = document.documentElement;

let state = { size: 0, on: [] };
try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { /* corrupt value: use defaults */ }

function apply() {
  OPTIONS.forEach((o) => root.classList.toggle(`a11y-${o.id}`, state.on.includes(o.id)));
  SIZES.forEach((n) => root.classList.toggle(`a11y-size-${n}`, state.size === n));
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable: settings last for this page only */ }
}
apply();

export const motionStopped = () => state.on.includes("motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;

let panel, opener;
function say(text) { const n = panel.querySelector("[data-a11y-status]"); n.textContent = ""; setTimeout(() => { n.textContent = text; }, 30); }

function render() {
  panel.querySelectorAll("[data-opt]").forEach((b) => b.setAttribute("aria-pressed", String(state.on.includes(b.dataset.opt))));
  panel.querySelector("[data-size-label]").textContent = `${[100, 115, 130, 150][state.size]}%`;
  panel.querySelector('[data-size="-1"]').disabled = state.size === 0;
  panel.querySelector('[data-size="1"]').disabled = state.size === SIZES.length - 1;
}

function build() {
  panel = document.createElement("section");
  panel.id = "a11y-panel";
  panel.className = "a11y-panel";
  panel.setAttribute("aria-labelledby", "a11y-title");
  panel.hidden = true;
  panel.innerHTML = `<div class="a11y-head"><h2 id="a11y-title">הגדרות נגישות</h2>
      <button type="button" class="btn sm" data-a11y-close>סגירה</button></div>
    <div class="a11y-row"><span id="a11y-size-label">גודל טקסט</span><div class="counter" role="group" aria-labelledby="a11y-size-label">
      <button type="button" data-size="-1" aria-label="הקטנת טקסט">−</button><output data-size-label></output>
      <button type="button" data-size="1" aria-label="הגדלת טקסט">+</button></div></div>
    <div class="a11y-opts">${OPTIONS.map((o) => `<button type="button" class="chip soft" data-opt="${o.id}" aria-pressed="false">${o.label}</button>`).join("")}</div>
    <div class="a11y-foot"><button type="button" class="btn sm" data-a11y-reset>איפוס הגדרות</button>
      <a href="accessibility.html">הצהרת נגישות</a></div>
    <p class="sr-only" role="status" data-a11y-status></p>`;
  panel.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.matches("[data-a11y-close]")) return close();
    if (t.dataset.size) { state.size = Math.min(SIZES.length - 1, Math.max(0, state.size + Number(t.dataset.size))); say(`גודל טקסט ${[100, 115, 130, 150][state.size]} אחוז`); }
    else if (t.dataset.opt) {
      const on = !state.on.includes(t.dataset.opt);
      state.on = on ? [...state.on, t.dataset.opt] : state.on.filter((x) => x !== t.dataset.opt);
      say(`${OPTIONS.find((o) => o.id === t.dataset.opt).label}: ${on ? "פעיל" : "כבוי"}`);
    } else if (t.matches("[data-a11y-reset]")) { state = { size: 0, on: [] }; say("ההגדרות אופסו"); }
    apply();
    render();
  });
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  document.body.append(panel);
}

function open(button) {
  if (!panel) build();
  opener = button;
  panel.hidden = false;
  document.querySelectorAll("[data-a11y-open]").forEach((b) => b.setAttribute("aria-expanded", "true"));
  render();
  panel.querySelector("button")?.focus();
}
function close() {
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  document.querySelectorAll("[data-a11y-open]").forEach((b) => b.setAttribute("aria-expanded", "false"));
  opener?.focus();
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a11y-open]");
  if (b) { panel && !panel.hidden ? close() : open(b); return; }
  if (panel && !panel.hidden && !e.target.closest("#a11y-panel")) close();
});
