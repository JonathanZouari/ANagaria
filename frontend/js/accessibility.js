// Accessibility statement: contact form → POST /accessibility/requests (validated again on the server).
import { api } from "./api.js";
import { footer, header } from "./ui.js";

header("accessibility");
footer();

const form = document.getElementById("a11y-form");
const errBox = document.getElementById("f-error");
const done = document.getElementById("f-done");

function problems(f) {
  const list = [];
  if (f.name.trim().length < 2) list.push(["f-name", "שם של 2 תווים לפחות"]);
  if (!f.email.trim() && !f.phone.trim()) list.push(["f-email", "אימייל או טלפון"]);
  if (f.email.trim() && !form.elements.email.checkValidity()) list.push(["f-email", "אימייל תקין"]);
  if (f.message.trim().length < 5) list.push(["f-message", "תיאור של הבעיה (5 תווים לפחות)"]);
  return list;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(form));
  form.querySelectorAll("[aria-invalid]").forEach((n) => n.removeAttribute("aria-invalid"));
  const bad = problems(f);
  if (bad.length) {
    bad.forEach(([id]) => document.getElementById(id).setAttribute("aria-invalid", "true"));
    errBox.hidden = false;
    errBox.textContent = `חסר: ${bad.map(([, m]) => m).join(", ")}.`;
    document.getElementById(bad[0][0]).focus();
    return;
  }
  const button = form.querySelector("[type=submit]");
  button.disabled = true;
  try {
    const res = await api("/accessibility/requests", { method: "POST", body: { ...f, email: f.email.trim(), phone: f.phone.trim() } });
    form.hidden = true;
    done.hidden = false;
    done.textContent = `תודה, הפנייה התקבלה (מספר ${res.id}). נחזור אליכם בהקדם, ולכל המאוחר עד ${new Date(res.due_at).toLocaleDateString("he-IL")}.`;
    done.focus();
  } catch (err) {
    errBox.hidden = false;
    errBox.textContent = err.body?.fields?.length ? "בדקו את השדות: שם, אימייל או טלפון, ותיאור הבעיה." : err.message;
    errBox.focus?.();
    button.disabled = false;
  }
});
