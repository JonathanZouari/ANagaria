// Designer control panel: one HTML renderer per step. Events are delegated in designer.js via data-act.
import { FRONT_CATEGORIES, frontImage, FRONTS, FUTURE_NOTE } from "./fronts.js";
import { cellWidth } from "./geometry.js";
import { cm, elevationSVG, esc, LABELS, money, specRows, specTable } from "./ui.js";

export const STEPS = ["מידות", "פנים", "חוץ", "סיכום"];

const pressed = (on) => `aria-pressed="${on}"`;
const chip = (act, value, label, on, extra = "") => `<button type="button" class="chip" data-act="${act}" data-v="${esc(value)}" ${pressed(on)} ${extra}>${esc(label)}</button>`;

function dimField(id, label, valueMm, [lo, hi], dim, wall = 0, disabled = false) {
  return `<div class="field" data-field="${id}">
    <label for="${id}">${esc(label)}</label>
    <div class="box"><input id="${id}" type="number" inputmode="decimal" step="0.5" min="${lo / 10}" max="${hi / 10}" value="${valueMm / 10}"
      data-dim="${dim}" data-wall="${wall}" aria-describedby="${id}-help" ${disabled ? "disabled" : ""}><span class="unit">ס״מ</span></div>
    <span class="help" id="${id}-help">טווח מותר: ${cm(lo)}–${cm(hi)} ס״מ</span></div>`;
}

function stepDimensions({ data, c, locked }) {
  const walkin = data.category === "walkin";
  const shapes = { 1: "קיר אחד", 2: "צורת L", 3: "צורת U" };
  return `<h1>מידות</h1>
    <div class="section"><h2>מה מעצבים?</h2><div class="chips">
      ${chip("category", "wardrobe", "ארון", !walkin)}${chip("category", "walkin", "חדר ארונות", walkin)}</div>
      ${walkin ? `<div class="chips" style="margin-top:10px">${[1, 2, 3].map((n) => chip("walls", n, shapes[n], data.walls.length === n)).join("")}</div>` : ""}</div>
    <div class="section"><h2>רוחב, גובה ועומק</h2>
      ${data.walls.map((w, i) => dimField(`w${i}`, walkin ? `רוחב קיר ${i + 1}` : "רוחב", w.width, c.width, "width", i, locked)).join("")}
      ${dimField("h", "גובה", data.height, c.height, "height", 0, locked)}
      ${dimField("d", "עומק", data.depth, c.depth, "depth", 0, locked)}
      ${data.walls.map((w, i) => `<p class="small">${walkin ? `קיר ${i + 1}: ` : ""}הארון מחולק ל-${w.cells.length} תאים ברוחב ${cm(cellWidth(w))} ס״מ.</p>`).join("")}
      <p class="ok-note small">הנגר יאמת את המידות לפני הייצור.</p></div>`;
}

const SAMPLE = {
  mixed: [{ kind: "hang", shelves: 1, drawers: 0 }, { kind: "shelves", shelves: 4, drawers: 2 }, { kind: "combo", shelves: 1, drawers: 2 }],
  hang: [{ kind: "hang", shelves: 1, drawers: 0 }, { kind: "hang", shelves: 1, drawers: 0 }, { kind: "hang", shelves: 1, drawers: 0 }],
  shelves: [{ kind: "shelves", shelves: 6, drawers: 0 }, { kind: "shelves", shelves: 6, drawers: 0 }, { kind: "shelves", shelves: 6, drawers: 0 }],
  drawers: [{ kind: "drawers", shelves: 3, drawers: 4 }, { kind: "drawers", shelves: 3, drawers: 4 }, { kind: "drawers", shelves: 3, drawers: 4 }],
};

function stepInterior({ data, c, selected, issues, locked }) {
  const bad = new Set(issues.filter((i) => i.cell != null).map((i) => `${i.wall}:${i.cell}`));
  const sample = (cells) => ({ category: "wardrobe", height: 2400, depth: 600, walls: [{ width: 1800, cells }] });
  let editor = `<p class="small">לחצו על תא בארון (או ברשימה) כדי לשנות אותו.</p>`;
  const cell = selected && data.walls[selected.wall]?.cells[selected.cell];
  if (cell) {
    const where = data.walls.length > 1 ? `קיר ${selected.wall + 1}, תא ${selected.cell + 1}` : `תא ${selected.cell + 1}`;
    const counter = (field, label) => `<div class="row"><span>${label}</span><div class="counter">
        <button type="button" data-act="count" data-field="${field}" data-delta="-1" aria-label="פחות ${label}" ${cell[field] <= 0 || locked ? "disabled" : ""}>−</button>
        <output aria-live="polite">${cell[field]}</output>
        <button type="button" data-act="count" data-field="${field}" data-delta="1" aria-label="עוד ${label}" ${cell[field] >= c.max_count || locked ? "disabled" : ""}>+</button></div></div>`;
    editor = `<div class="editor" aria-label="עריכת ${where}"><strong>${where}</strong>
      <div class="chips">${Object.entries(LABELS.kind).map(([k, l]) => chip("kind", k, l, cell.kind === k)).join("")}</div>
      ${counter("shelves", "מדפים")}${counter("drawers", "מגירות")}</div>`;
  }
  return `<h1>פנים</h1>
    <div class="section"><h2>תבנית חלוקה</h2><div class="tiles">
      ${Object.entries(LABELS.template).map(([k, l]) => `<button type="button" class="tile" data-act="template" data-v="${k}" ${pressed(false)}>
        <div class="mini">${elevationSVG(sample(SAMPLE[k]), { width: 110 })}</div><div class="cap"><span>${l}</span></div></button>`).join("")}</div>
      <p class="small">בחירת תבנית מחליפה את החלוקה בכל התאים.</p></div>
    <div class="section"><h2>התאים</h2><div class="cells">
      ${data.walls.map((w, wi) => w.cells.map((cl, ci) => {
        const on = selected && selected.wall === wi && selected.cell === ci;
        const name = `${data.walls.length > 1 ? `קיר ${wi + 1} · ` : ""}תא ${ci + 1}`;
        // The accessible name is the visible text plus the shelf count, so voice control ("click cell 2") matches.
        return `<button type="button" data-act="cell" data-wall="${wi}" data-cell="${ci}" ${pressed(!!on)} class="${bad.has(`${wi}:${ci}`) ? "bad" : ""}">
          <strong>${name}</strong><br>${LABELS.kind[cl.kind]}${cl.drawers ? ` + ${cl.drawers} מגירות` : ""}<span class="sr-only">, ${cl.shelves} מדפים</span></button>`;
      }).join("")).join("")}</div>${editor}</div>`;
}

/** Still gallery of door pictures; the chosen one moves only on the wardrobe itself. */
function frontsSection(data, options, hasDoors) {
  if (!hasDoors) return `<div class="section"><h2>תמונה על החזית</h2><p class="small">כדי לבחור תמונה צריך ארון עם דלתות.</p></div>`;
  const price = options.front_price == null ? "אין מחיר" : `+${money(options.front_price, options.currency)} לדלת`;
  const tile = ([code, f]) => `<button type="button" class="tile" data-act="front" data-v="${esc(code)}" ${pressed(data.front === code)}>
        <img class="pic" src="${esc(frontImage(code, "thumb"))}" alt="" width="320" height="320" loading="lazy"><div class="cap"><span>${esc(f.name)}</span></div></button>`;
  return `<div class="section"><h2>תמונה על החזית</h2>
      <p class="small">תמונה אחת על כל הדלתות · ${price}. התמונה זזה על הארון כשעוברים על הדלת או נוגעים בה.</p>
      <p class="ok-note small">${FUTURE_NOTE}.</p>
      <div class="chips">${chip("front", "", "בלי תמונה", !data.front)}</div>
      ${Object.entries(FRONT_CATEGORIES).map(([key, title]) => {
        const list = Object.entries(FRONTS).filter(([, f]) => f.category === key);
        return list.length ? `<h3 class="front-cat">${title}</h3><div class="tiles">${list.map(tile).join("")}</div>` : "";
      }).join("")}
      ${data.mirror ? `<p class="small">בחירת תמונה תבטל את דלת המראה.</p>` : ""}</div>`;
}

function stepExterior({ data, options }) {
  const tex = (m) => `background: repeating-linear-gradient(170deg, ${m.color} 0 9px, ${m.edge}33 9px 11px, ${m.color} 11px 20px)`;
  const pct = (m) => (m.price_pct == null ? "אין מחיר" : m.price_pct === 100 ? "בסיס" : `${m.price_pct > 100 ? "+" : ""}${m.price_pct - 100}%`);
  const hasDoors = data.doors !== "none";
  return `<h1>חוץ</h1>
    <div class="section"><h2>חומר</h2><div class="tiles">
      ${options.materials.map((m) => `<button type="button" class="tile" data-act="material" data-v="${esc(m.code)}" ${pressed(data.material === m.code)}>
        <div class="tex" style="${tex(m)}"></div><div class="cap"><span>${esc(m.name)}</span><span class="small">${pct(m)}</span></div></button>`).join("")}</div></div>
    <div class="section"><h2>דלתות</h2><div class="chips">
      ${Object.entries(LABELS.doors).map(([k, l]) => chip("doors", k, l, data.doors === k)).join("")}</div>
      <label class="switch"><input type="checkbox" data-act="mirror" ${data.mirror ? "checked" : ""} ${hasDoors ? "" : "disabled"}> דלת מראה באמצע</label>
      ${data.front ? `<p class="small">דלת מראה תחליף את התמונה שבחזית.</p>` : ""}</div>
    ${frontsSection(data, options, hasDoors)}
    ${hasDoors ? `<div class="section"><h2>ידיות</h2><div class="chips">
      ${Object.entries(LABELS.handle).map(([k, l]) => chip("handle", k, l, data.handle === k)).join("")}</div></div>` : ""}`;
}

function stepSummary({ data, issues, quote, materials, locked, admin, orderMode, order }) {
  let status;
  if (orderMode) {
    status = `<div class="ok-note"><strong>מצב נגר · הזמנה ${orderMode}</strong><p class="small">ערכו את העיצוב ושלחו ללקוח גרסה מתוקנת עם מחיר מעודכן.</p>
      <div class="field"><label for="rev-note">הערה ללקוח</label><textarea id="rev-note" rows="3" maxlength="2000" placeholder="למה שיניתי…"></textarea></div>
      <button class="btn primary" data-act="revise" ${issues.length || !quote.available ? "disabled" : ""}>שליחת גרסה מתוקנת ללקוח</button></div>`;
  } else if (order) {
    status = `<div class="ok-note"><strong>נשלח לבדיקת הנגר · הזמנה מספר ${order.id}</strong>
      <p class="small">נעדכן כשהנגר יבדוק. התשלום יתאפשר רק אחרי אישור הנגר.</p><a class="link-arrow" href="account.html?order=${order.id}">למעקב באזור האישי</a></div>`;
  } else if (locked) {
    status = `<div class="ok-note">העיצוב נשלח לבדיקת הנגר ונעול לשינויים. <a href="account.html">לאזור האישי</a></div>`;
  } else if (issues.length) {
    status = `<div class="alert" role="alert"><strong>יש ${issues.length} בעיות לתקן לפני השליחה.</strong><p class="small">הן מסומנות באדום על הארון, עם כפתור תיקון.</p></div>`;
  } else if (!quote.available) {
    status = `<div class="alert">אין כרגע מחיר לעיצוב הזה, ולכן אי אפשר לשלוח אותו. נסו חומר אחר או פנו לנגריה.</div>`;
  } else {
    status = `<div class="ok-note"><strong>תקין ומוכן.</strong><p class="small">הנגר יבדוק את העיצוב ואת המידות. משלמים רק אחרי שהנגר מאשר.</p>
      <button class="btn primary" data-act="submit">שליחה לבדיקת הנגר</button></div>`;
  }
  const catalog = admin && !orderMode ? `<div class="section"><button class="btn" data-act="catalog-save">שמירה כדגם בקטלוג</button></div>` : "";
  return `<h1>סיכום</h1><div class="section">${status}</div>
    <div class="section"><h2>מפרט</h2>${specTable(specRows(data, materials))}</div>${catalog}
    <p class="small">מחיר כולל: <span class="price">${money(quote.total, quote.currency)}</span></p>`;
}

export function renderStep(step, ctx) {
  return [stepDimensions, stepInterior, stepExterior, stepSummary][step - 1](ctx);
}

export function renderPrice(quote, step) {
  const total = quote.available
    ? `<strong class="price">${money(quote.total, quote.currency)}</strong>`
    : `<span class="small" style="color:var(--bad)">אין מחיר: חסר חוק תמחור</span>`;
  return `<div class="lines">${quote.lines.map((l) => `<div class="row"><span>${esc(l.label)}</span><span class="price">${money(l.amount, quote.currency)}</span></div>`).join("")}
      ${quote.notes.map((n) => `<div class="row"><span>${esc(n.label)}</span><span>${esc(n.text)}</span></div>`).join("")}</div>
    <div class="total"><span>סה״כ ${quote.example ? `<span class="badge example">מחירים לדוגמה</span>` : ""}</span>${total}</div>
    <div class="nav"><button class="btn" data-act="prev" ${step === 1 ? "disabled" : ""}>הקודם</button>
      <button class="btn primary" data-act="next" ${step === 4 ? "disabled" : ""}>הבא</button></div>`;
}
