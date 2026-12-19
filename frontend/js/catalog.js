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
  return group("סוג", "type", [["all", "הכול"], ["wardrobe", "ארונות"], ["walkin", "חדרי ארונות"]])
    + group("דלתות", "doors", [["all", "הכול"], ["hinged", "ציר"], ["sliding", "הזזה"], ["none", "פתוח"]])
    + group("רוחב מקסימלי", "maxWidth", [[0, "הכול"], [1500, "עד 150"], [2000, "עד 200"], [3000, "עד 300"]])
    + group("חומר", "material", [["all", "הכול"], ...materials.map((m) => [m.code, m.name, m.color])])
    + `<button class="btn ghost" data-clear>ניקוי סינון</button>`;
}

function row(m) {
  const d = m.template, mat = materials.find((x) => x.code === d.material);
  return `<article class="card" style="display:flex;gap:20px;align-items:center;flex-wrap:wrap">
    <div class="thumb" style="width:180px">${elevationSVG(d, { width: 160 })}</div>
    <div style="flex:1;min-width:200px"><span class="small">${LABELS.category[d.category]}</span><h2 style="margin:2px 0 6px">${esc(m.title)}</h2>
      <p class="small" style="margin:0">${ltr(`${d.walls.map((w) => cm(w.width)).join(" + ")} × ${cm(d.height)} × ${cm(d.depth)}`)} ס״מ · ${esc(mat?.name || d.material)} · ${LABELS.doors[d.doors]}</p>
      ${m.description ? `<p class="small" style="margin:4px 0 0">${esc(m.description)}</p>` : ""}</div>
    <div style="text-align:end;min-width:180px"><span class="small">${m.price.mode === "fixed" ? "מחיר קבוע" : "מחיר מחושב"}</span>
      <div class="price" style="font-size:24px;font-weight:700">${m.price.available ? money(m.price.total, m.price.currency) : "אין מחיר"}</div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;flex-wrap:wrap">
        <button type="button" class="btn sm" data-compare-id="${m.id}" aria-pressed="${selected.has(m.id)}"
          ${selected.size >= 3 && !selected.has(m.id) ? "disabled" : ""}>${selected.has(m.id) ? "הסרה מהשוואה" : "הוספה להשוואה"}</button>
        <a class="btn primary sm" href="designer.html?model=${m.id}">התאמה אישית</a>
        ${customize ? "" : `<a class="btn sm" href="designer.html?model=${m.id}&step=4">פרטים ותלת-ממד</a>`}</div></div></article>`;
}

function render() {
  let list = models.filter((m) => (F.type === "all" || m.category === F.type) && (F.doors === "all" || m.template.doors === F.doors)
    && (!F.maxWidth || width(m) <= F.maxWidth) && (F.material === "all" || m.template.material === F.material));
  const price = (m) => m.price.total ?? Infinity;
  if (F.sort !== "rec") list = [...list].sort((a, b) => (F.sort === "asc" ? price(a) - price(b) : price(b) - price(a)));
  document.getElementById("filters").innerHTML = filters();
  document.getElementById("count").textContent = `${list.length} דגמים${customize ? " · בחרו דגם להתאמה אישית" : ""}`;
  document.getElementById("results").innerHTML = list.length ? list.map(row).join("")
    : `<div class="card"><p>אין דגמים שמתאימים לסינון.</p><a class="link-arrow" href="designer.html?category=wardrobe">עיצוב מאפס</a></div>`;
  const names = models.filter(m => selected.has(m.id)).map(m => m.title);
  document.getElementById("compare-status").textContent = names.length
    ? `${names.length} מתוך 3 נבחרו · ${names.join(" · ")}` : "בחרו 2–3 דגמים להשוואה.";
  document.getElementById("compare-open").disabled = selected.size < 2;
  document.getElementById("compare-clear").disabled = !selected.size;
}

function displayValue(key, value) {
  if (key === "width") return value.map(cm).join(" + ") + " ס״מ";
  if (key === "height" || key === "depth") return cm(value) + " ס״מ";
  if (key === "material") return materials.find(m => m.code === value)?.name || value;
  if (key === "doors") return LABELS.doors[value] || value;
  if (key === "price") return value ? money(value[0], value[1]) : "מחיר לא זמין";
  return String(value);
}

async function showComparison() {
  const chosen = models.filter(m => selected.has(m.id));
  if (chosen.length < 2 || chosen.length > 3) return;
  const rows = comparisonRows(chosen);
  const heads = chosen.map(m => `<th scope="col"><div class="compare-thumb">${elevationSVG(m.template, { width: 150 })}</div>
    ${esc(m.title)}<br><a class="btn sm" href="designer.html?model=${m.id}">המשך עיצוב</a></th>`).join("");
  const body = rows.map(r => `<tr class="${r.different ? "changed" : ""}"><th scope="row">${esc(r.label)}
    ${r.different ? '<span class="diff-label">שונה</span>' : ""}</th>
    ${r.values.map(v => `<td>${esc(displayValue(r.key, v))}</td>`).join("")}</tr>`).join("");
  await modal(`<h2>השוואת דגמים</h2><p class="small">השורות המודגשות מציגות הבדלים בין הדגמים.</p>
    <div class="compare-scroll"><table class="spec"><thead><tr><th scope="col">פרט</th>${heads}</tr></thead>
    <tbody>${body}</tbody></table></div><button type="button" class="btn" data-close>סגירה</button>`, (el, close) => {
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
