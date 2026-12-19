// Mobile-only sheets. The desktop designer keeps its existing layout.
const mobile = matchMedia("(max-width: 760px)");
const panelButton = document.querySelector("#mobile-panel-toggle");
const chatButton = document.querySelector("#mobile-chat-toggle");
const closePanel = document.querySelector("#mobile-panel-close");
let active = null;

function showSheet(sheet, restoreFocus = true) {
  if (!mobile.matches) sheet = null;
  const previous = active;
  active = sheet;
  document.body.classList.toggle("mobile-panel-open", sheet === "panel");
  document.body.classList.toggle("mobile-chat-open", sheet === "chat");
  panelButton.setAttribute("aria-expanded", String(sheet === "panel"));
  chatButton.setAttribute("aria-expanded", String(sheet === "chat"));
  if (sheet === "panel") closePanel.focus();
  else if (sheet === "chat") {
    const target = document.querySelector("#chat [data-expand], #chat #chat-in");
    target?.focus();
  } else if (restoreFocus && previous) {
    (previous === "panel" ? panelButton : chatButton).focus();
  }
}

panelButton.addEventListener("click", () => showSheet(active === "panel" ? null : "panel"));
chatButton.addEventListener("click", () => showSheet(active === "chat" ? null : "chat"));
closePanel.addEventListener("click", () => showSheet(null));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && active && !document.querySelector("dialog[open], .modal-back")) {
    event.preventDefault();
    showSheet(null);
  }
});
document.addEventListener("designer-cell-selected", () => {
  if (mobile.matches) showSheet("panel");
});
mobile.addEventListener("change", () => showSheet(null, false));
