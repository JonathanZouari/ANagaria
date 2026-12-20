import { he } from "./strings.he.js";
// Catalog list with side filters (U07).
import { api } from "./api.js";
import { cm, ltr, elevationSVG, esc, footer, header, LABELS, modal, money } from "./ui.js";
import { comparisonRows, toggleSelection } from "./catalog-compare.mjs";

header("catalog");
footer();

const customize = new URLSearchParams(location.search).has("customize");
let models = [], materials = [];
let selected = new Set();
let F = { type: "all", doors: "all", maxWidth: 0, material: "all", sort: "rec" };
const set = (patch) => { F = { ...F, ...patch }; render(); };
const width = (m) => m.template.walls.reduce((s, w) => s + w.width, 0);

function filters() {
  const group = (title, key, opts) => `<div class="section" style="margin-bottom:20px"><h2 style="font-size:16px">${title}</h2><div class="chips">
    ${opts.map(([v, l, sw]) => `<button type="button" class="chip soft" data-k="${key}" data-v="${esc(v)}" aria-pressed="${String(F[key]) === String(v)}">
      ${sw ? `<span aria-hidden="true" style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${esc(sw)};border:1px solid var(--ln);margin-inline-end:6px;vertical-align:-2px"></span>` : ""}${esc(l)}</button>`).join("")}</div></div>`;
  return group((he("catalog_js_0128")), "type", [["all", (he("catalog_js_0129"))], ["wardrobe", (he("catalog_js_0130"))], ["walkin", (he("catalog_js_0131"))]])
    + group((he("admin_js_0058")), "doors", [["all", (he("catalog_js_0129"))], ["hinged", (he("catalog_js_0132"))], ["sliding", (he("catalog_js_0133"))], ["none", (he("catalog_js_0134"))]])
    + group((he("catalog_js_0135")), "maxWidth", [[0, (he("catalog_js_0129"))], [1500, (he("catalog_js_0136"))], [2000, (he("catalog_js_0137"))], [3000, (he("catalog_js_0138"))]])
    + group((he("admin_js_0075")), "material", [["all", (he("catalog_js_0129"))], ...materials.map((m) => [m.code, m.name, m.color])])
    + `<button class="btn ghost" data-clear>${he("catalog_js_0139")}</button>`;
}

function row(m) {
  const d = m.template, mat = materials.find((x) => x.code === d.material);
  return `<article class="card" style="display:flex;gap:20px;align-items:center;flex-wrap:wrap">
    <div class="thumb" style="width:180px">${elevationSVG(d, { width: 160 })}</div>
    <div style="flex:1;min-width:200px"><span class="small">${LABELS.category[d.category]}</span><h2 style="margin:2px 0 6px">${esc(m.title)}</h2>
      <p class="small" style="margin:0">${ltr(`${d.walls.map((w) => cm(w.width)).join(" + ")} × ${cm(d.height)} × ${cm(d.depth)}`)} ${he("catalog_js_0145")}· ${esc(mat?.name || d.material)} · ${LABELS.doors[d.doors]}</p>
      ${m.description ? `<p class="small" style="margin:4px 0 0">${esc(m.description)}</p>` : ""}</div>
    <div style="text-align:end;min-width:180px"><span class="small">${m.price.mode === "fixed" ? (he("admin_js_0102")) : (he("catalog_js_0140"))}</span>
      <div class="price" style="font-size:24px;font-weight:700">${m.price.available ? money(m.price.total, m.price.currency) : (he("catalog_js_0141"))}</div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;flex-wrap:wrap">
        <button type="button" class="btn sm" data-compare-id="${m.id}" aria-pressed="${selected.has(m.id)}"
          ${selected.size >= 3 && !selected.has(m.id) ? "disabled" : ""}>${selected.has(m.id) ? (he("catalog_js_0142")) : (he("catalog_js_0143"))}</button>
        <a class="btn primary sm" href="designer.html?model=${m.id}">${he("catalog_js_0146")}</a>
        ${customize ? "" : `<a class="btn sm" href="designer.html?model=${m.id}&step=4">${he("catalog_js_0144")}</a>`}</div></div></article>`;
}

function render() {
  let list = models.filter((m) => (F.type === "all" || m.category === F.type) && (F.doors === "all" || m.template.doors === F.doors)
    && (!F.maxWidth || width(m) <= F.maxWidth) && (F.material === "all" || m.template.material === F.material));
  const price = (m) => m.price.total ?? Infinity;
  if (F.sort !== "rec") list = [...list].sort((a, b) => (F.sort === "asc" ? price(a) - price(b) : price(b) - price(a)));
  document.getElementById("filters").innerHTML = filters();
  document.getElementById("count").textContent = `${list.length} ${he("catalog_js_0148")}${customize ? (he("catalog_js_0147")) : ""}`;
  document.getElementById("results").innerHTML = list.length ? list.map(row).join("")
    : `<div class="card"><p>${he("catalog_js_0149")}</p><a class="link-arrow" href="designer.html?category=wardrobe">${he("catalog_js_0150")}</a></div>`;
  const names = models.filter(m => selected.has(m.id)).map(m => m.title);
  document.getElementById("compare-status").textContent = names.length
    ? `${names.length} ${he("catalog_js_0151")}· ${names.join(" · ")}` : (he("catalog_js_0152"));
  document.getElementById("compare-open").disabled = selected.size < 2;
  document.getElementById("compare-clear").disabled = !selected.size;
}

function displayValue(key, value) {
  if (key === "width") return value.map(cm).join(" + ") + (he("catalog_js_0153"));
  if (key === "height" || key === "depth") return cm(value) + (he("catalog_js_0153"));
  if (key === "material") return materials.find(m => m.code === value)?.name || value;
  if (key === "doors") return LABELS.doors[value] || value;
  if (key === "price") return value ? money(value[0], value[1]) : (he("catalog_js_0154"));
  return String(value);
}

async function showComparison() {
  const chosen = models.filter(m => selected.has(m.id));
  if (chosen.length < 2 || chosen.length > 3) return;
  const rows = comparisonRows(chosen);
  const heads = chosen.map(m => `<th scope="col"><div class="compare-thumb">${elevationSVG(m.template, { width: 150 })}</div>
    ${esc(m.title)}<br><a class="btn sm" href="designer.html?model=${m.id}">${he("catalog_js_0155")}</a></th>`).join("");
  const body = rows.map(r => `<tr class="${r.different ? "changed" : ""}"><th scope="row">${esc(r.label)}
    ${r.different ? ("<span class=\"diff-label\">"+he("catalog_js_0156")+"</span>") : ""}</th>
    ${r.values.map(v => `<td>${esc(displayValue(r.key, v))}</td>`).join("")}</tr>`).join("");
  await modal(`<h2>${he("catalog_js_0157")}</h2><p class="small">${he("catalog_js_0158")}</p>
    <div class="compare-scroll"><table class="spec"><thead><tr><th scope="col">${he("catalog_js_0159")}</th>${heads}</tr></thead>
    <tbody>${body}</tbody></table></div><button type="button" class="btn" data-close>${he("catalog_js_0160")}</button>`, (el, close) => {
    el.classList.add("catalog-compare-modal");
    el.querySelector("[data-close]").onclick = () => close(null);
  });
}

document.getElementById("results").addEventListener("click", e => {
  const button = e.target.closest("[data-compare-id]");
  if (!button) return;
  const id = Number(button.dataset.compareId);
  selected = toggleSelection(selected, id);
  render();
  document.querySelector(`[data-compare-id="${id}"]`)?.focus();
});
document.getElementById("compare-open").onclick = showComparison;
document.getElementById("compare-clear").onclick = () => { selected = new Set(); render(); };

document.getElementById("filters").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.hasAttribute("data-clear")) return set({ type: "all", doors: "all", maxWidth: 0, material: "all" });
  const { k, v } = b.dataset;
  set({ [k]: k === "maxWidth" ? Number(v) : v });
  document.querySelector(`#filters [data-k="${k}"][data-v="${CSS.escape(v)}"]`)?.focus();  // keep keyboard focus
});
document.getElementById("sort").addEventListener("change", (e) => set({ sort: e.target.value }));

Promise.all([api("/catalog/models"), api("/catalog/options")]).then(([m, o]) => {
  models = m;
  materials = o.materials;
  render();
}).catch((err) => { document.getElementById("results").innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`; });
