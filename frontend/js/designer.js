// Designer controller. One configuration state (the server's latest view) drives panel, price, 3D and Noa (FR-09).
import { api, auth, guest } from "./api.js";
import { createChat } from "./chat.js";
import { renderPrice, renderStep, STEPS } from "./panel.js";
import { announce, authModal, esc, focusHeading, LOGO, modal, money, paint, specRows, toast } from "./ui.js";
import { Viewer } from "./viewer3d.js";

const params = new URLSearchParams(location.search);
const $ = (sel) => document.querySelector(sel);
const orderMode = auth.user?.role === "admin" && params.get("order") ? Number(params.get("order")) : null;

let S = { view: null, options: null, step: Number(params.get("step")) || 1, visited: new Set([1]), selected: null,
          mode: "wood", doorsOpen: true, order: null, materials: {} };
const set = (patch) => { S = { ...S, ...patch }; render(); };

let viewer, chat, queue = Promise.resolve(), saidPrice = null, issuesHtml = "";

// ---------- server state ----------

function change(op, args) {
  // Serialize edits so each one is applied on top of the version the previous one produced.
  // args may be a function: it runs when the edit's turn comes, so quick repeated presses add up.
  queue = queue.then(async () => {
    try {
      const view = await api(`/configurations/${S.view.id}`, { method: "PATCH", configId: S.view.id,
        body: { expected_version: S.view.version, op, args: typeof args === "function" ? args() : args } });
      set({ view });
    } catch (err) {
      toast(err.message);
      if (err.status === 409) await reload();
      else render();  // restore inputs to the server's values
    }
  });
  return queue;
}

async function reload() {
  try { set({ view: await api(`/configurations/${S.view.id}`, { configId: S.view.id }) }); } catch (err) { toast(err.message); }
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
  viewer = new Viewer($(".stage"), { onCellClick: (cell) => set({ selected: cell, step: 2, visited: new Set([...S.visited, 2]) }) });
  viewer.setMaterials(options.materials);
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
  paint($("#stepper"), STEPS.map((name, i) => {
    const n = i + 1, done = S.visited.has(n) && n !== step;
    return `<button type="button" data-step="${n}" ${n === step ? 'aria-current="step"' : ""} ${S.visited.has(n) ? "" : "disabled"}>
      <span class="n">${done ? "✓" : n}</span>${name}</button>`;
  }).join(""));
  $("#save-state").textContent = orderMode ? `מצב נגר · הזמנה ${orderMode}` : view.locked ? "נשלח לבדיקה" : view.saved ? "נשמר באזור האישי" : "טיוטה, לא שמורה";
  paint($("#head-actions"), orderMode ? `<a class="btn sm" href="admin.html?order=${orderMode}">חזרה להזמנה</a>`
    : view.locked ? `<a class="btn sm" href="account.html">לאזור האישי</a>` : `<button class="btn sm" data-act="save">שמירה</button>`);

  const quote = view.quote;
  // Leave the panel alone while a value is being typed: repainting would erase it.
  const a = document.activeElement;
  if (!(a.matches("#panel input[type=number], #panel textarea") && a.value !== a.defaultValue)) paint($("#panel"), renderStep(step, { data: view.data, c: S.options.constraints, options: S.options, selected: S.selected,
    issues: view.issues, quote, materials: S.materials, locked, admin: auth.user?.role === "admin", orderMode, order: S.order }));
  paint($("#price"), renderPrice(quote, step));
  const price = quote.available ? `המחיר: ${money(quote.total, quote.currency)}` : "אין מחיר לעיצוב הזה";
  if (saidPrice !== null && saidPrice !== price) announce(price);
  saidPrice = price;
  $("#stage-desc").textContent = specRows(view.data, S.materials).map(([k, v]) => `${k}: ${v}`).join(". ");
  const issues = view.issues.map((iss, i) => `<div class="issue-card"><p><strong>לא ניתן לייצר כך:</strong> ${esc(iss.message)}</p>
      ${iss.fix && !locked ? `<button class="btn primary sm" data-fix="${i}">${esc(iss.fix.label)}</button>` : ""}</div>`).join("");
  if (issuesHtml && !issues) announce("הבעיה תוקנה. אפשר לייצר את הארון.");
  if (issues !== issuesHtml) paint($("#issues"), issuesHtml = issues);  // role="alert": repainting the same text would repeat it
  document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === S.mode)));
  $("#doors-btn").textContent = S.doorsOpen ? "סגירת דלתות" : "פתיחת דלתות";
  viewer.update(view.data, S.options.constraints, { selected: S.selected, mode: S.mode, doorsOpen: S.doorsOpen,
    badCells: view.issues.filter((i) => i.cell != null).map((i) => [i.wall, i.cell]) });
  chat.refresh();
}

// ---------- actions ----------

const cellOf = () => S.selected && S.view.data.walls[S.selected.wall]?.cells[S.selected.cell];
const goStep = (n) => { set({ step: n, visited: new Set([...S.visited, n]) }); focusHeading(); };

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
  } catch (err) { toast(err.message); }
}

async function submit() {
  if (!(await ensureUser("submit"))) return;
  await queue;
  try {
    const order = await api(`/configurations/${S.view.id}/submit`, { method: "POST", configId: S.view.id });
    guest.drop(S.view.id);
    S = { ...S, order };
    await reload();
    announce(`נשלח לבדיקת הנגר. הזמנה מספר ${order.id}`);
  } catch (err) {
    toast(err.message);
    await reload();
  }
}

async function revise() {
  await queue;
  try {
    await api(`/admin/orders/${orderMode}/revision`, { method: "POST", body: { notes: $("#rev-note")?.value || "" } });
    location.href = `admin.html?order=${orderMode}`;
  } catch (err) { toast(err.message); }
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
  } catch (err) { toast(err.message); }
}

function onDimension(input) {
  const field = input.closest(".field");
  const [lo, hi] = [Number(input.min), Number(input.max)];
  const v = Number(input.value);
  const ok = input.value !== "" && Number.isFinite(v) && v >= lo && v <= hi;
  field.classList.toggle("err", !ok);
  input.setAttribute("aria-invalid", String(!ok));
  if (!ok) announce(`ערך לא תקין. טווח מותר: ${lo} עד ${hi} סנטימטר`);
  if (!ok) return;  // the 3D keeps the last valid value until the field is fixed
  input.defaultValue = input.value;  // submitted: render() may repaint the panel again
  $("#panel").painted = null;        // and must, to restore the old value if the server refuses this one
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
    case "cell": return set({ selected: { wall: Number(t.dataset.wall), cell: Number(t.dataset.cell) } });
    case "kind": return cell && change("update_cell", { ...S.selected, kind: v });
    case "count": {
      const { field, delta } = t.dataset;
      const at = S.selected, count = () => S.view.data.walls[at.wall].cells[at.cell][field];
      return cell && change("update_cell", () => ({ ...at, [field]: Math.min(S.options.constraints.max_count, Math.max(0, count() + Number(delta))) }))
        .then(() => announce(`${field === "shelves" ? "מדפים" : "מגירות"}: ${count()}`));
    }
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
$("#fit-btn").addEventListener("click", () => viewer.fit());
window.addEventListener("a11ychange", () => { if (viewer) { viewer.refreshColors(); render(); } });
document.querySelectorAll("[data-orbit]").forEach((b) => b.addEventListener("click", () => viewer.orbit(Number(b.dataset.orbit), Number(b.dataset.zoom))));

start().catch((err) => {
  $("#panel").innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div><p><a href="index.html">חזרה לדף הבית</a></p>`;
});
