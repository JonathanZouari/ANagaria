// Designer control panel: one HTML renderer per step. Events are delegated in designer.js via data-act.
import { cellWidth } from "./geometry.js";
import { cm, elevationSVG, esc, LABELS, money, specRows, specTable } from "./ui.js";
import { T } from "./strings.he.js";

const P = T.panel;

export const STEPS = P.steps;

const pressed = (on) => `aria-pressed="${on}"`;
const chip = (act, value, label, on, extra = "") => `<button type="button" class="chip" data-act="${act}" data-v="${esc(value)}" ${pressed(on)} ${extra}>${esc(label)}</button>`;

function dimField(id, label, valueMm, [lo, hi], dim, wall = 0, disabled = false) {
  return `<div class="field" data-field="${id}">
    <label for="${id}">${esc(label)}</label>
    <div class="box"><input id="${id}" type="number" inputmode="decimal" step="0.5" min="${lo / 10}" max="${hi / 10}" value="${valueMm / 10}"
      data-dim="${dim}" data-wall="${wall}" aria-describedby="${id}-help" ${disabled ? "disabled" : ""}><span class="unit">${T.common.cm}</span></div>
    <span class="help" id="${id}-help">${P.range(cm(lo), cm(hi))}</span></div>`;
}

function stepDimensions({ data, c, locked }) {
  const walkin = data.category === "walkin";
  const t = P.dims, shapes = t.shapes;
  return `<h1>${t.title}</h1>
    <div class="section"><h2>${t.what}</h2><div class="chips">
      ${chip("category", "wardrobe", LABELS.category.wardrobe, !walkin)}${chip("category", "walkin", LABELS.category.walkin, walkin)}</div>
      ${walkin ? `<div class="chips" style="margin-top:10px">${[1, 2, 3].map((n) => chip("walls", n, shapes[n], data.walls.length === n)).join("")}</div>` : ""}</div>
    <div class="section"><h2>${t.sizes}</h2>
      ${data.walls.map((w, i) => dimField(`w${i}`, walkin ? t.wallWidth(i + 1) : t.width, w.width, c.width, "width", i, locked)).join("")}
      ${dimField("h", t.height, data.height, c.height, "height", 0, locked)}
      ${dimField("d", t.depth, data.depth, c.depth, "depth", 0, locked)}
      ${data.walls.map((w, i) => `<p class="small">${t.cellsLine(walkin ? i + 1 : 0, w.cells.length, cm(cellWidth(w)))}</p>`).join("")}
      <p class="ok-note small">${t.verify}</p></div>`;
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
  const t = P.interior;
  let editor = `<p class="small">${t.pickCell}</p>`;
  const cell = selected && data.walls[selected.wall]?.cells[selected.cell];
  if (cell) {
    const where = data.walls.length > 1 ? T.common.wallCell(selected.wall + 1, selected.cell + 1) : T.common.cell(selected.cell + 1);
    const counter = (field, label) => `<div class="row"><span>${label}</span><div class="counter">
        <button type="button" data-act="count" data-field="${field}" data-delta="-1" aria-label="${t.less(label)}" ${cell[field] <= 0 || locked ? "disabled" : ""}>−</button>
        <output aria-live="polite">${cell[field]}</output>
        <button type="button" data-act="count" data-field="${field}" data-delta="1" aria-label="${t.more(label)}" ${cell[field] >= c.max_count || locked ? "disabled" : ""}>+</button></div></div>`;
    editor = `<div class="editor" aria-label="${t.editing(where)}"><strong>${where}</strong>
      <div class="chips">${Object.entries(LABELS.kind).map(([k, l]) => chip("kind", k, l, cell.kind === k)).join("")}</div>
      ${counter("shelves", T.common.shelves)}${counter("drawers", T.common.drawers)}</div>`;
  }
  return `<h1>${t.title}</h1>
    <div class="section"><h2>${t.template}</h2><div class="tiles">
      ${Object.entries(LABELS.template).map(([k, l]) => `<button type="button" class="tile" data-act="template" data-v="${k}" ${pressed(false)}>
        <div class="mini">${elevationSVG(sample(SAMPLE[k]), { width: 110 })}</div><div class="cap"><span>${l}</span></div></button>`).join("")}</div>
      <p class="small">${t.templateNote}</p></div>
    <div class="section"><h2>${t.cells}</h2><div class="cells">
      ${data.walls.map((w, wi) => w.cells.map((cl, ci) => {
        const on = selected && selected.wall === wi && selected.cell === ci;
        const name = t.cellName(data.walls.length > 1 ? wi + 1 : 0, ci + 1);
        return `<button type="button" data-act="cell" data-wall="${wi}" data-cell="${ci}" ${pressed(!!on)} class="${bad.has(`${wi}:${ci}`) ? "bad" : ""}"
          aria-label="${t.cellAria(name, LABELS.kind[cl.kind], cl.shelves, cl.drawers)}">
          <strong>${name}</strong><br>${LABELS.kind[cl.kind]}${cl.drawers ? t.drawersShort(cl.drawers) : ""}</button>`;
      }).join("")).join("")}</div>${editor}</div>`;
}

function stepExterior({ data, options }) {
  const tex = (m) => `background: repeating-linear-gradient(170deg, ${m.color} 0 9px, ${m.edge}33 9px 11px, ${m.color} 11px 20px)`;
  const t = P.exterior;
  const pct = (m) => (m.price_pct == null ? t.noPrice : m.price_pct === 100 ? t.base : `${m.price_pct > 100 ? "+" : ""}${m.price_pct - 100}%`);
  const hasDoors = data.doors !== "none";
  return `<h1>${t.title}</h1>
    <div class="section"><h2>${t.material}</h2><div class="tiles">
      ${options.materials.map((m) => `<button type="button" class="tile" data-act="material" data-v="${esc(m.code)}" ${pressed(data.material === m.code)}>
        <div class="tex" style="${tex(m)}"></div><div class="cap"><span>${esc(m.name)}</span><span class="small">${pct(m)}</span></div></button>`).join("")}</div></div>
    <div class="section"><h2>${t.doors}</h2><div class="chips">
      ${Object.entries(LABELS.doors).map(([k, l]) => chip("doors", k, l, data.doors === k)).join("")}</div>
      <label class="switch"><input type="checkbox" data-act="mirror" ${data.mirror ? "checked" : ""} ${hasDoors ? "" : "disabled"}> ${t.mirror}</label></div>
    ${hasDoors ? `<div class="section"><h2>${t.handles}</h2><div class="chips">
      ${Object.entries(LABELS.handle).map(([k, l]) => chip("handle", k, l, data.handle === k)).join("")}</div></div>` : ""}`;
}

function stepSummary({ data, issues, quote, materials, locked, admin, orderMode, order }) {
  const t = P.summary;
  let status;
  if (orderMode) {
    status = `<div class="ok-note"><strong>${T.designer.carpenterMode(orderMode)}</strong><p class="small">${t.carpenterHelp}</p>
      <div class="field"><label for="rev-note">${t.noteLabel}</label><textarea id="rev-note" rows="3" maxlength="2000" placeholder="${t.notePlaceholder}"></textarea></div>
      <button class="btn primary" data-act="revise" ${issues.length || !quote.available ? "disabled" : ""}>${t.sendRevision}</button></div>`;
  } else if (order) {
    status = `<div class="ok-note"><strong>${t.submitted(order.id)}</strong>
      <p class="small">${t.submittedHelp}</p><a class="link-arrow" href="account.html?order=${order.id}">${t.track}</a></div>`;
  } else if (locked) {
    status = `<div class="ok-note">${t.locked} <a href="account.html">${T.common.toAccount}</a></div>`;
  } else if (issues.length) {
    status = `<div class="alert" role="alert"><strong>${t.issues(issues.length)}</strong><p class="small">${t.issuesHelp}</p></div>`;
  } else if (!quote.available) {
    status = `<div class="alert">${t.noQuote}</div>`;
  } else {
    status = `<div class="ok-note"><strong>${t.ready}</strong><p class="small">${t.readyHelp}</p>
      <button class="btn primary" data-act="submit">${t.submit}</button></div>`;
  }
  const catalog = admin && !orderMode ? `<div class="section"><button class="btn" data-act="catalog-save">${t.saveToCatalog}</button></div>` : "";
  return `<h1>${t.title}</h1><div class="section">${status}</div>
    <div class="section"><h2>${t.spec}</h2>${specTable(specRows(data, materials))}</div>${catalog}
    <p class="small">${t.totalPrice} <span class="price">${money(quote.total, quote.currency)}</span></p>`;
}

export function renderStep(step, ctx) {
  return [stepDimensions, stepInterior, stepExterior, stepSummary][step - 1](ctx);
}

export function renderPrice(quote, step) {
  const t = P.price;
  const total = quote.available
    ? `<strong class="price">${money(quote.total, quote.currency)}</strong>`
    : `<span class="small" style="color:var(--bad)">${t.missingRule}</span>`;
  return `<div class="lines">${quote.lines.map((l) => `<div class="row"><span>${esc(l.label)}</span><span class="price">${money(l.amount, quote.currency)}</span></div>`).join("")}
      ${quote.notes.map((n) => `<div class="row"><span>${esc(n.label)}</span><span>${esc(n.text)}</span></div>`).join("")}</div>
    <div class="total"><span>${T.common.total} ${quote.example ? `<span class="badge example">${t.example}</span>` : ""}</span>${total}</div>
    <div class="nav"><button class="btn" data-act="prev" ${step === 1 ? "disabled" : ""}>${t.prev}</button>
      <button class="btn primary" data-act="next" ${step === 4 ? "disabled" : ""}>${t.next}</button></div>`;
}
