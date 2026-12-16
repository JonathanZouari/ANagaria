// Accessibility menu on every page: text size, high contrast, highlighted links, no animations. Saved in this browser.
// It adds to the built-in accessibility of the pages, it does not replace it.
const KEY = "a11y";
const SIZES = { 1: "רגיל", 1.2: "גדול", 1.4: "גדול מאוד" };
const FLAGS = { contrast: "ניגודיות גבוהה", links: "הדגשת קישורים", still: "עצירת אנימציות" };
const root = document.documentElement;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    return { size: SIZES[saved.size] ? saved.size : 1, ...Object.fromEntries(Object.keys(FLAGS).map((f) => [f, saved[f] === true])) };
  } catch { return { size: 1 }; }
}
let prefs = load();

const button = document.createElement("button");
button.type = "button";
button.className = "a11y-btn";
button.setAttribute("aria-label", "תפריט נגישות");
button.innerHTML = `<span aria-hidden="true">♿</span>`;

// Native popover: closes on Escape or a click outside, and returns focus to the button.
const menu = document.createElement("div");
menu.className = "a11y-menu";
menu.popover = "auto";
menu.setAttribute("role", "dialog");
menu.setAttribute("aria-labelledby", "a11y-title");
menu.innerHTML = `<h2 id="a11y-title">נגישות</h2>
  <p id="a11y-size">גודל טקסט</p>
  <div class="seg" role="group" aria-labelledby="a11y-size">${Object.entries(SIZES).map(([v, l]) => `<button type="button" data-size="${v}">${l}</button>`).join("")}</div>
  ${Object.entries(FLAGS).map(([f, l]) => `<label class="switch"><input type="checkbox" data-flag="${f}"> ${l}</label>`).join("")}
  <div class="row"><button type="button" class="btn sm" data-reset>איפוס</button><button type="button" class="btn sm" data-close>סגירה</button></div>
  <a href="accessibility.html">הצהרת נגישות</a>`;
button.popoverTargetElement = menu;

function apply() {
  root.style.setProperty("--fs", prefs.size);
  Object.keys(FLAGS).forEach((f) => root.classList.toggle(`a11y-${f}`, !!prefs[f]));
  menu.querySelectorAll("[data-size]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.size) === Number(prefs.size))));
  menu.querySelectorAll("[data-flag]").forEach((i) => { i.checked = !!prefs[i.dataset.flag]; });
  window.dispatchEvent(new Event("a11ychange"));  // the 3D view copies its colors from the page
}

function set(next) {
  prefs = next;
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* storage blocked: works until the page closes */ }
  apply();
}

menu.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b?.dataset.size) set({ ...prefs, size: Number(b.dataset.size) });
  if (b?.hasAttribute("data-reset")) set({ size: 1 });
  if (b?.hasAttribute("data-close")) menu.hidePopover();
});
menu.addEventListener("change", (e) => { if (e.target.dataset.flag) set({ ...prefs, [e.target.dataset.flag]: e.target.checked }); });

const bar = document.querySelector(".d-head");  // the designer fills the screen, so the button sits in its header
if (bar) bar.append(button, menu);
else document.querySelector("main").before(button, menu);
apply();
