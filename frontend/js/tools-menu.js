// The designer's "more tools" disclosure: the toolbar keeps the everyday buttons, everything else is grouped here.
const $ = (sel) => document.querySelector(sel);

/** Returns the focus to a tool's button, or to "more tools" when the button is inside the closed panel. */
export const focusTool = (button) => (button.closest("#more-panel[hidden]") ? $("#more-btn") : button).focus();

export function setupToolsMenu() {
  const button = $("#more-btn"), panel = $("#more-panel");
  const set = (open) => { panel.hidden = !open; button.setAttribute("aria-expanded", String(open)); };
  button.addEventListener("click", () => set(panel.hidden));
  // These open something of their own, so the menu makes room for it. Toggles keep it open.
  panel.addEventListener("click", (e) => {
    if (!e.target.closest("#fit-btn, #photo-btn, #time-btn, #reach-btn, #hands-btn")) return;
    const inside = panel.contains(document.activeElement);
    set(false);
    if (inside) button.focus();  // what was pressed is hidden now
  });
  [button, panel].forEach((el) => el.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || panel.hidden) return;
    e.stopPropagation();
    set(false);
    button.focus();
  }));
  document.addEventListener("pointerdown", (e) => { if (!panel.hidden && !e.target.closest("#more-panel, #more-btn")) set(false); });
}
