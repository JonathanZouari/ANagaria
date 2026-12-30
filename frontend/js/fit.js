// "The wardrobe arranges itself": the customer's list of belongings, the proposed interior, and what goes in each cell.
// Every calculation is the server's (backend/app/fit.py); this file only asks and shows.
import { api } from "./api.js";
import { announce, elevationSVG, esc, modal, money } from "./ui.js";

const LEVELS = { few: "מעט", mid: "בינוני", many: "הרבה" };
const PLACES = { hang: "בתלייה", fold: "בקיפול" };
const RESERVES = { none: "בלי מקום פנוי", some: "קצת מקום פנוי", much: "הרבה מקום פנוי" };

export const cellName = (walls, wall, cell) => `${walls > 1 ? `קיר ${wall + 1}, ` : ""}תא ${cell + 1}`;
const amount = (i) => `עד ${i.n} ${i.label}`;
export const missingText = (fit) => fit.missing.map((i) => `${i.n} ${i.label}`).join(", ");

/** Rows [cell name, contents] for tables and the text description. */
export function fitRows(fit, walls) {
  return fit?.available ? fit.cells.map((c) => [cellName(walls, c.wall, c.cell), c.items.map(amount).join(", ")]) : [];
}

/** Short lines for the labels on the 3D view: [{ wall, cell, lines }]. */
export const cellLabels = (fit) => (fit?.available ? fit.cells.map((c) => ({ wall: c.wall, cell: c.cell, lines: c.items.map((i) => `${i.n} ${i.label}`) })) : []);

function cellList(fit, walls) {
  return `<ul class="fit-cells">${fitRows(fit, walls).map(([name, text]) => `<li><strong>${esc(name)}:</strong> ${esc(text)}</li>`).join("")}</ul>`;
}

function status(fit) {
  if (fit.missing.length) return `<div class="alert"><strong>לא מצאנו מקום ל:</strong> ${esc(missingText(fit))}.</div>`;
  return `<div class="ok-note">${fit.reserve_ok ? "יש מקום לכל מה שרשמתם." : "יש מקום לכל מה שרשמתם, אבל לא לכל המקום הפנוי שביקשתם."}</div>`;
}

/** The section at the top of the interior step. */
export function fitSection({ fit, walls, items, locked }) {
  const head = `<div class="section" id="fit-section"><h2>מה ייכנס לארון?</h2>`;
  if (!items || fit?.available === false) return `${head}<p class="small">הסידור האוטומטי לא זמין כרגע. אפשר לחלק את הארון בעצמכם.</p></div>`;
  if (!fit) {
    return `${head}<p class="small">ספרו לנו מה יש לכם, ונציע חלוקה שמתאימה.</p>
      ${locked ? "" : `<button type="button" class="btn primary" id="fit-open" data-act="fit-open">סדרו לי את הארון</button>`}</div>`;
  }
  return `${head}${status(fit)}${cellList(fit, walls)}
    ${locked ? "" : `<div class="fit-actions"><button type="button" class="btn primary" id="fit-open" data-act="fit-open">עדכון הרשימה וסידור מחדש</button>
      <button type="button" class="btn" id="fit-clear" data-act="fit-clear">הסרת הרשימה מהעיצוב</button></div>`}</div>`;
}

/** A warning for the summary step, only when something has no room. */
export function fitWarning(fit) {
  return fit?.available && fit.missing.length
    ? `<div class="section"><div class="alert"><strong>לא מצאנו מקום ל:</strong> ${esc(missingText(fit))}. אפשר לשלוח גם כך, או לחזור לשלב "פנים" ולסדר מחדש.</div></div>` : "";
}

/** For the carpenter's order page. */
export function fitForCarpenter(fit, walls) {
  if (!fit?.available) return "";
  return `<div class="card" style="flex:1;min-width:280px"><h3>מה הלקוח מתכנן לשים בארון</h3>
    <p class="small">${esc(fit.items.map((i) => `${amount(i)} ${PLACES[i.place]}`).join(", "))}. ${RESERVES[fit.reserve]}.</p>
    <h4>חלוקה לפי תאים</h4>${cellList(fit, walls)}${fit.missing.length ? status(fit) : ""}</div>`;
}

// ---------- dialog ----------

const option = (value, label, on) => `<option value="${value}" ${on ? "selected" : ""}>${esc(label)}</option>`;

function formHTML(items, contents) {
  const row = (t) => {
    const mine = contents?.items[t.code], place = mine?.place || t.places[0];
    return `<div class="fit-row"><label for="lv-${t.code}">${esc(t.label)}</label>
      <select id="lv-${t.code}" name="lv-${t.code}">${option("", "אין", !mine)}${Object.entries(LEVELS).map(([k, l]) => option(k, `${l}, עד ${t.max[k]}`, mine?.level === k)).join("")}</select>
      ${t.places.length > 1 ? `<select name="pl-${t.code}" aria-label="איך לאחסן ${esc(t.label)}">${t.places.map((p) => option(p, PLACES[p], p === place)).join("")}</select>`
    : `<span class="small">${t.drawer ? "במגירה" : t.places[0] === "hang" ? PLACES.hang : "על מדף"}</span>`}</div>`;
  };
  return `<p class="small">בחרו בערך כמה יש לכם מכל דבר. נציע חלוקה, ותוכלו לבדוק אותה לפני שמשהו משתנה.</p>
    <form><div class="fit-rows">${items.map(row).join("")}</div>
      <div class="field"><label for="fit-reserve">מקום לבגדים עתידיים</label>
        <select id="fit-reserve" name="reserve">${Object.entries(RESERVES).map(([k, l]) => option(k, l, (contents?.reserve || "none") === k)).join("")}</select></div>
      <p class="small">הרשימה נשמרת עם העיצוב, והנגר יראה אותה. היא לא מופיעה בקישור שיתוף. אם תשוחחו עם נועה, הרשימה תישלח גם לשירות ה-AI שמפעיל אותה. המידות של הפריטים הן ערכי דוגמה.</p>
      <p class="alert" role="alert" hidden></p>
      <div class="fit-actions"><button class="btn primary" type="submit">הצגת הצעה</button><button class="btn" type="button" data-cancel>ביטול</button></div></form>`;
}

function readForm(form, items) {
  const f = new FormData(form), out = {};
  items.forEach((t) => { if (f.get(`lv-${t.code}`)) out[t.code] = { level: f.get(`lv-${t.code}`), place: f.get(`pl-${t.code}`) || t.places[0] }; });
  return { items: out, reserve: f.get("reserve") };
}

function priceText({ quote, total_diff: diff }) {
  if (!quote.available) return "אין מחיר לחלוקה הזו כרגע.";
  const change = diff == null ? "" : diff === 0 ? ", בלי שינוי במחיר" : `, ${money(Math.abs(diff), quote.currency)} ${diff > 0 ? "יותר" : "פחות"} מעכשיו`;
  return `המחיר יהיה ${money(quote.total, quote.currency)}${change}.${quote.example ? " המחירים לדוגמה." : ""}`;
}

function previewHTML(p) {
  const walls = p.data.walls.length;
  return `<h3 tabindex="-1">ההצעה שלנו</h3>
    <div class="thumb">${elevationSVG(p.data, { width: 200 })}</div>
    ${status(p.fit)}
    ${p.fixes.length ? `<div class="fit-fixes"><p><strong>${p.fit.missing.length ? "איך אפשר להכניס יותר:" : "איך אפשר לפנות מקום:"}</strong></p>${p.fixes.map((f, i) =>
    `<button type="button" class="btn sm" data-try="${i}">${esc(f.label)}${f.solves ? " (פותר הכול)" : " (עוזר חלקית)"}</button>`).join("")}</div>` : ""}
    ${cellList(p.fit, walls)}
    <p>${esc(priceText(p))}</p>
    ${p.issues.length ? `<p class="small">יש בעיות לתיקון בעיצוב: ${esc(p.issues.map((i) => i.message).join(" "))}</p>` : ""}
    <p class="alert">האישור יחליף את החלוקה בכל התאים, גם בתאים שסידרתם בעצמכם.</p>
    <p class="alert" role="alert" data-error hidden></p>
    <div class="fit-actions"><button type="button" class="btn primary" data-apply>אישור החלוקה</button>
      <button type="button" class="btn" data-back>חזרה לרשימה</button></div>`;
}

/**
 * Opens the list, or goes straight to a proposal when args are given (from Noa).
 * Resolves with the arguments of the "arrange" operation the customer confirmed, or null.
 */
export function fitDialog({ configId, items, contents, args = null }) {
  return modal(`<h2>סידור אוטומטי לפי מה שיש לכם</h2><div data-body></div>`, (el, close) => {
    el.classList.add("fit");
    const body = el.querySelector("[data-body]");
    let current = args?.contents || contents || null;

    // busy: one request at a time, and nothing else can be pressed meanwhile
    async function propose(next, showError) {
      const buttons = [...body.querySelectorAll("button")];
      buttons.forEach((b) => { b.disabled = true; });
      try {
        const p = await api(`/configurations/${configId}/arrange`, { method: "POST", configId, body: { args: next } });
        if (!el.isConnected) return;
        current = next.contents;
        showPreview(p);
      } catch (err) {
        buttons.forEach((b) => { b.disabled = false; });
        showError(err.message);
      }
    }
    const errorIn = (sel) => (text) => { const box = body.querySelector(sel); box.hidden = false; box.textContent = text; };

    function showForm() {
      body.innerHTML = formHTML(items, current);
      body.querySelector("[data-cancel]").onclick = () => close(null);
      body.querySelector("form").onsubmit = (e) => {
        e.preventDefault();
        const next = readForm(e.target, items), fail = errorIn("form .alert");
        if (!Object.keys(next.items).length) return fail("בחרו כמות לפחות לפריט אחד.");
        return propose({ contents: next }, fail);
      };
    }

    function showPreview(p) {
      body.innerHTML = previewHTML(p);
      body.querySelector("[data-apply]").onclick = () => close(p.args);
      body.querySelector("[data-back]").onclick = () => { showForm(); body.querySelector("select").focus(); };
      body.querySelectorAll("[data-try]").forEach((b) => { b.onclick = () => propose(p.fixes[Number(b.dataset.try)].args, errorIn("[data-error]")); });
      el.scrollTop = 0;
      body.querySelector("h3").focus();
      announce(`ההצעה מוכנה. ${p.fit.missing.length ? `לא מצאנו מקום ל: ${missingText(p.fit)}` : "יש מקום לכל מה שרשמתם"}. ${priceText(p)}`);
    }

    showForm();
    if (args) propose(args, errorIn("form .alert"));
  });
}
