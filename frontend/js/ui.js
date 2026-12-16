// Shared UI: escaping, formatting, header/footer, modal, auth modal, front-elevation drawing and spec rows.
import { api, auth } from "./api.js";
import "./a11y.js";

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

// One live region that exists from page load: screen readers often miss a role="status" element that is added together with its text.
const live = document.createElement("div");
live.className = "sr-only";
live.setAttribute("role", "status");
document.body.append(live);

/** Says text to screen readers without showing it. */
export function announce(text) {
  const el = document.createElement("p");
  el.textContent = text;
  live.append(el);
  setTimeout(() => el.remove(), 8000);
}

export function toast(message, ms = 7000) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.append(el);
  announce(message);
  setTimeout(() => el.remove(), ms);
}

export function focusHeading() {
  const h = document.querySelector("main h1");
  if (!h) return;
  h.tabIndex = -1;
  h.focus();
}

/** Replaces el's content and keeps keyboard focus on the same control. fallback() runs when that control is gone.
 *  The same html is not painted twice: a screen reader would read the focused control again. Set el.painted = null to force it. */
export function paint(el, html, fallback = focusHeading) {
  if (el.painted === html) return;
  el.painted = html;
  const active = document.activeElement;
  const key = (n) => `${n.tagName}#${n.id}${JSON.stringify(n.dataset)}`;
  const was = active !== el && el.contains(active) ? key(active) : null;
  el.innerHTML = html;
  if (!was) return;
  const next = [...el.querySelectorAll("a, button, input, select, textarea, [tabindex]")].find((n) => key(n) === was);
  const target = next?.disabled ? next.parentElement.querySelector("button:not(:disabled)") : next;
  if (target) target.focus({ preventScroll: true });
  else fallback();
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
    ${user ? `<span class="small">${esc(user.name)}</span><button class="btn sm" data-logout>יציאה</button>`
           : `<button class="btn sm" data-login>כניסה</button>`}</div>`;
  el.querySelector("[data-logout]")?.addEventListener("click", () => { auth.clear(); location.reload(); });
  el.querySelector("[data-login]")?.addEventListener("click", async () => { if (await authModal("login")) location.reload(); });
  const skip = document.createElement("a");
  skip.className = "skip-link";
  skip.href = "#main";
  skip.textContent = "דילוג לתוכן הראשי";
  document.body.prepend(skip, el);
}

export function footer() {
  const el = document.createElement("footer");
  el.className = "site-foot";
  el.innerHTML = `<div class="wrap">הנגריה · [שם העסק, טלפון וכתובת ייקבעו בהמשך] · המחירים באתר לדוגמה בלבד · <a href="accessibility.html">הצהרת נגישות</a></div>`;
  document.body.append(el);
}

/** Opens a dialog. build(el, close) wires it; resolves with the value passed to close(). */
export function modal(html, build) {
  return new Promise((resolve) => {
    // Native <dialog>: the browser traps focus, closes on Escape and hides the page behind it from screen readers.
    const dlg = document.createElement("dialog");
    dlg.className = "modal";
    dlg.innerHTML = `<div class="modal-in">${html}</div>`;
    dlg.querySelector("h2").id = "modal-title";
    dlg.setAttribute("aria-labelledby", "modal-title");
    const opener = document.activeElement;
    let result = null;
    const close = (value) => { result = value; dlg.close(); };
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(null); });
    dlg.addEventListener("close", () => { dlg.remove(); if (opener?.isConnected) opener.focus(); else focusHeading(); resolve(result); });
    document.body.append(dlg);
    build?.(dlg, close);
    dlg.showModal();
  });
}

/** Registration or login. reason: "save" | "submit" | "login". Resolves with the user or null. */
export function authModal(reason) {
  const registerTitle = { save: "הרשמה ושמירה", submit: "הרשמה ושליחה", login: "הרשמה" }[reason];
  const errors = { name: "כתבו שם באורך 2 תווים לפחות.", email: "כתבו כתובת אימייל תקינה, למשל name@example.com.",
                   phone: "כתבו מספר טלפון תקין.", password: "כתבו סיסמה באורך 8 תווים לפחות." };
  const field = (name, label, attrs, reg = false) => `<div class="field" ${reg ? "data-reg" : ""}><label for="a-${name}">${label}</label>
      <input id="a-${name}" name="${name}" required aria-describedby="a-${name}-help" ${attrs}><span class="help" id="a-${name}-help"></span></div>`;
  return modal(`<h2></h2>
    <p class="small">${reason === "login" ? "התחברו כדי לראות עיצובים והזמנות." : "כדי לשמור או לשלוח צריך חשבון. העיצוב שלכם נשמר."} כל השדות חובה.</p>
    <div class="seg" role="group" aria-label="הרשמה או כניסה" style="margin-bottom:16px"><button type="button" data-auth="register" aria-pressed="${reason !== "login"}">הרשמה</button>
      <button type="button" data-auth="login" aria-pressed="${reason === "login"}">יש לי חשבון</button></div>
    <form novalidate>
      ${field("name", "שם", 'autocomplete="name" minlength="2"', true)}
      ${field("email", "אימייל", 'type="email" dir="ltr" autocomplete="email"')}
      ${field("phone", "טלפון", 'type="tel" dir="ltr" autocomplete="tel"', true)}
      ${field("password", "סיסמה", 'type="password" dir="ltr" minlength="8"')}
      <p class="alert" role="alert" hidden></p>
      <div style="display:flex;gap:10px"><button class="btn primary" type="submit"></button><button class="btn" type="button" data-cancel>ביטול</button></div>
    </form>`, (el, close) => {
    let mode = reason === "login" ? "login" : "register";
    const inputs = [...el.querySelectorAll("form input")];
    const mark = (bad) => {  // text next to each field, not only a red border
      inputs.forEach((i) => {
        const wrong = bad.includes(i.name);
        i.setAttribute("aria-invalid", String(wrong));
        i.closest(".field").classList.toggle("err", wrong);
        el.querySelector(`#a-${i.name}-help`).textContent = wrong ? errors[i.name] : i.name === "password" && mode === "register" ? "לפחות 8 תווים" : "";
      });
      inputs.find((i) => bad.includes(i.name))?.focus();
    };
    const sync = () => {
      const title = mode === "login" ? "כניסה" : registerTitle;
      el.querySelector("h2").textContent = title;
      el.querySelector('[type="submit"]').textContent = title;
      el.querySelector("#a-password").autocomplete = mode === "login" ? "current-password" : "new-password";
      mark([]);
      el.querySelectorAll("[data-auth]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.auth === mode)));
      el.querySelectorAll("[data-reg]").forEach((n) => { n.hidden = mode === "login"; });
    };
    el.querySelectorAll("[data-auth]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.auth; sync(); }));
    el.querySelector("[data-cancel]").addEventListener("click", () => close(null));
    el.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const errBox = el.querySelector(".alert");
      errBox.hidden = true;
      errBox.textContent = "";
      // role="alert": also heard when focus is already on the wrong field and does not move.
      const fail = (text) => { errBox.hidden = false; errBox.textContent = text; };
      const labels = (names) => inputs.filter((i) => names.includes(i.name)).map((i) => i.labels[0].textContent).join(", ");
      const bad = inputs.filter((i) => !i.closest("[hidden]") && (!i.value.trim() || ((mode === "register" || i.type === "email") && !i.checkValidity())))
        .map((i) => i.name);
      mark(bad);
      if (bad.length) return fail(`צריך לתקן: ${labels(bad)}.`);
      try {
        const body = mode === "login" ? { email: f.email, password: f.password } : f;
        const res = await api(`/auth/${mode}`, { method: "POST", body });
        auth.set(res.token, res.user);
        close(res.user);
      } catch (err) {
        const fields = (err.body?.fields || []).map((x) => x.field).filter((name) => errors[name]);
        mark(fields);
        fail(fields.length ? `צריך לתקן: ${labels(fields)}.` : err.message);
      }
    });
    sync();
  });
}

/** Front elevation of a configuration as SVG. Walk-in walls are drawn unfolded side by side. */
export function elevationSVG(data, { width = 260, mark = [], decorative = false } = {}) {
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
  return `<svg viewBox="${vb}" width="${width}" ${decorative ? 'aria-hidden="true"' : `role="img" aria-label="${esc(label)}"`}>${body}</svg>`;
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
  return `<table class="spec">${rows.map(([k, v]) => `<tr class="${changed.has(k) ? "changed" : ""}"><th scope="row">${esc(k)}</th><td>${esc(v)}${changed.has(k) ? ' <span class="badge done">שונה</span>' : ""}</td></tr>`).join("")}</table>`;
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
