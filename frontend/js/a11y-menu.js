// Accessibility menu: text size, high contrast, stop motion, and a link to the accessibility statement.
import { announce, modal } from "./ui.js";

const GROUPS = [
  { key: "text", title: "גודל טקסט", opts: [[100, "100%"], [125, "125%"], [150, "150%"]] },
  { key: "contrast", title: "ניגודיות", opts: [["normal", "ניגודיות רגילה"], ["high", "ניגודיות גבוהה"]] },
  { key: "motion", title: "תנועה", opts: [["normal", "אנימציות פועלות"], ["reduce", "עצירת אנימציות"]] },
];

export function initA11yMenu(button) {
  if (!button || !window.a11yPrefs) return;
  button.addEventListener("click", () => modal(`<h2>נגישות</h2>
    ${GROUPS.map((g) => `<div class="section" role="group" aria-labelledby="a11y-${g.key}">
      <h3 id="a11y-${g.key}" style="font-size:1rem">${g.title}</h3>
      <div class="chips">${g.opts.map(([v, l]) => `<button type="button" class="chip" data-k="${g.key}" data-v="${v}">${l}</button>`).join("")}</div></div>`).join("")}
    <p style="margin-top:18px"><a href="accessibility.html">הצהרת נגישות</a></p>
    <div class="row"><button class="btn" type="button" data-reset>איפוס</button><button class="btn primary" type="button" data-close>סגירה</button></div>`,
  (el, close) => {
    const sync = () => {
      const p = window.a11yPrefs.get();
      el.querySelectorAll("[data-k]").forEach((b) => b.setAttribute("aria-pressed", String(String(p[b.dataset.k]) === b.dataset.v)));
    };
    el.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => {
      const p = window.a11yPrefs.get();
      p[b.dataset.k] = b.dataset.k === "text" ? Number(b.dataset.v) : b.dataset.v;
      window.a11yPrefs.save(p);
      sync();
      announce(`${b.textContent} הופעל`);
    }));
    el.querySelector("[data-reset]").addEventListener("click", () => { window.a11yPrefs.save({ ...window.a11yPrefs.DEFAULTS }); sync(); announce("ההגדרות אופסו"); });
    el.querySelector("[data-close]").addEventListener("click", () => close(null));
    sync();
  }));
}
