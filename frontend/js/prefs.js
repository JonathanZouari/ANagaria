// Accessibility preferences (text size, high contrast, calm motion), applied to <html> before the first paint.
// Saved per browser by the accessibility menu (ui.js → a11yMenu).
(() => {
  let p = {};
  try { p = JSON.parse(localStorage.getItem("a11y") || "{}"); } catch { /* private mode: defaults */ }
  const h = document.documentElement;
  if (p.size === "1.15" || p.size === "1.3") h.dataset.size = p.size;
  h.classList.toggle("a11y-contrast", !!p.contrast);
  h.classList.toggle("a11y-calm", !!p.calm);
})();
