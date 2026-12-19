// Catalog list with side filters (U07).
import { api } from "./api.js";
import { cm, ltr, elevationSVG, esc, footer, header, LABELS, money } from "./ui.js";
import { T } from "./strings.he.js";

const t = T.catalog;

header("catalog");
footer();

const customize = new URLSearchParams(location.search).has("customize");
let models = [], materials = [];
let F = { type: "all", doors: "all", maxWidth: 0, material: "all", sort: "rec" };
const set = (patch) => { F = { ...F, ...patch }; render(); };
const width = (m) => m.template.walls.reduce((s, w) => s + w.width, 0);

function filters() {
  const group = (title, key, opts) => `<div class="section" style="margin-bottom:20px"><h2 style="font-size:16px">${title}</h2><div class="chips">
    ${opts.map(([v, l, sw]) => `<button type="button" class="chip soft" data-k="${key}" data-v="${esc(v)}" aria-pressed="${String(F[key]) === String(v)}">
      ${sw ? `<span aria-hidden="true" style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${esc(sw)};border:1px solid var(--ln);margin-inline-end:6px;vertical-align:-2px"></span>` : ""}${esc(l)}</button>`).join("")}</div></div>`;
  const f = t.filters, all = T.common.all;
  return group(f.type, "type", [["all", all], ...Object.entries(f.types)])
    + group(f.doors, "doors", [["all", all], ...Object.entries(f.doorTypes)])
    + group(f.maxWidth, "maxWidth", [[0, all], ...[1500, 2000, 3000].map((mm) => [mm, f.upTo(mm / 10)])])
    + group(f.material, "material", [["all", all], ...materials.map((m) => [m.code, m.name, m.color])])
    + `<button class="btn ghost" data-clear>${f.clear}</button>`;
}

function row(m) {
  const d = m.template, mat = materials.find((x) => x.code === d.material);
  return `<article class="card" style="display:flex;gap:20px;align-items:center;flex-wrap:wrap">
    <div class="thumb" style="width:180px">${elevationSVG(d, { width: 160 })}</div>
    <div style="flex:1;min-width:200px"><span class="small">${LABELS.category[d.category]}</span><h2 style="margin:2px 0 6px">${esc(m.title)}</h2>
      <p class="small" style="margin:0">${T.common.cmText(ltr(`${d.walls.map((w) => cm(w.width)).join(" + ")} × ${cm(d.height)} × ${cm(d.depth)}`))} · ${esc(mat?.name || d.material)} · ${LABELS.doors[d.doors]}</p>
      ${m.description ? `<p class="small" style="margin:4px 0 0">${esc(m.description)}</p>` : ""}</div>
    <div style="text-align:end;min-width:180px"><span class="small">${m.price.mode === "fixed" ? t.fixedPrice : t.computedPrice}</span>
      <div class="price" style="font-size:24px;font-weight:700">${m.price.available ? money(m.price.total, m.price.currency) : t.noPrice}</div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;flex-wrap:wrap">
        <a class="btn primary sm" href="designer.html?model=${m.id}">${t.customize}</a>
        ${customize ? "" : `<a class="btn sm" href="designer.html?model=${m.id}&step=4">${t.details}</a>`}</div></div></article>`;
}

function render() {
  let list = models.filter((m) => (F.type === "all" || m.category === F.type) && (F.doors === "all" || m.template.doors === F.doors)
    && (!F.maxWidth || width(m) <= F.maxWidth) && (F.material === "all" || m.template.material === F.material));
  const price = (m) => m.price.total ?? Infinity;
  if (F.sort !== "rec") list = [...list].sort((a, b) => (F.sort === "asc" ? price(a) - price(b) : price(b) - price(a)));
  document.getElementById("filters").innerHTML = filters();
  document.getElementById("count").textContent = t.count(list.length) + (customize ? t.pickToCustomize : "");
  document.getElementById("results").innerHTML = list.length ? list.map(row).join("")
    : `<div class="card"><p>${t.empty}</p><a class="link-arrow" href="designer.html?category=wardrobe">${t.fromScratch}</a></div>`;
}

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
