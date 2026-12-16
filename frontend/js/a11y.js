// Accessibility menu. A classic script in <head>: saved preferences apply before first paint, with no flash.
(() => {
  const KEY = "a11y", root = document.documentElement;
  const TOGGLES = [["contrast", "ניגודיות גבוהה"], ["links", "הדגשת קישורים"], ["font", "גופן קריא וריווח"], ["motion", "עצירת אנימציות"]];
  const SIZES = [["", "רגיל"], ["125", "125%"], ["150", "150%"]];

  const read = () => {
    try {
      const p = JSON.parse(localStorage.getItem(KEY));
      return p && typeof p === "object" ? p : {};
    } catch { return {}; }  // storage blocked or corrupted: start from the defaults
  };
  let prefs = read();

  function apply() {
    ["text", ...TOGGLES.map(([k]) => k)].forEach((k) => {
      if (prefs[k]) root.setAttribute(`data-a11y-${k}`, prefs[k]);
      else root.removeAttribute(`data-a11y-${k}`);
    });
  }

  function save(next) {
    prefs = next;
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* still applies to this page */ }
    apply();
    window.dispatchEvent(new Event("a11ychange"));  // the 3D viewer reads its colors from CSS once
  }

  function build() {
    const box = document.createElement("div");
    box.className = "a11y";
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", "נגישות");
    box.innerHTML = `<button type="button" class="a11y-btn" aria-label="תפריט נגישות" aria-expanded="false" aria-controls="a11y-panel">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="4" r="1.6" fill="currentColor"/><path d="M5 8.5l7 1.5 7-1.5M12 10v5M12 15l-3 6M12 15l3 6"/></svg></button>
      <div class="a11y-panel" id="a11y-panel" hidden>
        <h2>התאמות נגישות</h2>
        <fieldset><legend>גודל טקסט</legend><div class="seg">${SIZES.map(([v, l]) =>
          `<button type="button" data-a11y-size="${v}">${l}</button>`).join("")}</div></fieldset>
        ${TOGGLES.map(([k, l]) => `<label class="switch"><input type="checkbox" data-a11y-toggle="${k}"> ${l}</label>`).join("")}
        <button type="button" class="btn" data-a11y-reset>איפוס ההתאמות</button>
        <a href="accessibility.html">הצהרת נגישות</a>
      </div>`;
    const button = box.querySelector(".a11y-btn"), panel = box.querySelector(".a11y-panel");

    const sync = () => {
      box.querySelectorAll("[data-a11y-size]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.a11ySize === (prefs.text || ""))));
      box.querySelectorAll("[data-a11y-toggle]").forEach((i) => { i.checked = prefs[i.dataset.a11yToggle] === "on"; });
    };
    const open = (on) => { panel.hidden = !on; button.setAttribute("aria-expanded", String(on)); };

    button.addEventListener("click", () => open(panel.hidden));
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !panel.hidden) { open(false); button.focus(); }
    });
    document.addEventListener("click", (e) => { if (!box.contains(e.target)) open(false); });
    panel.addEventListener("click", (e) => {
      const size = e.target.closest("[data-a11y-size]");
      if (size) save({ ...prefs, text: size.dataset.a11ySize });
      else if (e.target.closest("[data-a11y-reset]")) save({});
      else return;
      sync();
    });
    panel.addEventListener("change", (e) => {
      const key = e.target.dataset.a11yToggle;
      if (key) save({ ...prefs, [key]: e.target.checked ? "on" : "" });
    });
    sync();
    (document.querySelector(".d-head") || document.body).append(box);
  }

  apply();
  // "interactive" fires before module scripts run, so a slow CDN (three.js) never delays the menu.
  document.addEventListener("readystatechange", () => { if (document.readyState === "interactive") build(); });
})();
