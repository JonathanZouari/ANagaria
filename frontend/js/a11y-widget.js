// Accessibility widget: user-controlled display preferences (text size, contrast, link emphasis, readable font,
// text spacing, no motion). It supplements the accessible code of the site, it does not replace it.
// Storage: ONLY display preferences, under the single key "a11y-prefs". Never touches "token" or "user".
const KEY = "a11y-prefs";
const ZOOMS = [0.9, 1, 1.15, 1.3, 1.5];
const DEFAULTS = { zoom: 1, contrast: "normal", links: false, font: false, spacing: false, motion: false };
const CONTRAST_CLASSES = { high: "a11y-contrast", dark: "a11y-contrast-dark" };

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    const p = { ...DEFAULTS };
    if (ZOOMS.includes(raw.zoom)) p.zoom = raw.zoom;
    if (["normal", "high", "dark"].includes(raw.contrast)) p.contrast = raw.contrast;
    for (const k of ["links", "font", "spacing", "motion"]) if (typeof raw[k] === "boolean") p[k] = raw[k];
    return p;
  } catch { return { ...DEFAULTS }; }
}

function save(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable: preferences last for this page only */ }
}

export function applyPrefs(p) {
  const root = document.documentElement;
  root.style.setProperty("--a11y-zoom", String(p.zoom));
  root.classList.toggle("a11y-contrast", p.contrast === "high");
  root.classList.toggle("a11y-contrast-dark", p.contrast === "dark");
  root.classList.toggle("a11y-links", p.links);
  root.classList.toggle("a11y-font", p.font);
  root.classList.toggle("a11y-spacing", p.spacing);
  root.classList.toggle("a11y-motion", p.motion);
}

let prefs = load();
applyPrefs(prefs);  // runs on import, before the first paint of the page content

/** True when the user asked for no motion, in the widget or in the operating system. */
export const motionOff = () => document.documentElement.classList.contains("a11y-motion")
  || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

const ICON = `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
  <circle cx="12" cy="4.5" r="2.2"/><path d="M5 8.5h14v2.2h-5.4v3.1l2.2 6.7h-2.3L12 15.2l-1.5 5.3H8.2l2.2-6.7v-3.1H5z"/></svg>`;

export function mountA11yWidget(parent) {
  if (!parent || parent.querySelector(".a11y-wrap")) return;
  const wrap = el("span", { class: "a11y-wrap" });
  const btn = el("button", { type: "button", class: "a11y-btn", "aria-expanded": "false", "aria-controls": "a11y-panel", "aria-label": "הגדרות נגישות" });
  btn.innerHTML = ICON;
  const panel = el("div", { id: "a11y-panel", class: "a11y-panel", role: "dialog", "aria-label": "הגדרות נגישות", hidden: "" });
  wrap.append(btn, panel);
  parent.append(wrap);

  const toggles = [["links", "הדגשת קישורים"], ["font", "גופן קריא"], ["spacing", "ריווח טקסט"], ["motion", "עצירת אנימציות"]];
  const contrasts = [["normal", "רגילה"], ["high", "גבוהה"], ["dark", "כהה"]];

  function set(patch) { prefs = { ...prefs, ...patch }; save(prefs); applyPrefs(prefs); draw(); }

  function draw() {
    const active = panel.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const zi = ZOOMS.indexOf(prefs.zoom);
    const group = (title, ...kids) => el("div", { class: "a11y-group", role: "group", "aria-label": title }, el("strong", {}, title), el("div", { class: "a11y-row" }, ...kids));
    const b = (label, key, attrs = {}) => el("button", { type: "button", "data-key": key, ...attrs }, label);

    const zoomOut = b("הקטנה", "zoom-out", zi <= 0 ? { disabled: "" } : {});
    const zoomIn = b("הגדלה", "zoom-in", zi >= ZOOMS.length - 1 ? { disabled: "" } : {});
    const zoomLabel = el("span", { class: "a11y-val", role: "status" }, `${Math.round(prefs.zoom * 100)}%`);
    zoomOut.onclick = () => set({ zoom: ZOOMS[zi - 1] });
    zoomIn.onclick = () => set({ zoom: ZOOMS[zi + 1] });

    const contrastBtns = contrasts.map(([v, label]) => {
      const x = b(label, `contrast-${v}`, { "aria-pressed": String(prefs.contrast === v) });
      x.onclick = () => set({ contrast: v });
      return x;
    });
    const toggleBtns = toggles.map(([k, label]) => {
      const x = b(label, `t-${k}`, { "aria-pressed": String(prefs[k]) });
      x.onclick = () => set({ [k]: !prefs[k] });
      return x;
    });
    const reset = b("איפוס הגדרות", "reset", { class: "a11y-reset" });
    reset.onclick = () => set({ ...DEFAULTS });
    const close = b("סגירה", "close", { class: "a11y-close" });
    close.onclick = () => toggle(false);

    const statement = el("a", { href: "accessibility.html" }, "הצהרת נגישות");
    panel.replaceChildren(
      el("h2", { class: "a11y-title" }, "הגדרות נגישות"),
      group("גודל טקסט", zoomOut, zoomLabel, zoomIn),
      group("ניגודיות", ...contrastBtns),
      group("התאמות תצוגה", ...toggleBtns),
      el("div", { class: "a11y-row a11y-foot" }, reset, close),
      el("p", { class: "a11y-note" }, statement),
    );
    if (active) panel.querySelector(`[data-key="${active}"]`)?.focus();
  }

  function toggle(open, refocus = true) {
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (open) { draw(); panel.querySelector("button:not([disabled])")?.focus(); } else if (refocus) btn.focus();
  }

  btn.onclick = () => toggle(panel.hidden);
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); toggle(false); } });
  // composedPath() is fixed at dispatch time, so clicks on buttons that draw() has already replaced still count as inside.
  document.addEventListener("click", (e) => { if (!panel.hidden && !e.composedPath().includes(wrap)) toggle(false, false); });
}
