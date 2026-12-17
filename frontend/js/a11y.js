// Accessibility (ת"י 5568 / WCAG 2.0 AA): skip link and a display-settings menu on every page.
// Settings are kept in localStorage and applied as data attributes on <html>, which css/a11y.css reads.

const KEY = "a11y";
const TEXT_STEPS = [1, 1.15, 1.3];
const TOGGLES = [
  ["contrast", "ניגודיות גבוהה"],
  ["links", "הדגשת קישורים"],
  ["font", "גופן קריא"],
  ["motion", "עצירת אנימציות"],
];

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let prefs = load();

/** True when the user asked to stop motion, in the system settings or in this menu. */
export const reducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.a11yMotion === "on";

function apply() {
  const root = document.documentElement;
  const text = TEXT_STEPS[prefs.text || 0] || 1;
  if (text === 1) delete root.dataset.a11yText; else root.dataset.a11yText = "on";
  root.style.setProperty("--a11y-zoom", text);
  for (const [k] of TOGGLES) {
    const attr = "a11y" + k[0].toUpperCase() + k.slice(1);
    if (prefs[k]) root.dataset[attr] = "on"; else delete root.dataset[attr];
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode: settings last for this page only */ }
  apply();
}

function skipLink() {
  const main = document.querySelector("main");
  if (!main) return;
  if (!main.id) main.id = "main";
  main.tabIndex = -1;
  const a = document.createElement("a");
  a.className = "skip-link";
  a.href = `#${main.id}`;
  a.textContent = "דילוג לתוכן הראשי";
  document.body.prepend(a);
}

const ICON = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
  <circle cx="12" cy="4" r="2"/><path d="M4 8l8 2 8-2M12 10v5l-3 6M12 15l3 6"/></svg>`;

function menu() {
  const box = document.createElement("div");
  box.className = "a11y-menu";
  box.innerHTML = `<button type="button" class="a11y-toggle" aria-expanded="false" aria-controls="a11y-panel">${ICON}<span class="sr-only">הגדרות נגישות</span></button>
    <div class="a11y-panel" id="a11y-panel" role="region" aria-labelledby="a11y-title" hidden>
      <h2 id="a11y-title">הגדרות נגישות</h2>
      <div class="a11y-row" role="group" aria-label="גודל טקסט">
        <span aria-hidden="true">גודל טקסט</span>
        <button type="button" data-text="-1" aria-label="הקטנת טקסט">א-</button>
        <output id="a11y-text-val" aria-live="polite"></output>
        <button type="button" data-text="1" aria-label="הגדלת טקסט">א+</button>
      </div>
      ${TOGGLES.map(([k, l]) => `<button type="button" class="a11y-opt" data-opt="${k}" aria-pressed="false">${l}</button>`).join("")}
      <button type="button" class="a11y-opt" data-reset>איפוס הגדרות</button>
      <a href="accessibility.html">הצהרת נגישות</a>
    </div>`;
  const toggle = box.querySelector(".a11y-toggle");
  const panel = box.querySelector(".a11y-panel");
  const sync = () => {
    box.querySelector("#a11y-text-val").textContent = `${Math.round((TEXT_STEPS[prefs.text || 0] || 1) * 100)}%`;
    box.querySelector('[data-text="-1"]').disabled = !prefs.text;
    box.querySelector('[data-text="1"]').disabled = (prefs.text || 0) >= TEXT_STEPS.length - 1;
    box.querySelectorAll("[data-opt]").forEach((b) => b.setAttribute("aria-pressed", String(!!prefs[b.dataset.opt])));
  };
  const open = (on) => {
    panel.hidden = !on;
    toggle.setAttribute("aria-expanded", String(on));
    if (on) panel.querySelector("button")?.focus();
  };
  toggle.addEventListener("click", () => open(panel.hidden));
  box.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { open(false); toggle.focus(); } });
  document.addEventListener("click", (e) => { if (!box.contains(e.target)) open(false); });
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.text) prefs.text = Math.min(TEXT_STEPS.length - 1, Math.max(0, (prefs.text || 0) + Number(b.dataset.text)));
    else if (b.dataset.opt) prefs[b.dataset.opt] = !prefs[b.dataset.opt];
    else if ("reset" in b.dataset) prefs = {};
    save();
    sync();
    window.dispatchEvent(new Event("resize"));  // lets the 3D view refit after a text-size change
  });
  sync();
  // The designer is a full-screen tool: the menu sits in its top bar so it never covers the chat or the 3D view.
  const bar = document.querySelector(".d-head");
  if (bar) { box.classList.add("in-bar"); bar.append(box); } else document.body.append(box);
}

apply();
skipLink();
menu();
