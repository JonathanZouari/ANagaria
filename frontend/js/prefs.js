// Accessibility preferences (text size, contrast, motion). A plain script in <head> so they apply before first paint.
(function () {
  const KEY = "a11y-prefs";
  const DEFAULTS = { text: 100, contrast: "normal", motion: "normal" };
  function get() {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { ...DEFAULTS }; }
  }
  function apply(p) {
    const root = document.documentElement;
    root.style.fontSize = [100, 125, 150].includes(p.text) ? `${p.text}%` : "";
    if (p.contrast === "high") root.dataset.contrast = "high"; else delete root.dataset.contrast;
    if (p.motion === "reduce") root.dataset.motion = "reduce"; else delete root.dataset.motion;
  }
  function save(p) {
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode: applies to this page only */ }
    apply(p);
  }
  window.a11yPrefs = { get, apply, save, DEFAULTS };
  apply(get());
})();
