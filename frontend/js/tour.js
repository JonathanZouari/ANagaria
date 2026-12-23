// Guided tours: one highlighted element at a time with a Hebrew bubble (next / previous / skip).
// Seen tours are kept in this browser and, for signed-in users, on the server (so they do not return on another device).
import { api, auth } from "./api.js";
import { announce } from "./ui.js";
import { FEATURES, INTROS } from "./tours.js";

const KEY = "tours";  // { seen: [ids], off: true } — off stops tours from opening by themselves (set by the e2e fixtures)

function readLocal() { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } }

function writeLocal(ids) {
  const s = readLocal();
  s.seen = [...new Set([...(s.seen || []), ...ids])];
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: shown again next visit */ }
}

/** Seen ids from this browser and the server. Ids seen as a guest are copied to the account. */
async function seenIds() {
  const seen = new Set(readLocal().seen || []);
  if (!auth.token) return seen;
  try {
    const server = (await api("/tours/seen")).seen;
    const missing = [...seen].filter((id) => !server.includes(id));
    server.forEach((id) => seen.add(id));
    writeLocal(server);
    if (missing.length) api("/tours/seen", { method: "POST", body: { ids: missing.slice(0, 50) } }).catch(() => {});
  } catch { /* offline: this browser's list is enough */ }
  return seen;
}

function markSeen(ids) {
  writeLocal(ids);
  if (auth.token) api("/tours/seen", { method: "POST", body: { ids } }).catch(() => {});
}

const shown = (el) => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";

/** Runs one tour. Resolves when it is finished or skipped. */
export function runTour(steps) {
  const list = steps.filter((s) => !s.sel || shown(document.querySelector(s.sel)));
  if (!list.length || document.querySelector(".tour")) return Promise.resolve();
  announce("");  // creates the live region before the rest of the page goes inert
  return new Promise((resolve) => {
    const opener = document.activeElement;
    const root = document.createElement("div");
    root.className = "tour";
    root.innerHTML = `<div class="tour-hole" aria-hidden="true"></div>
      <div class="tour-tip" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
        <p class="tour-count" id="tour-count"></p><h2 id="tour-title"></h2><p id="tour-text"></p>
        <div class="tour-btns"><button class="btn sm ghost" type="button" data-skip>דלג על ההדרכה</button>
          <span></span><button class="btn sm" type="button" data-prev>הקודם</button><button class="btn sm primary" type="button" data-next></button></div>
      </div>`;
    const tip = root.querySelector(".tour-tip"), hole = root.querySelector(".tour-hole");
    const [prev, next] = [root.querySelector("[data-prev]"), root.querySelector("[data-next]")];
    const muted = [...document.body.children].filter((c) => !c.inert && c.id !== "sr-live");
    let i = 0;

    function place() {
      const step = list[i], el = step.sel && document.querySelector(step.sel);
      const vw = innerWidth, vh = innerHeight, gap = 12;
      if (!el) {
        hole.hidden = true;
        Object.assign(tip.style, { top: `${Math.max(16, (vh - tip.offsetHeight) / 2)}px`, left: `${Math.max(16, (vw - tip.offsetWidth) / 2)}px` });
        return;
      }
      const r = el.getBoundingClientRect(), pad = 6;
      hole.hidden = false;
      Object.assign(hole.style, { top: `${r.top - pad}px`, left: `${r.left - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      const h = tip.offsetHeight, w = tip.offsetWidth;
      // Below the element if it fits, else above, else beside it (a tall element such as the filters), else over its top.
      let top, left = Math.min(Math.max(16, r.right - w), vw - w - 16);  // RTL: line up with the element's right edge
      if (r.bottom + pad + gap + h <= vh) top = r.bottom + pad + gap;
      else if (r.top - pad - gap - h >= 0) top = r.top - pad - gap - h;
      else {
        top = Math.max(16, Math.min(r.top + 16, vh - h - 16));
        if (r.left - pad - gap - w >= 16) left = r.left - pad - gap - w;
        else if (r.right + pad + gap + w <= vw - 16) left = r.right + pad + gap;
      }
      Object.assign(tip.style, { top: `${top}px`, left: `${Math.max(16, left)}px` });
    }

    function show(n) {
      i = n;
      const step = list[i], el = step.sel && document.querySelector(step.sel);
      el?.scrollIntoView({ block: "nearest", inline: "nearest" });
      root.querySelector("#tour-count").textContent = `${i + 1} מתוך ${list.length}`;
      root.querySelector("#tour-title").textContent = step.title;
      root.querySelector("#tour-text").textContent = step.text;
      prev.disabled = i === 0;
      next.textContent = i === list.length - 1 ? "סיום" : "הבא";
      place();
      next.focus();
      announce(`הדרכה, ${i + 1} מתוך ${list.length}. ${step.title}. ${step.text}`);
    }

    function close() {
      root.remove();
      muted.forEach((c) => { c.inert = false; });
      removeEventListener("resize", place);
      removeEventListener("scroll", place, true);
      if (opener?.isConnected) opener.focus?.();
      resolve();
    }

    next.addEventListener("click", () => (i === list.length - 1 ? close() : show(i + 1)));
    prev.addEventListener("click", () => { if (i > 0) show(i - 1); });
    root.querySelector("[data-skip]").addEventListener("click", close);
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); return close(); }
      // RTL: left moves forward.
      if (e.key === "ArrowLeft" && e.target.tagName === "BUTTON") { e.preventDefault(); return i < list.length - 1 ? show(i + 1) : close(); }
      if (e.key === "ArrowRight" && e.target.tagName === "BUTTON") { e.preventDefault(); if (i > 0) show(i - 1); return; }
      if (e.key !== "Tab") return;
      const items = [...tip.querySelectorAll("button")].filter((b) => !b.disabled);
      const [first, last] = [items[0], items.at(-1)];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    addEventListener("resize", place);
    addEventListener("scroll", place, true);
    document.body.append(root);
    muted.forEach((c) => { c.inert = true; });
    show(0);
  });
}

/**
 * Wires the page's "הדרכה" button and, on a first visit, opens the page's intro tour.
 * A user who already took the intro gets the newest feature tour of this page they have not seen.
 */
export async function startTours(page) {
  const intro = INTROS[page];
  if (!intro) return;
  const features = FEATURES.filter((f) => f.page === page).map((f) => f.id);
  document.querySelectorAll("[data-tour]").forEach((b) => {
    b.hidden = false;
    b.onclick = async () => { await runTour(intro.steps); markSeen([intro.id, ...features]); };
  });
  if (readLocal().off) return;
  const seen = await seenIds();
  if (!seen.has(intro.id)) {
    await runTour(intro.steps);
    return markSeen([intro.id, ...features]);  // the intro already covers today's features
  }
  const feature = FEATURES.filter((f) => f.page === page && !seen.has(f.id)).at(-1);
  if (feature) { await runTour(feature.steps); markSeen([feature.id]); }
}
