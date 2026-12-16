// Accessibility layer shared by every page (ui.js imports it): skip link, screen-reader
// announcements and the floating settings menu. Settings are kept in localStorage.
const KEY = "a11y";
const DEFAULTS = { text: 100, contrast: false, links: false, still: false };
const TEXT_SIZES = [100, 115, 130, 150];
const TOGGLES = [["contrast", "ניגודיות גבוהה"], ["links", "הדגשת קישורים"], ["still", "עצירת אנימציות"]];

const load = () => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...DEFAULTS }; }
};
let settings = load();

function apply() {
  const root = document.documentElement;
  const set = (name, value) => (value ? root.setAttribute(name, value) : root.removeAttribute(name));
  set("data-a11y-text", settings.text !== 100 && String(settings.text));
  for (const [key] of TOGGLES) set(`data-a11y-${key}`, settings[key] && "on");
  window.dispatchEvent(new Event("a11y-change"));
}

function update(patch) {
  settings = { ...settings, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode: keep for this page only */ }
  apply();
}

export const motionOff = () => settings.still || matchMedia("(prefers-reduced-motion: reduce)").matches;

// One live region that stays in the page, so screen readers hear text that is added later.
const live = document.createElement("div");
live.className = "sr-only";
live.setAttribute("role", "status");
live.dataset.a11yLive = "";
document.body.append(live);

export function announce(message) {
  live.textContent = "";
  setTimeout(() => { live.textContent = message; }, 100);
}

function skipLink() {
  const main = document.querySelector("main");
  if (!main) return;
  main.id ||= "main-content";
  main.tabIndex = -1;
  const a = document.createElement("a");
  a.className = "skip-link";
  a.href = `#${main.id}`;
  a.textContent = "דילוג לתוכן הראשי";
  a.addEventListener("click", (e) => { e.preventDefault(); main.focus(); main.scrollIntoView(); });
  document.body.prepend(a);
}

const ICON = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
  <circle cx="12" cy="4" r="1.6"/><path d="M4 8.5l8 1.5 8-1.5M12 10v5M12 15l-4 6M12 15l4 6"/></svg>`;

function menu() {
  const wrap = document.createElement("div");
  wrap.className = "a11y";
  wrap.innerHTML = `<button type="button" class="a11y-open" aria-expanded="false" aria-controls="a11y-panel" aria-label="תפריט נגישות" title="תפריט נגישות">${ICON}</button>
    <div class="a11y-panel" id="a11y-panel" role="group" aria-labelledby="a11y-title" hidden>
      <strong id="a11y-title">התאמות נגישות</strong>
      <span id="a11y-text-label">גודל תצוגה</span>
      <div class="seg" role="group" aria-labelledby="a11y-text-label">
        ${TEXT_SIZES.map((n) => `<button type="button" data-text="${n}">${n}%</button>`).join("")}</div>
      ${TOGGLES.map(([k, l]) => `<label class="switch"><input type="checkbox" data-toggle="${k}"> ${l}</label>`).join("")}
      <button type="button" class="btn sm" data-reset>איפוס ההגדרות</button>
      <a href="accessibility.html">הצהרת נגישות</a>
    </div>`;
  const opener = wrap.querySelector(".a11y-open"), panel = wrap.querySelector(".a11y-panel");
  const sync = () => {
    panel.querySelectorAll("[data-text]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.text) === settings.text)));
    panel.querySelectorAll("[data-toggle]").forEach((i) => { i.checked = settings[i.dataset.toggle]; });
  };
  const open = (on) => { panel.hidden = !on; opener.setAttribute("aria-expanded", String(on)); if (on) sync(); };
  opener.addEventListener("click", () => open(panel.hidden));
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.text) update({ text: Number(b.dataset.text) });
    if (b.hasAttribute("data-reset")) update(DEFAULTS);
    sync();
  });
  panel.addEventListener("change", (e) => {
    if (e.target.dataset.toggle) update({ [e.target.dataset.toggle]: e.target.checked });
  });
  wrap.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { open(false); opener.focus(); } });
  document.addEventListener("pointerdown", (e) => { if (!wrap.contains(e.target)) open(false); });
  wrap.addEventListener("focusout", (e) => { if (e.relatedTarget && !wrap.contains(e.relatedTarget)) open(false); });

  // The designer fills the whole screen, so the button sits in its header instead of covering the chat.
  const head = document.querySelector(".d-head");
  if (head) head.append(wrap);
  else { wrap.classList.add("floating"); document.body.append(wrap); }
}

apply();
// After the page script has built its header, so the skip link ends up first.
queueMicrotask(() => { menu(); skipLink(); });
