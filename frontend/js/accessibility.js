// Accessibility statement page: the request form posts to the backend; the carpenter sees requests in admin.
import { api } from "./api.js";
import { announce, footer, header, setFieldError, showFormErrors } from "./ui.js";

header("accessibility");
footer();

const form = document.getElementById("a11y-form");
const MESSAGES = { name: "שם של 2 תווים לפחות", contact: "טלפון או אימייל, 5 תווים לפחות", message: "תארו את הבעיה, 5 תווים לפחות", page: "עד 200 תווים" };

function errors() {
  const v = (n) => form.elements[n].value.trim();
  const out = [];
  if (v("name").length < 2) out.push("name");
  if (v("contact").length < 5) out.push("contact");
  if (v("message").length < 5) out.push("message");
  return out.map((field) => ({ field, message: MESSAGES[field] }));
}

// Clear an error while typing (not on blur: removing it then shifts the layout under a click on "submit").
form.addEventListener("input", (e) => {
  if (e.target.getAttribute("aria-invalid") !== "true") return;
  const still = errors().find((x) => x.field === e.target.name);
  if (!still) setFieldError(e.target, null);
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const local = errors();
  if (local.length) return showFormErrors(form, local);
  showFormErrors(form, []);
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const body = Object.fromEntries(new FormData(form));
    const res = await api("/accessibility/requests", { method: "POST", body });
    const done = `הפנייה התקבלה. נטפל בה עד ${new Date(res.due_at).toLocaleDateString("he-IL")}.`;
    form.reset();
    announce(done);
    form.querySelector(".alert").hidden = true;
    const ok = document.createElement("p");
    ok.className = "ok-note";
    ok.textContent = done;
    form.querySelector(".ok-note")?.remove();
    form.prepend(ok);
  } catch (err) {
    if (err.body?.fields?.length) showFormErrors(form, err.body.fields.map((x) => ({ field: x.field, message: MESSAGES[x.field] || x.message })));
    else { const box = form.querySelector(".alert"); box.hidden = false; box.textContent = err.message; box.focus(); }
  } finally {
    button.disabled = false;
  }
});
