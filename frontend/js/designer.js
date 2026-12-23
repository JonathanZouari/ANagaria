// Designer controller. One configuration state (the server's latest view) drives panel, price, 3D and Noa (FR-09).
import { api, auth, guest } from "./api.js";
import { createChat } from "./chat.js";
import { renderPrice, renderStep, STEPS } from "./panel.js";
import { describeChange, describeDesign } from "./describe.js";
import { announce, authModal, esc, LOGO, modal, setFieldError, toast } from "./ui.js";
import { Viewer } from "./viewer3d.js";
import { initA11yMenu } from "./a11y-menu.js";

const params = new URLSearchParams(location.search);
const $ = (sel) => document.querySelector(sel);
const orderMode = auth.user?.role === "admin" && params.get("order") ? Number(params.get("order")) : null;

let S = { view: null, options: null, step: Number(params.get("step")) || 1, visited: new Set([1]), selected: null,
          mode: "wood", doorsOpen: true, clothes: false, lighting: false, order: null, materials: {} };
const set = (patch) => {
  const prev = S.view;
  S = { ...S, ...patch };
  // Announce what the server's new state changed, whoever made the change (panel, Noa, reload after an error).
  if (patch.view && prev && patch.view.version !== prev.version) announce(describeChange(prev.data, patch.view.data, S.materials));
  render();
};

let viewer, chat, queue = Promise.resolve();

// ---------- server state ----------

function change(op, args) {
  // Serialize edits so each one is applied on top of the version the previous one produced.
  queue = queue.then(async () => {
    try {
      const view = await api(`/configurations/${S.view.id}`, { method: "PATCH", configId: S.view.id,
        body: { expected_version: S.view.version, op, args } });
      set({ view });
    } catch (err) {
      toast(err.message, undefined, { error: true });
      if (err.status === 409) await reload();
      else render();  // restore inputs to the server's values
    }
  });
  return queue;
}

async function reload() {
  try { set({ view: await api(`/configurations/${S.view.id}`, { configId: S.view.id }) }); } catch (err) { toast(err.message, undefined, { error: true }); }
}

async function start() {
  const options = await api("/catalog/options");
  let view;
  if (params.get("id")) {
    view = await api(`/configurations/${params.get("id")}`, { configId: params.get("id") });
  } else {
    const model = params.get("model");
    view = await api("/configurations", { method: "POST",
      body: model ? { model_id: Number(model) } : { category: params.get("category") === "walkin" ? "walkin" : "wardrobe" } });
    if (view.guest_token) guest.set(view.id, view.guest_token);
    const next = new URLSearchParams({ id: view.id });
    if (params.get("step")) next.set("step", params.get("step"));
    history.replaceState(null, "", `?${next}`);
  }
  const visited = new Set(view.version > 1 || params.get("step") ? [1, 2, 3, 4] : [1]);
  viewer = new Viewer($(".stage"), { onCellClick: (cell) => set({ selected: cell, step: 2, visited: new Set([...S.visited, 2]) }), onAssembly });
  viewer.setMaterials(options.materials);
  if (location.hostname === "localhost") window.__viewer = viewer;  // e2e tests only
  S = { ...S, options, view, visited, materials: Object.fromEntries(options.materials.map((m) => [m.code, m.name])) };
  chat = createChat($("#chat"), {
    getConfig: () => S.view, beforeSend: () => queue, onConfig: (view) => set({ view }), reload,
    selected: () => S.selected, suggestions,
  });
  render();
}

// ---------- rendering ----------

function suggestions() {
  const list = [];
  if (S.view?.issues.length) list.push("תתקני את הבעיה");
  if (S.selected) list.push("תוסיפי 2 מגירות בתא שנבחר");
  list.push(S.view?.data.material === "walnut" ? "תחליפי לאלון טבעי" : "תחליפי לעץ אגוז", "כמה זה עולה ולמה?");
  return list;
}

function render() {
  if (!S.view) return;
  const { view, step } = S;
  const locked = view.locked && !orderMode;
  $("#logo").innerHTML = LOGO;
  $("#stepper").innerHTML = STEPS.map((name, i) => {
    const n = i + 1, done = S.visited.has(n) && n !== step;
    return `<button type="button" data-step="${n}" ${n === step ? 'aria-current="step"' : ""} ${S.visited.has(n) ? "" : "disabled"}>
      <span class="n">${done ? "✓" : n}</span>${name}</button>`;
  }).join("");
  $("#save-state").textContent = orderMode ? `מצב נגר · הזמנה ${orderMode}` : view.locked ? "נשלח לבדיקה" : view.saved ? "נשמר באזור האישי" : "טיוטה, לא שמורה";
  $("#head-actions").innerHTML = orderMode ? `<a class="btn sm" href="admin.html?order=${orderMode}">חזרה להזמנה</a>`
    : view.locked ? `<a class="btn sm" href="account.html">לאזור האישי</a>` : `<button class="btn sm" data-act="save">שמירה</button>`;

  const quote = view.quote;
  $("#panel").innerHTML = renderStep(step, { data: view.data, c: S.options.constraints, options: S.options, selected: S.selected,
    issues: view.issues, quote, materials: S.materials, locked, admin: auth.user?.role === "admin", orderMode, order: S.order });
  $("#price").innerHTML = renderPrice(quote, step);
  $("#issues").innerHTML = view.issues.map((iss, i) => `<div class="issue-card"><p><strong>לא ניתן לייצר כך:</strong> ${esc(iss.message)}</p>
      ${iss.fix && !locked ? `<button class="btn primary sm" data-fix="${i}">${esc(iss.fix.label)}</button>` : ""}</div>`).join("");
  document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === S.mode)));
  $("#doors-btn").textContent = S.doorsOpen ? "סגירת דלתות" : "פתיחת דלתות";
  $("#clothes-btn").setAttribute("aria-pressed", String(S.clothes));
  $("#build-btn").disabled = S.mode === "lines";
  $("#clothes-btn").disabled = S.mode === "lines";  // the drawing view never shows clothes
  const night = S.lighting && S.mode !== "lines";
  $("#light-btn").setAttribute("aria-pressed", String(S.lighting));
  $("#light-btn").disabled = S.mode === "lines";
  $(".stage").classList.toggle("night", night);
  viewer.update(view.data, S.options.constraints, { selected: S.selected, mode: S.mode, doorsOpen: S.doorsOpen,
    badCells: view.issues.filter((i) => i.cell != null).map((i) => [i.wall, i.cell]) });
  renderDescription();
  chat.refresh();
}

/** The assembly started or ended. The two buttons swap, and keyboard focus goes with them. */
function onAssembly(running) {
  const build = $("#build-btn"), skip = $("#skip-btn"), focused = document.activeElement;
  skip.hidden = !running;
  if (running && focused === build) skip.focus();
  build.disabled = running || S.mode === "lines";
  if (!running && focused === skip) build.focus();
}

function renderDescription() {
  const { summary, cells } = describeDesign(S.view.data, S.materials);
  $("#design-summary").textContent = summary;
  const box = $(".desc-cells");
  const had = box.contains(document.activeElement) ? document.activeElement.dataset : null;
  const sel = S.selected;
  const active = had ? [Number(had.wall), Number(had.cell)] : sel ? [sel.wall, sel.cell] : [0, 0];
  box.innerHTML = cells.map((c, i) => `${i && c.cell === 0 ? '<span class="wall-break" aria-hidden="true"></span>' : ""}<button type="button"
      data-act="cell" data-wall="${c.wall}" data-cell="${c.cell}" aria-pressed="${!!sel && sel.wall === c.wall && sel.cell === c.cell}"
      tabindex="${c.wall === active[0] && c.cell === active[1] ? 0 : -1}">${esc(c.label)}</button>`).join("");
  if (!box.querySelector('[tabindex="0"]')) box.querySelector("button")?.setAttribute("tabindex", "0");
  if (had) box.querySelector(`[data-wall="${had.wall}"][data-cell="${had.cell}"]`)?.focus();
}

/** Roving focus in the cell list. RTL: ArrowLeft is the next cell. Arrows stop at the end of a wall. */
function onCellKey(e) {
  const btn = e.target.closest(".desc-cells button");
  if (!btn) return;
  const all = [...document.querySelectorAll(".desc-cells button")];
  const wall = Number(btn.dataset.wall), walls = S.view.data.walls.length;
  const inWall = all.filter((b) => Number(b.dataset.wall) === wall);
  const i = inWall.indexOf(btn);
  let to = null;
  if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
    to = inWall[i + 1];
    if (!to) announce(walls > 1 ? `סוף קיר ${wall + 1}` : "התא האחרון");
  } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
    to = inWall[i - 1];
    if (!to) announce(walls > 1 ? `תחילת קיר ${wall + 1}` : "התא הראשון");
  } else if (e.key === "Home") to = inWall[0];
  else if (e.key === "End") to = inWall[inWall.length - 1];
  else if (e.key === "PageDown" || e.key === "PageUp") {
    const w = wall + (e.key === "PageDown" ? 1 : -1);
    to = all.find((b) => Number(b.dataset.wall) === w);
    if (!to) announce(e.key === "PageDown" ? "זה הקיר האחרון" : "זה הקיר הראשון");
  } else return;
  e.preventDefault();
  if (!to) return;
  all.forEach((b) => b.setAttribute("tabindex", "-1"));
  to.setAttribute("tabindex", "0");
  to.focus();
}

// ---------- actions ----------

const cellOf = () => S.selected && S.view.data.walls[S.selected.wall]?.cells[S.selected.cell];
const goStep = (n) => set({ step: n, visited: new Set([...S.visited, n]) });

async function ensureUser(reason) {
  return auth.user || (await authModal(reason));
}

async function save() {
  if (!(await ensureUser("save"))) return;
  await queue;
  try {
    set({ view: await api(`/configurations/${S.view.id}/save`, { method: "POST", configId: S.view.id }) });
    guest.drop(S.view.id);
    toast("העיצוב נשמר באזור האישי");
  } catch (err) { toast(err.message, undefined, { error: true }); }
}

async function submit() {
  if (!(await ensureUser("submit"))) return;
  await queue;
  try {
    const order = await api(`/configurations/${S.view.id}/submit`, { method: "POST", configId: S.view.id });
    guest.drop(S.view.id);
    S = { ...S, order };
    await reload();
  } catch (err) {
    toast(err.message, undefined, { error: true });
    await reload();
  }
}

async function revise() {
  await queue;
  try {
    await api(`/admin/orders/${orderMode}/revision`, { method: "POST", body: { notes: $("#rev-note")?.value || "" } });
    location.href = `admin.html?order=${orderMode}`;
  } catch (err) { toast(err.message, undefined, { error: true }); }
}

async function saveToCatalog() {
  await queue;
  const result = await modal(`<h2>שמירה כדגם בקטלוג</h2><form>
      <div class="field"><label for="m-title">שם הדגם</label><input id="m-title" name="title" required minlength="2"></div>
      <div class="field"><label for="m-desc">תיאור</label><textarea id="m-desc" name="description" rows="2"></textarea></div>
      <div class="field"><label for="m-price">מחיר קבוע (ריק = מחיר מחושב)</label><input id="m-price" name="price" type="number" min="0" dir="ltr"></div>
      <div style="display:flex;gap:10px"><button class="btn primary">שמירה</button><button class="btn" type="button" data-cancel>ביטול</button></div></form>`,
  (el, close) => {
    el.querySelector("[data-cancel]").onclick = () => close(null);
    el.querySelector("form").onsubmit = (e) => { e.preventDefault(); close(Object.fromEntries(new FormData(e.target))); };
  });
  if (!result) return;
  try {
    await api("/admin/catalog/models", { method: "POST", body: { config_id: S.view.id, title: result.title,
      description: result.description, fixed_price: result.price === "" ? null : Number(result.price) } });
    toast("הדגם נוסף לקטלוג");
  } catch (err) { toast(err.message, undefined, { error: true }); }
}

function onDimension(input) {
  const [lo, hi] = [Number(input.min), Number(input.max)];
  const v = Number(input.value);
  const ok = input.value !== "" && Number.isFinite(v) && v >= lo && v <= hi;
  setFieldError(input, ok ? null : `הערך חייב להיות בין ${lo} ל-${hi} ס״מ`);
  if (!ok) return;  // the 3D keeps the last valid value until the field is fixed
  change("set_dimensions", { [input.dataset.dim]: Math.round(v * 10), wall: Number(input.dataset.wall) });
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-act], [data-step], [data-fix], [data-mode]");
  if (!t || t.disabled || !S.view) return;
  if (t.dataset.step) return goStep(Number(t.dataset.step));
  if (t.dataset.fix) { const fix = S.view.issues[Number(t.dataset.fix)]?.fix; return fix && change(fix.op, fix.args); }
  if (t.dataset.mode) { set({ mode: t.dataset.mode }); return; }
  const v = t.dataset.v, cell = cellOf();
  switch (t.dataset.act) {
    case "category": return change("set_category", { category: v, walls: v === "walkin" ? 2 : 1 });
    case "walls": return change("set_category", { category: "walkin", walls: Number(v) });
    case "template": return change("apply_template", { name: v });
    case "cell": return set({ selected: { wall: Number(t.dataset.wall), cell: Number(t.dataset.cell) }, step: 2, visited: new Set([...S.visited, 2]) });
    case "kind": return cell && change("update_cell", { ...S.selected, kind: v });
    case "count": return cell && change("update_cell", { ...S.selected, [t.dataset.field]: cell[t.dataset.field] + Number(t.dataset.delta) });
    case "material": return change("set_appearance", { material: v });
    case "doors": return change("set_appearance", { doors: v });
    case "handle": return change("set_appearance", { handle: v });
    case "prev": return goStep(Math.max(1, S.step - 1));
    case "next": return goStep(Math.min(4, S.step + 1));
    case "save": return save();
    case "submit": return submit();
    case "revise": return revise();
    case "catalog-save": return saveToCatalog();
  }
});

document.addEventListener("change", (e) => {
  if (e.target.matches("[data-dim]")) onDimension(e.target);
  if (e.target.matches('[data-act="mirror"]')) change("set_appearance", { mirror: e.target.checked });
});

$("#doors-btn").addEventListener("click", () => { S = { ...S, doorsOpen: !S.doorsOpen }; viewer.setDoors(S.doorsOpen); render(); });
$("#clothes-btn").addEventListener("click", () => { S = { ...S, clothes: !S.clothes }; viewer.setClothes(S.clothes); render(); });
$("#light-btn").addEventListener("click", () => { S = { ...S, lighting: !S.lighting }; viewer.setLighting(S.lighting); render(); });
$("#build-btn").addEventListener("click", () => {
  if (viewer.assemble()) announce("מציג איך הארון נבנה: גוף, מחיצות, מדפים, מגירות ודלתות, לפי מה שיש בארון");
});
$("#skip-btn").addEventListener("click", () => viewer.skipAssembly());
$("#fit-btn").addEventListener("click", () => viewer.fit());
document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.view === "rotate") viewer.rotate(Number(b.dataset.v)); else viewer.zoom(Number(b.dataset.v));
}));
$(".desc-cells").addEventListener("keydown", onCellKey);
initA11yMenu($("#a11y-btn"));

start().catch((err) => {
  $("#panel").innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div><p><a href="index.html">חזרה לדף הבית</a></p>`;
});
