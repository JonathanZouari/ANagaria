// Designer controller. One configuration state (the server's latest view) drives panel, price, 3D and Noa (FR-09).
import { api, auth, guest } from "./api.js";
import { createChat } from "./chat.js";
import { appliedHTML, askItems, offerHTML } from "./packing.js";
import { listItems, verdict } from "./packing-text.js";
import { renderPrice, renderStep, STEPS } from "./panel.js";
import { suggestionsFor } from "./suggestions.js";
import { announce, authModal, esc, LOGO, modal, money, mountA11y, specRows, specTable, toast } from "./ui.js";
import { maybeStartTour, startTour } from "./tour.js";
import { saveImage } from "./share-image.js";
import { Viewer } from "./viewer3d.js";

const params = new URLSearchParams(location.search);
const $ = (sel) => document.querySelector(sel);
const orderMode = auth.user?.role === "admin" && params.get("order") ? Number(params.get("order")) : null;

let S = { view: null, options: null, step: Number(params.get("step")) || 1, visited: new Set([1]), selected: null,
          mode: "wood", doorsOpen: true, clothes: true, night: false, order: null, materials: {} };
const set = (patch) => { S = { ...S, ...patch }; render(); };

let magic = true;
try { magic = localStorage.getItem("magic") !== "off"; } catch { /* private mode: the default */ }
// Task 24: { plan, version, state: "offer" | "applied", undo }. It belongs to one version, so any other edit ends it.
// packBusy: a suggestion is being computed or applied, so its buttons rest.
let pack = null, packBusy = false, packItems = {};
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
  if (!orderMode && !view.locked) maybeStartTour();
}

// ---------- rendering ----------

const suggestions = () => suggestionsFor({ view: S.view, step: S.step, selected: S.selected, orderMode,
  c: S.options?.constraints, materials: S.options?.materials });

// Re-rendering replaces the panel's buttons, so remember which control had focus and put focus back on its twin.
const FOCUS_ATTRS = ["data-act", "data-v", "data-field", "data-delta", "data-wall", "data-cell", "data-step", "data-fix"];
function focusKey(el) {
  if (!el || el === document.body || !el.closest("#panel, #price, #stepper, #issues")) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  const attrs = FOCUS_ATTRS.filter((a) => el.hasAttribute(a));
  return attrs.length ? attrs.map((a) => `[${a}="${CSS.escape(el.getAttribute(a))}"]`).join("") : null;
}
function restoreFocus(key) {
  if (!key || (document.activeElement && document.activeElement !== document.body)) return;
  const target = document.querySelector(key);
  if (target && !target.disabled) return target.focus();
  const heading = $("#panel h1");  // the control is gone or disabled: land on the step heading, not the page top
  if (heading) { heading.tabIndex = -1; heading.focus(); }
}

let lastTotal;
function announcePrice(quote) {
  const total = quote.available ? quote.total : null;
  if (lastTotal !== undefined && total !== lastTotal) announce(total == null ? "אין מחיר לעיצוב הזה" : `המחיר עודכן: ${money(total, quote.currency)}`);
  lastTotal = total;
}

function describe(view) {
  const issues = view.issues.length ? `<p><strong>${view.issues.length} בעיות לתיקון:</strong> ${view.issues.map((i) => esc(i.message)).join(" · ")}</p>` : "";
  $("#describe-body").innerHTML = specTable(specRows(view.data, S.materials)) + issues;
}

function render() {
  if (!S.view) return;
  const focus = focusKey(document.activeElement);
  const { view, step } = S;
  if (pack && pack.version !== view.version) pack = null;
  const offer = pack?.state === "offer" ? pack.plan : null;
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
  if (!orderMode) $("#head-actions").insertAdjacentHTML("beforeend", ` <button class="btn sm" data-act="share">שיתוף</button>`);

  const quote = view.quote;
  $("#panel").innerHTML = offer ? offerHTML(offer, quote, packBusy) : renderStep(step, { packed: pack ? appliedHTML(pack.plan, locked, packBusy) : "", packing: packBusy, data: view.data, c: S.options.constraints, options: S.options, selected: S.selected,
    issues: view.issues, quote, materials: S.materials, locked, admin: auth.user?.role === "admin", orderMode, order: S.order });
  $("#price").innerHTML = renderPrice(quote, step);
  $("#issues").innerHTML = view.issues.map((iss, i) => `<div class="issue-card"><p><strong>לא ניתן לייצר כך:</strong> ${esc(iss.message)}</p>
      ${iss.fix && !locked ? `<button class="btn primary sm" data-fix="${i}">${esc(iss.fix.label)}</button>` : ""}</div>`).join("");
  document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === S.mode)));
  $("#doors-btn").textContent = S.doorsOpen ? "סגירת דלתות" : "פתיחת דלתות";
  $("#clothes-btn").textContent = S.clothes ? "הסתרת בגדים" : "הצגת בגדים";
  const lines = S.mode === "lines";  // the line drawing has no lighting, so the switch rests there
  $("#light-btn").setAttribute("aria-pressed", String(S.night));
  $("#light-btn").disabled = lines;
  $(".stage").classList.toggle("night", S.night && !lines);
  $("#pack-banner").hidden = !offer;
  $("#magic-btn").setAttribute("aria-pressed", String(magic));
  viewer.update(offer ? offer.data : view.data, S.options.constraints, { contents: pack?.plan ?? null, selected: S.selected, mode: S.mode, doorsOpen: S.doorsOpen, clothes: S.clothes, night: S.night,
    badCells: offer ? [] : view.issues.filter((i) => i.cell != null).map((i) => [i.wall, i.cell]) });
  describe(view);
  announcePrice(quote);
  chat.refresh();
  restoreFocus(focus);
}

// ---------- actions ----------

const cellOf = () => S.selected && S.view.data.walls[S.selected.wall]?.cells[S.selected.cell];
const goStep = (n) => { set({ step: n, visited: new Set([...S.visited, n]) }); announce(`שלב ${n} מתוך 4: ${STEPS[n - 1]}`); };

// Task 24: "pack my wardrobe". The server suggests; the design changes only when the customer accepts.
const focusPack = () => ($("#pack-title") || $('[data-act="pack-open"]'))?.focus();

async function openPack() {
  const items = await askItems(packItems);
  if (!items || packBusy) return;
  packItems = items;
  packBusy = true;
  render();
  try {
    await queue;  // suggest for the version the customer sees
    const plan = await api(`/configurations/${S.view.id}/packing`, { method: "POST", configId: S.view.id,
      body: { expected_version: S.view.version, items } });
    packBusy = false;
    if (S.step !== 2) return;  // the customer has moved on
    pack = { plan, version: plan.version, state: "offer" };
    set({ selected: null, clothes: true, doorsOpen: true, mode: "wood" });
    if (!pack) return toast("העיצוב השתנה בינתיים. אפשר לבקש הצעה חדשה");
    if (!$(".modal-back")) focusPack();
    announce(`הצעה, עוד לא הוחלה. ${verdict(plan)}`);
  } catch (err) {
    toast(err.message);
    if (err.status === 409) await reload();
  } finally {
    if (packBusy) {
      packBusy = false;
      render();
      if (S.step === 2 && !$(".modal-back")) focusPack();
    }
  }
}

const dropOffer = () => { if (!packBusy && pack?.state === "offer") { pack = null; render(); } };

/** Cells that change together, in one new version. next: what `pack` becomes. Resolves with whether they really changed. */
function changeCells(mine, cells, next) {
  packBusy = true;
  render();
  const job = queue.then(async () => {
    if (pack !== mine) {  // an edit that was already waiting came first
      toast("העיצוב השתנה בינתיים. אפשר לבקש הצעה חדשה");
      return false;
    }
    const { id, version } = S.view;
    let view;
    try {
      view = await api(`/configurations/${id}/cells`, { method: "PATCH", configId: id, body: { expected_version: version, cells } });
    } catch (err) {
      // The answer may be lost although the change was made, so look at the design itself.
      view = await api(`/configurations/${id}`, { configId: id }).catch(() => null);
      const made = view?.version === version + 1 && cells.every(({ wall, cell, ...want }) =>
        Object.entries(want).every(([k, v]) => view.data.walls[wall]?.cells[cell]?.[k] === v));
      if (!made) {
        toast(err.message);
        packBusy = false;
        if (view) set({ view });  // the same version keeps the offer or the undo, for another try
        else render();
        focusPack();
        return false;
      }
    }
    packBusy = false;
    pack = next && { ...next, version: view.version };
    set({ view });
    return true;
  }).finally(() => { if (packBusy) { packBusy = false; render(); } });
  queue = job;
  return job;
}

async function applyPack() {
  const mine = pack, walls = S.view.data.walls;
  if (mine?.state !== "offer") return;
  const cells = mine.plan.ops.map(({ args }) => args);
  const undo = cells.map(({ wall, cell }) => ({ wall, cell, ...walls[wall].cells[cell] }));
  if (!(await changeCells(mine, cells, { plan: mine.plan, state: "applied", undo }))) return;
  focusPack();
  if (magic) viewer.packIn();
  toast(mine.plan.fit === "partial" ? `הארון סודר. נשארו בחוץ: ${listItems(mine.plan.left)}` : "הארון סודר, ולכל פריט יש מקום");
}

async function undoPack() {
  if (pack?.state !== "applied" || !(await changeCells(pack, pack.undo, null))) return;
  $('[data-act="pack-open"]')?.focus();
  toast("החלוקה הקודמת חזרה");
}

async function ensureUser(reason) {
  return auth.user || (await authModal(reason));
}

async function shareDesign() {
  await queue;
  try {
    const result = await api(`/configurations/${S.view.id}/share`, { method: "POST", configId: S.view.id });
    const url = new URL("share.html", location.href);
    url.hash = result.token;
    await modal(`<h2>שיתוף לצפייה בלבד</h2><p>כל מי שיש לו את הקישור יוכל לצפות בגרסה הזו עד ${esc(new Date(result.expires * 1000).toLocaleDateString("he-IL"))}.</p>
      <label for="share-link">קישור שיתוף</label><input id="share-link" dir="ltr" readonly>
      <div><button class="btn primary" data-copy>העתקת קישור</button> <button class="btn" data-close>סגירה</button></div>`, (el, close) => {
      const input = el.querySelector("#share-link");
      input.value = url.href;
      el.querySelector("[data-close]").onclick = () => close(null);
      el.querySelector("[data-copy]").onclick = async () => {
        try { await navigator.clipboard.writeText(input.value); toast("הקישור הועתק"); }
        catch { input.focus(); input.select(); toast("אפשר להעתיק את הקישור ידנית"); }
      };
    });
  } catch (err) { toast(err.message); }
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
  if (!ok) return;  // the 3D keeps the last valid value until the field is fixed
  change("set_dimensions", { [input.dataset.dim]: Math.round(v * 10), wall: Number(input.dataset.wall) });
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-act], [data-step], [data-fix], [data-mode]");
  if (!t || t.disabled || !S.view) return;
  if (packBusy && pack && !["save", "share"].includes(t.dataset.act) && !t.dataset.mode) return;  // the design is changing right now
  if (t.dataset.step) { dropOffer(); return goStep(Number(t.dataset.step)); }
  if (t.dataset.fix) { const fix = S.view.issues[Number(t.dataset.fix)]?.fix; return fix && change(fix.op, fix.args); }
  if (t.dataset.mode) { set({ mode: t.dataset.mode }); return; }
  const v = t.dataset.v, cell = cellOf();
  if (!t.dataset.act.startsWith("pack-")) dropOffer();
  switch (t.dataset.act) {
    case "category": return change("set_category", { category: v, walls: v === "walkin" ? 2 : 1 });
    case "walls": return change("set_category", { category: "walkin", walls: Number(v) });
    case "template": return change("apply_template", { name: v });
    case "cell": return set({ selected: { wall: Number(t.dataset.wall), cell: Number(t.dataset.cell) } });
    case "kind": return cell && change("update_cell", { ...S.selected, kind: v });
    case "count": return cell && change("update_cell", { ...S.selected, [t.dataset.field]: cell[t.dataset.field] + Number(t.dataset.delta) });
    case "pack-open": return openPack();
    case "pack-cancel": dropOffer(); return $('[data-act="pack-open"]')?.focus();
    case "pack-apply": return applyPack();
    case "pack-undo": return undoPack();
    case "material": return change("set_appearance", { material: v });
    case "doors": return change("set_appearance", { doors: v });
    case "handle": return change("set_appearance", { handle: v });
    case "prev": return goStep(Math.max(1, S.step - 1));
    case "next": return goStep(Math.min(4, S.step + 1));
    case "save": return save();
    case "share": return shareDesign();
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

// "How it is built": display only, the design itself does not change. The stages change too fast to be read aloud,
// so the caption is hidden from screen readers and they get one message at the start and one at the end.
const STAGES = { body: "גוף", dividers: "מחיצות", shelves: "מדפים", drawers: "מגירות", doors: "דלתות" };
const BUILD_END = { done: "ההרכבה הסתיימה", skip: "ההרכבה דולגה, הארון מוצג במלואו" };
$("#build-btn").addEventListener("click", () => {
  if (!viewer) return;
  if (viewer.assembling) return viewer.skipAssembly();
  const btn = $("#build-btn"), caption = $("#build-stage"), walls = S.view.data.walls.length;
  S = { ...S, doorsOpen: true };  // the assembly always ends with the doors open
  $("#doors-btn").textContent = "סגירת דלתות";
  btn.textContent = "דילוג";
  caption.hidden = false;
  const kinds = viewer.assemble({
    onStage: ({ kind, wall }) => { caption.textContent = STAGES[kind] + (walls > 1 ? `, קיר ${wall + 1}` : ""); },
    onEnd: (reason) => {
      btn.textContent = "איך זה נבנה";
      caption.hidden = true;
      caption.textContent = "";
      if (BUILD_END[reason]) announce(BUILD_END[reason]);
    },
  });
  announce(`ההרכבה התחילה: ${kinds.map((k) => STAGES[k]).join(", ")}`);
});
$("#magic-btn").addEventListener("click", () => {
  magic = !magic;
  try { localStorage.setItem("magic", magic ? "on" : "off"); } catch { /* private mode: until the page closes */ }
  render();
});
$("#clothes-btn").addEventListener("click", () => { S = { ...S, clothes: !S.clothes }; viewer.setClothes(S.clothes); render(); });
$("#light-btn").addEventListener("click", () => { if (S.view) set({ night: !S.night }); });
$("#fit-btn").addEventListener("click", () => viewer.fit());
$("#photo-btn").addEventListener("click", async (e) => {
  if (!S.view) return;
  dropOffer();  // the picture shows the real design, with its own price
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    await queue;  // the image shows the latest saved state, with its price
    const result = await saveImage(viewer, S.view, S.materials);
    if (result === "downloaded") toast("התמונה נשמרה");
  } catch (err) { toast(err.message || "לא הצלחנו לשמור את התמונה"); }
  finally { btn.disabled = false; }
});
$("#tour-btn").addEventListener("click", startTour);

// Keyboard alternative to dragging the 3D view (WCAG 2.5.7). Only when the stage itself has focus.
const KEYS = { ArrowLeft: { yaw: -0.15 }, ArrowRight: { yaw: 0.15 }, ArrowUp: { pitch: -0.1 }, ArrowDown: { pitch: 0.1 },
               "+": { zoom: 0.85 }, "=": { zoom: 0.85 }, "-": { zoom: 1.18 }, _: { zoom: 1.18 } };
$(".stage").addEventListener("keydown", (e) => {
  if (e.target !== e.currentTarget || !viewer) return;
  if (e.key === "0") { e.preventDefault(); return viewer.fit(); }
  if (KEYS[e.key]) { e.preventDefault(); viewer.nudge(KEYS[e.key]); }
});
mountA11y();

start().catch((err) => {
  $("#panel").innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div><p><a href="index.html">חזרה לדף הבית</a></p>`;
});
