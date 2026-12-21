// Shared UI: escaping, formatting, header/footer, modal, auth modal, front-elevation drawing and spec rows.
import { api, auth } from "./api.js";
import { initA11yMenu } from "./a11y-menu.js";

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Keeps "W × H × D" in reading order inside RTL text.
export const ltr = (text) => `\u2066${text}\u2069`;
export const cm = (mm) => `${+(mm / 10).toFixed(1)}`;
export const money = (n, cur = "ILS") => (n == null ? "—" : `${cur === "ILS" ? "₪" : cur + " "}${Number(n).toLocaleString("he-IL")}`);

export const LABELS = {
  category: { wardrobe: "ארון", walkin: "חדר ארונות" },
  doors: { hinged: "דלתות ציר", sliding: "דלתות הזזה", none: "בלי דלתות" },
  handle: { bar: "מוט שחור", knob: "כפתור פליז", push: "לחיצה" },
  kind: { hang: "תלייה", shelves: "מדפים", drawers: "מגירות", combo: "תלייה + מגירות" },
  template: { mixed: "משולב", hang: "בעיקר תלייה", shelves: "מדפים", drawers: "מגירות" },
  status: {
    SUBMITTED: "בבדיקת הנגר", REVISION_PENDING_CUSTOMER: "ממתין לאישורכם", PAYMENT_PENDING: "ממתין לתשלום", PAID: "שולם · בייצור",
  },
};

export const LOGO = `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
  <rect x="4" y="3" width="20" height="22" rx="1.5"/><line x1="14" y1="3" x2="14" y2="25"/>
  <line x1="11" y1="12" x2="11" y2="16" stroke="var(--oak)"/><line x1="17" y1="12" x2="17" y2="16" stroke="var(--oak)"/></svg>`;

/** One visually hidden live region per page. Cleared first so the same text is announced again. */
function liveRegion() {
  let el = document.getElementById("a11y-live");
  if (!el) {
    el = document.createElement("div");
    el.id = "a11y-live";
    el.className = "sr-only";
    el.setAttribute("aria-live", "polite");
    el.setAttribute("aria-atomic", "true");
    document.body.append(el);
  }
  return el;
}

export function announce(text, politeness = "polite") {
  if (!text) return;
  const el = liveRegion();
  el.setAttribute("aria-live", politeness);
  el.textContent = "";
  setTimeout(() => { el.textContent = text; }, 50);
}

export function toast(message, ms = 3500, { error = false } = {}) {
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("aria-hidden", "true");  // announced once through the live region
  el.textContent = message;
  document.body.append(el);
  announce(message, error ? "assertive" : "polite");
  setTimeout(() => el.remove(), ms);
}

/** "Skip to content" link, first in the tab order. */
export function skipLink() {
  if (document.querySelector(".skip-link")) return;
  const a = document.createElement("a");
  a.className = "skip-link";
  a.href = "#main";
  a.textContent = "דלג לתוכן";
  document.body.prepend(a);
}

export function header(active) {
  const user = auth.user;
  const link = (href, key, text) => `<a href="${href}" ${active === key ? 'aria-current="page"' : ""}>${text}</a>`;
  const el = document.createElement("header");
  el.className = "site-head";
  el.innerHTML = `<div class="wrap">
    <a class="logo" href="index.html">${LOGO}<span>הנגריה</span></a>
    <nav aria-label="ראשי">${link("catalog.html", "catalog", "קטלוג")}${link("designer.html?category=wardrobe", "design", "עיצוב ארון")}
      ${link("index.html#how", "how", "איך זה עובד")}${link("account.html", "account", "האזור האישי")}
      ${user?.role === "admin" ? link("admin.html", "admin", "ניהול") : ""}</nav>
    <button class="btn sm" type="button" data-a11y>נגישות</button>
    ${user ? `<span class="small">${esc(user.name)}</span><button class="btn sm" data-logout>יציאה</button>`
           : `<button class="btn sm" data-login>כניסה</button>`}</div>`;
  initA11yMenu(el.querySelector("[data-a11y]"));
  el.querySelector("[data-logout]")?.addEventListener("click", () => { auth.clear(); location.reload(); });
  el.querySelector("[data-login]")?.addEventListener("click", async () => { if (await authModal("login")) location.reload(); });
  document.body.prepend(el);
  skipLink();
  liveRegion();
}

export function footer() {
  const el = document.createElement("footer");
  el.className = "site-foot";
  el.innerHTML = `<div class="wrap">הנגריה · [שם העסק, טלפון וכתובת ייקבעו בהמשך] · המחירים באתר לדוגמה בלבד · <a href="accessibility.html">הצהרת נגישות</a></div>`;
  document.body.append(el);
}

/** Shows or clears one field's error, linked by aria-describedby next to any help text. */
export function setFieldError(input, message) {
  const id = `${input.id}-err`;
  let el = document.getElementById(id);
  const ids = (input.getAttribute("aria-describedby") || "").split(/\s+/).filter((x) => x && x !== id);
  if (message) {
    if (!el) {
      el = document.createElement("span");
      el.id = id;
      el.className = "field-error";
      (input.closest(".field") || input.parentElement).append(el);
    }
    el.textContent = message;
    ids.push(id);
  } else el?.remove();
  if (ids.length) input.setAttribute("aria-describedby", ids.join(" ")); else input.removeAttribute("aria-describedby");
  input.setAttribute("aria-invalid", String(Boolean(message)));
  input.closest(".field")?.classList.toggle("err", Boolean(message));
}

/** Lists errors in the form's .alert as links to the fields, marks each field, and focuses the first one. */
export function showFormErrors(form, errors) {
  const box = form.querySelector(".alert");
  const found = errors.map((e) => ({ ...e, input: form.querySelector(`[name="${e.field}"]`) })).filter((e) => e.input);
  form.querySelectorAll("[aria-invalid=true]").forEach((i) => setFieldError(i, null));
  found.forEach((e) => setFieldError(e.input, e.message));
  if (box) {
    box.hidden = !errors.length;
    box.innerHTML = errors.length ? `<strong>יש לתקן ${errors.length === 1 ? "שדה אחד" : `${errors.length} שדות`}:</strong>
      <ul style="margin:6px 0 0">${found.map((e) => `<li><a href="#${esc(e.input.id)}">${esc(e.message)}</a></li>`).join("")}</ul>` : "";
    box.querySelectorAll("a").forEach((a) => a.addEventListener("click", (ev) => { ev.preventDefault(); form.querySelector(a.getAttribute("href"))?.focus(); }));
  }
  found[0]?.input.focus();
}

const FIELD_MESSAGES = {
  name: "שם של 2 תווים לפחות", email: "אימייל לא תקין", phone: "טלפון במספרים בלבד, 7 ספרות לפחות", password: "סיסמה של 8 תווים לפחות",
};

function authErrors(form, mode) {
  const v = (n) => (form.elements[n]?.value || "").trim();
  const errs = [];
  if (mode === "register" && v("name").length < 2) errs.push("name");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("email"))) errs.push("email");
  if (mode === "register" && !/^[0-9+\-\s()]{7,20}$/.test(v("phone"))) errs.push("phone");
  if (mode === "register" ? form.elements.password.value.length < 8 : !form.elements.password.value) errs.push("password");
  return errs.map((field) => ({ field, message: field === "password" && mode === "login" ? "יש להזין סיסמה" : FIELD_MESSAGES[field] }));
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
let modalSeq = 0;

/** Opens a dialog. build(el, close) wires it; resolves with the value passed to close(). */
export function modal(html, build) {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    const box = back.querySelector(".modal");
    const title = box.querySelector("h2, h1");
    if (title) {
      title.id ||= `modal-title-${++modalSeq}`;
      box.setAttribute("aria-labelledby", title.id);
    }
    const opener = document.activeElement;
    const close = (value) => { back.remove(); opener?.focus?.(); resolve(value); };
    back.addEventListener("click", (e) => { if (e.target === back) close(null); });
    back.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return close(null);
      if (e.key !== "Tab") return;
      const items = [...box.querySelectorAll(FOCUSABLE)].filter((n) => !n.disabled && n.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    });
    document.body.append(back);
    build?.(back.querySelector(".modal"), close);
    back.querySelector("input, textarea, button")?.focus();
  });
}

/** Registration or login. reason: "save" | "submit" | "login". Resolves with the user or null. */
export function authModal(reason) {
  const title = { save: "הרשמה ושמירה", submit: "הרשמה ושליחה", login: "כניסה" }[reason];
  return modal(`<h2 id="auth-title">${title}</h2>
    <p class="small">${reason === "login" ? "התחברו כדי לראות עיצובים והזמנות." : "כדי לשמור או לשלוח צריך חשבון. העיצוב שלכם נשמר."}</p>
    <div class="seg" style="margin-bottom:16px"><button type="button" data-mode="register" aria-pressed="${reason !== "login"}">הרשמה</button>
      <button type="button" data-mode="login" aria-pressed="${reason === "login"}">יש לי חשבון</button></div>
    <form novalidate>
      <div class="field" data-reg><label for="a-name">שם</label><input id="a-name" name="name" autocomplete="name" required minlength="2"></div>
      <div class="field"><label for="a-email">אימייל</label><input id="a-email" name="email" type="email" dir="ltr" autocomplete="email" required></div>
      <div class="field" data-reg><label for="a-phone">טלפון</label><input id="a-phone" name="phone" type="tel" dir="ltr" autocomplete="tel" required></div>
      <div class="field"><label for="a-pass">סיסמה</label><input id="a-pass" name="password" type="password" dir="ltr" autocomplete="current-password" required minlength="8">
        <span class="help" data-reg>לפחות 8 תווים</span></div>
      <div class="alert" role="alert" tabindex="-1" hidden></div>
      <div style="display:flex;gap:10px"><button class="btn primary" type="submit">${title}</button><button class="btn" type="button" data-cancel>ביטול</button></div>
    </form>`, (el, close) => {
    let mode = reason === "login" ? "login" : "register";
    const sync = () => {
      el.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
      el.querySelectorAll("[data-reg]").forEach((n) => { n.hidden = mode === "login"; });
      el.querySelector("#a-pass").autocomplete = mode === "login" ? "current-password" : "new-password";
    };
    el.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.mode; showFormErrors(form, []); sync(); }));
    el.querySelector("[data-cancel]").addEventListener("click", () => close(null));
    const form = el.querySelector("form");
    // Clear an error while typing (not on blur: removing it then shifts the layout under a click on "submit").
    form.addEventListener("input", (e) => {
      if (e.target.getAttribute("aria-invalid") !== "true") return;
      const still = authErrors(form, mode).find((x) => x.field === e.target.name);
      if (!still) setFieldError(e.target, null);
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const errBox = el.querySelector(".alert");
      const local = authErrors(form, mode);
      if (local.length) return showFormErrors(form, local);
      showFormErrors(form, []);
      try {
        const body = mode === "login" ? { email: f.email, password: f.password } : f;
        const res = await api(`/auth/${mode}`, { method: "POST", body });
        auth.set(res.token, res.user);
        close(res.user);
      } catch (err) {
        if (err.body?.fields?.length) {
          showFormErrors(form, err.body.fields.map((x) => ({ field: x.field, message: FIELD_MESSAGES[x.field] || x.message })));
        } else {
          errBox.hidden = false;
          errBox.textContent = err.message;
          errBox.focus?.();
        }
      }
    });
    sync();
  });
}

/** Change the password of the signed-in user. Other devices are signed out; this one continues with the new token. */
export function passwordModal() {
  const field = (id, name, label, autocomplete, help = "") => `<div class="field"><label for="${id}">${label}</label>
    <input id="${id}" name="${name}" type="password" dir="ltr" autocomplete="${autocomplete}" required>${help}</div>`;
  return modal(`<h2 id="password-title">שינוי סיסמה</h2>
    <p class="small">אחרי השינוי תצטרכו להתחבר מחדש במכשירים אחרים.</p>
    <form novalidate>
      ${field("p-current", "current", "סיסמה נוכחית", "current-password")}
      ${field("p-new", "new", "סיסמה חדשה", "new-password", '<span class="help">לפחות 8 תווים</span>')}
      ${field("p-again", "again", "סיסמה חדשה שוב", "new-password")}
      <div class="alert" role="alert" tabindex="-1" hidden></div>
      <div style="display:flex;gap:10px"><button class="btn primary" type="submit">שמירת הסיסמה</button><button class="btn" type="button" data-cancel>ביטול</button></div>
    </form>`, (el, close) => {
    const form = el.querySelector("form"), box = el.querySelector(".alert");
    el.querySelector("[data-cancel]").addEventListener("click", () => close(null));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const errs = [];
      if (!f.current) errs.push({ field: "current", message: "יש להזין את הסיסמה הנוכחית" });
      if (f.new.length < 8) errs.push({ field: "new", message: FIELD_MESSAGES.password });
      else if (f.again !== f.new) errs.push({ field: "again", message: "הסיסמאות לא זהות" });
      showFormErrors(form, errs);
      if (errs.length) return;
      try {
        const res = await api("/auth/password", { method: "POST", body: { current: f.current, new: f.new } });
        auth.set(res.token, res.user);
        close(res.user);
        toast("הסיסמה שונתה");
      } catch (err) {
        box.hidden = false;
        box.textContent = err.message;
        box.focus();
      }
    });
  });
}

/** Front elevation of a configuration as SVG. Walk-in walls are drawn unfolded side by side. */
export function elevationSVG(data, { width = 260, mark = [] } = {}) {
  const gap = 120, H = data.height;
  const total = data.walls.reduce((s, w) => s + w.width, 0) + gap * (data.walls.length - 1);
  const pad = 40;
  let x = 0, body = "";
  data.walls.forEach((w, wi) => {
    const cw = w.width / w.cells.length;
    body += `<rect x="${x}" y="0" width="${w.width}" height="${H}" fill="var(--sf)" stroke="var(--ink)" stroke-width="18"/>`;
    w.cells.forEach((c, ci) => {
      const cx = x + ci * cw, changed = mark.some((m) => m[0] === wi && m[1] === ci);
      if (changed) body += `<rect x="${cx + 18}" y="18" width="${cw - 36}" height="${H - 36}" fill="var(--grs)"/>`;
      if (ci) body += `<line x1="${cx}" y1="0" x2="${cx}" y2="${H}" stroke="var(--ink)" stroke-width="14"/>`;
      let y = H - 18;
      for (let d = 0; d < c.drawers; d++) {
        y -= 200;
        body += `<rect x="${cx + 30}" y="${y + 12}" width="${cw - 60}" height="176" fill="none" stroke="var(--mut)" stroke-width="10"/>`;
      }
      const rail = c.kind === "hang" || c.kind === "combo";
      const top = rail ? 1000 : 18;
      if (rail) body += `<line x1="${cx + 40}" y1="90" x2="${cx + cw - 40}" y2="90" stroke="var(--oak)" stroke-width="22"/>`;
      for (let s = 1; s <= c.shelves; s++) {
        const sy = top + ((y - top) * s) / (c.shelves + 1);
        body += `<line x1="${cx}" y1="${sy}" x2="${cx + cw}" y2="${sy}" stroke="var(--ink)" stroke-width="12"/>`;
      }
      if (changed) body += `<text x="${cx + cw / 2}" y="${H / 2}" font-size="120" text-anchor="middle" fill="var(--grt)">שונה</text>`;
    });
    x += w.width + gap;
  });
  const vb = `${-pad} ${-pad} ${total + 2 * pad} ${H + 2 * pad}`;
  const label = `${LABELS.category[data.category]} ${data.walls.map((w) => cm(w.width)).join("+")}×${cm(H)} ס״מ`;
  return `<svg viewBox="${vb}" width="${width}" role="img" aria-label="${esc(label)}">${body}</svg>`;
}

/** Specification rows [label, value] for tables and diffs. materials: code → name. */
export function specRows(data, materials = {}) {
  const rows = [
    ["סוג", LABELS.category[data.category]],
    ["מידות (רוחב × גובה × עומק)", `${ltr(`${data.walls.map((w) => cm(w.width)).join(" + ")} × ${cm(data.height)} × ${cm(data.depth)}`)} ס״מ`],
    ["חומר", materials[data.material] || data.material],
    ["דלתות", LABELS.doors[data.doors] + (data.mirror && data.doors !== "none" ? " + דלת מראה" : "")],
  ];
  if (data.doors !== "none") rows.push(["ידיות", LABELS.handle[data.handle]]);
  data.walls.forEach((w, wi) => w.cells.forEach((c, ci) => {
    const where = data.walls.length > 1 ? `קיר ${wi + 1}, תא ${ci + 1}` : `תא ${ci + 1}`;
    rows.push([where, `${LABELS.kind[c.kind]} · ${c.shelves} מדפים · ${c.drawers} מגירות`]);
  }));
  return rows;
}

export function specTable(rows, changed = new Set()) {
  return `<table class="spec">${rows.map(([k, v]) => `<tr class="${changed.has(k) ? "changed" : ""}"><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;
}

export function priceLines(quote) {
  if (!quote) return "";
  return `<table class="spec">${quote.lines.map((l) => `<tr><th scope="row">${esc(l.label)}</th><td class="price">${money(l.amount, quote.currency)}</td></tr>`).join("")}
    <tr><th scope="row">סה״כ</th><td class="price"><strong>${money(quote.total, quote.currency)}</strong></td></tr></table>`;
}

export async function materialNames() {
  try {
    const opts = await api("/catalog/options");
    return Object.fromEntries(opts.materials.map((m) => [m.code, m.name]));
  } catch { return {}; }
}
