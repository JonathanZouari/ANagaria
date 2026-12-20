import { he } from "./strings.he.js";

// Static HTML uses the same strings as the dynamically rendered interface.
for (const element of document.querySelectorAll("[data-i18n]")) {
  element.textContent = he(element.dataset.i18n);
}
for (const element of document.querySelectorAll("[data-i18n-attrs]")) {
  for (const entry of element.dataset.i18nAttrs.split(";")) {
    const [attribute, key] = entry.split(":");
    element.setAttribute(attribute, he(key));
  }
}
