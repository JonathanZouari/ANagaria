// Carpenter / admin: order inbox and professional review, customers, catalog, materials, price list, dimension limits.
import { api, auth } from "./api.js";
import { createdAt, dayKey, filterByDay, groupByStatus } from "./orders-board.js";
import { announce, authModal, elevationSVG, esc, footer, header, LABELS, materialNames, money, priceLines, specRows, specTable, toast } from "./ui.js";

header("admin");
footer();
const params = new URLSearchParams(location.search);
const view = document.getElementById("view");
const TABS = { orders: "הזמנות", customers: "לקוחות", catalog: "קטלוג", materials: "חומרים", pricing: "מחירון", constraints: "מגבלות מידות", a11y: "פניות נגישות" };
let tab = params.get("tab") || "orders", names = {};

function tabs() {
  document.getElementById("tabs").innerHTML = Object.entries(TABS).map(([k, l]) =>
    `<a class="chip soft" style="display:inline-flex;align-items:center;text-decoration:none" href="admin.html?tab=${k}" aria-pressed="${k === tab}" ${k === tab ? 'aria-current="page"' : ""}>${l}</a>`).join("");
}

// ---------- orders ----------

const orderDate = (o) => createdAt(o).toLocaleDateString("he-IL");

// The board is the default; the table opens with view=table, or from a link with a status filter.
const orders = () => (params.get("view") === "table" || params.get("status") ? ordersTable() : ordersBoard());

const orderCard = (o) => `<li><a class="order-card" href="admin.html?order=${o.id}">
  <strong>הזמנה ${o.id}</strong><span>${esc(o.customer?.name)}</span>
  <span class="order-meta"><span class="price">${money(o.current.quote?.total, o.current.quote?.currency)}</span>
  <time datetime="${dayKey(createdAt(o))}">${orderDate(o)}</time></span></a></li>`;

/** Read-only board: one column per status. Statuses change only through the actions in the order screen. */
async function ordersBoard() {
  const list = await api("/admin/orders");
  view.innerHTML = `<div class="board-bar">
      <form class="board-filter" aria-label="סינון לפי תאריך יצירה">
        <div class="field"><label for="from">מתאריך</label><input id="from" type="date" value="${esc(params.get("from"))}"></div>
        <div class="field"><label for="to">עד תאריך</label><input id="to" type="date" value="${esc(params.get("to"))}"></div>
        <button class="btn" type="reset">ניקוי סינון</button>
      </form>
      <a class="btn" href="admin.html?tab=orders&view=table">תצוגת טבלה</a>
    </div>
    <p class="field-error" id="range-err" hidden>התאריך ב"מתאריך" מאוחר מהתאריך ב"עד תאריך".</p>
    <div class="board" aria-live="off"></div>`;
  const form = view.querySelector("form"), from = form.querySelector("#from"), to = form.querySelector("#to");
  const err = view.querySelector("#range-err");

  const draw = () => {
    const shown = filterByDay(list, from.value, to.value), bad = Boolean(from.value && to.value && from.value > to.value);
    view.querySelector(".board").innerHTML = groupByStatus(shown, Object.keys(LABELS.status)).map(([status, items], i) =>
      `<section class="board-col" data-status="${esc(status)}" aria-labelledby="col-${i}">
        <h2 id="col-${i}">${LABELS.status[status] || esc(status)} <span class="badge">${items.length}<span class="sr-only"> הזמנות</span></span></h2>
        ${items.length ? `<ul>${items.map(orderCard).join("")}</ul>` : `<p class="small">אין הזמנות</p>`}</section>`).join("");
    err.hidden = !bad;
    for (const el of [from, to]) {
      el.setAttribute("aria-invalid", bad);
      bad ? el.setAttribute("aria-describedby", "range-err") : el.removeAttribute("aria-describedby");
    }
    return shown.length;
  };
  const update = () => {
    const count = draw();
    // Kept in the address, so going back from an order returns to the same filter.
    for (const el of [from, to]) el.value ? params.set(el.id, el.value) : params.delete(el.id);
    history.replaceState(null, "", `admin.html${params.size ? `?${params}` : ""}`);
    if (err.hidden) announce(`מוצגות ${count} הזמנות`);
  };
  form.addEventListener("change", update);
  form.addEventListener("submit", (e) => e.preventDefault());
  // Not the native reset: it would restore the dates the page was opened with.
  form.addEventListener("reset", (e) => { e.preventDefault(); from.value = to.value = ""; update(); });
  draw();
}

async function ordersTable() {
  const status = params.get("status") || "";
  const list = await api(`/admin/orders${status ? `?status=${encodeURIComponent(status)}` : ""}`);
  const filter = [["", "הכול"], ...Object.entries(LABELS.status)].map(([k, l]) =>
    `<a class="chip soft" style="display:inline-flex;align-items:center;text-decoration:none" href="admin.html?tab=orders&view=table&status=${k}" aria-pressed="${k === status}">${l}</a>`).join("");
  view.innerHTML = `<div class="board-bar"><div class="chips">${filter}</div><a class="btn" href="admin.html?tab=orders">תצוגת לוח</a></div>${list.length ? `<table class="spec">
    <tr><th>הזמנה</th><th>לקוח</th><th>מצב</th><th>סכום</th><th>תאריך</th></tr>
    ${list.map((o) => `<tr><td><a href="admin.html?order=${o.id}">הזמנה ${o.id}</a></td><td>${esc(o.customer?.name)}</td>
      <td><span class="badge ${o.status === "SUBMITTED" ? "on" : ""}">${LABELS.status[o.status] || esc(o.status)}</span></td>
      <td class="price">${money(o.current.quote?.total, o.current.quote?.currency)}</td><td>${orderDate(o)}</td></tr>`).join("")}</table>`
    : `<p class="muted">אין הזמנות.</p>`}`;
}

async function orderDetail(id) {
  const o = await api(`/admin/orders/${id}`);
  const editLink = `designer.html?id=${encodeURIComponent(o.config_id)}&order=${o.id}&step=4`;
  let actions = "";
  if (o.status === "SUBMITTED") {
    actions = `<div class="card"><h2>בדיקה מקצועית</h2>
      <div class="field"><label for="notes">הערות (יוצגו ללקוח)</label><textarea id="notes" rows="3" maxlength="2000"></textarea></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary" data-approve>אישור ושליחת קישור לתשלום</button>
      <a class="btn" href="${editLink}">תיקון העיצוב ושליחת גרסה מתוקנת</a></div></div>`;
  } else if (o.status !== "PAID") {
    actions = `<p><a class="btn" href="${editLink}">תיקון נוסף של העיצוב</a></p>`;
  } else {
    actions = `<p class="ok-note"><strong>שולם.</strong> זה המפרט הסופי לייצור (אסמכתת תשלום נשמרה).</p>
      <button class="btn primary" type="button" data-pdf>הורדת מפרט PDF</button>
      <p class="small">הקובץ נשמר באחסון בפעם הראשונה, ומאז מתקבל תמיד אותו קובץ.</p>`;
  }
  view.innerHTML = `<a class="small" href="admin.html">→ לכל ההזמנות</a>
    <h2 style="font-size:1.75rem;margin-top:8px">הזמנה ${o.id} · <span class="badge on">${LABELS.status[o.status] || esc(o.status)}</span></h2>
    <p>${esc(o.customer?.name)} · <span dir="ltr">${esc(o.customer?.email)}</span> · <span dir="ltr">${esc(o.customer?.phone)}</span></p>
    ${o.carpenter_note ? `<p class="small">הערה אחרונה: ${esc(o.carpenter_note)}</p>` : ""}
    <div style="display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start;margin:16px 0">
      <div class="card" style="flex:1;min-width:320px"><h3>גרסה ${o.current.version}${o.current.version !== o.submitted.version ? ` (הלקוח שלח גרסה ${o.submitted.version})` : ""}</h3>
        <div class="thumb">${elevationSVG(o.current.data, { width: 340 })}</div>${specTable(specRows(o.current.data, names))}</div>
      <div class="card" style="flex:1;min-width:280px"><h3>הצעת מחיר</h3>${priceLines(o.current.quote)}
        ${o.payment ? `<p class="small" style="margin-top:10px">תשלום: ${esc(o.payment.status)} · ${money(o.payment.amount, o.payment.currency)} · גרסה ${o.payment.version}</p>` : ""}</div>
    </div>${actions}`;
  view.querySelector("[data-pdf]")?.addEventListener("click", async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const url = URL.createObjectURL(await api(`/admin/orders/${o.id}/pdf`, { method: "POST", blob: true }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `order-${o.id}-v${o.current.version}.pdf` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast("המפרט נשמר והורד");
    } catch (err) { toast(err.message, undefined, { error: true }); }
    button.disabled = false;
  });
  view.querySelector("[data-approve]")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      await api(`/admin/orders/${o.id}/review`, { method: "POST", body: { notes: view.querySelector("#notes").value } });
      toast("ההזמנה אושרה. קישור לתשלום נשלח ללקוח.");
      orderDetail(id);
    } catch (err) { toast(err.message, undefined, { error: true }); e.target.disabled = false; }
  });
}

// ---------- customers / catalog / materials ----------

async function customers() {
  const list = await api("/admin/customers");
  view.innerHTML = list.length ? `<table class="spec"><tr><th>שם</th><th>אימייל</th><th>טלפון</th><th>הזמנות</th><th>הצטרפות</th></tr>
    ${list.map((c) => `<tr><td>${esc(c.name)}</td><td dir="ltr">${esc(c.email)}</td><td dir="ltr">${esc(c.phone)}</td><td>${c.orders}</td>
      <td>${new Date(c.created_at).toLocaleDateString("he-IL")}</td></tr>`).join("")}</table>` : `<p class="muted">אין לקוחות עדיין.</p>`;
}

async function catalog() {
  const list = await api("/admin/catalog/models");
  view.innerHTML = `<p><a class="btn primary" href="designer.html?category=wardrobe&step=4">דגם חדש: לעצב ואז "שמירה כדגם בקטלוג"</a></p>
    <table class="spec"><tr><th>תצוגה</th><th>שם</th><th>מחיר קבוע</th><th>פעיל</th><th></th></tr>
    ${list.map((m) => `<tr data-id="${m.id}"><td><div class="thumb" style="width:110px">${elevationSVG(m.template, { width: 90 })}</div></td>
      <td><div class="field" style="margin:0"><label class="sr-only" for="t${m.id}">שם</label><input id="t${m.id}" name="title" value="${esc(m.title)}"></div></td>
      <td><div class="field" style="margin:0"><label class="sr-only" for="p${m.id}">מחיר קבוע</label><input id="p${m.id}" name="price" type="number" min="0" dir="ltr"
        value="${m.fixed_price ?? ""}" placeholder="מחושב"></div></td>
      <td><label class="switch"><input type="checkbox" name="active" ${m.active ? "checked" : ""}><span class="sr-only">פעיל</span></label></td>
      <td><button class="btn sm" data-save>שמירה</button></td></tr>`).join("")}</table>`;
  view.querySelectorAll("[data-save]").forEach((b) => b.addEventListener("click", async () => {
    const tr = b.closest("tr"), price = tr.querySelector('[name="price"]').value;
    try {
      await api(`/admin/catalog/models/${tr.dataset.id}`, { method: "PATCH", body: { title: tr.querySelector('[name="title"]').value,
        active: tr.querySelector('[name="active"]').checked, ...(price === "" ? { clear_fixed_price: true } : { fixed_price: Number(price) }) } });
      toast("נשמר");
    } catch (err) { toast(err.message, undefined, { error: true }); }
  }));
}

async function materials() {
  const list = await api("/admin/materials");
  const row = (m, isNew = false) => `<tr><td><input aria-label="קוד" name="code" dir="ltr" value="${esc(m.code)}" ${isNew ? "" : "readonly"} style="width:100px"></td>
    <td><input aria-label="שם" name="name" value="${esc(m.name)}"></td>
    <td><input aria-label="צבע" type="color" name="color" value="${esc(m.color)}"></td><td><input aria-label="צבע קנט" type="color" name="edge" value="${esc(m.edge)}"></td>
    <td><input aria-label="מיקום" type="number" name="sort" value="${m.sort}" style="width:70px"></td>
    <td><input aria-label="פעיל" type="checkbox" name="active" ${m.active ? "checked" : ""}></td><td><button class="btn sm" data-save>${isNew ? "הוספה" : "שמירה"}</button></td></tr>`;
  view.innerHTML = `<p class="small">חומר חדש צריך גם אחוז מחיר במחירון. בלי זה המחיר שלו לא יוצג.</p>
    <table class="spec"><tr><th>קוד</th><th>שם</th><th>צבע</th><th>קנט</th><th>מיקום</th><th>פעיל</th><th></th></tr>
    ${list.map((m) => row(m)).join("")}${row({ code: "", name: "", color: "#cccccc", edge: "#999999", sort: 10, active: true }, true)}</table>`;
  view.querySelectorAll("[data-save]").forEach((b) => b.addEventListener("click", async () => {
    const tr = b.closest("tr"), v = (n) => tr.querySelector(`[name="${n}"]`);
    const body = { code: v("code").value.trim(), name: v("name").value, color: v("color").value, edge: v("edge").value,
                   sort: Number(v("sort").value), active: v("active").checked };
    try { await api(`/admin/materials/${encodeURIComponent(body.code)}`, { method: "PUT", body }); toast("נשמר"); materials(); }
    catch (err) { toast(err.message, undefined, { error: true }); }
  }));
}

// ---------- versioned rules (generic form over the JSON document) ----------

function fields(obj, path = []) {
  return Object.entries(obj).map(([k, v]) => {
    const p = [...path, k], id = p.join(".");
    if (Array.isArray(v)) {
      return `<div class="field"><span style="font-weight:500">${esc(id)}</span><div style="display:flex;gap:8px">
        ${v.map((x, i) => `<input aria-label="${esc(id)} ${i ? "מקסימום" : "מינימום"}" type="number" data-path="${esc(id)}" data-index="${i}" value="${x}" dir="ltr">`).join("")}</div></div>`;
    }
    if (v && typeof v === "object") return `<fieldset class="card" style="margin-bottom:14px"><legend>${esc(id)}</legend>${fields(v, p)}</fieldset>`;
    if (typeof v === "boolean") return `<label class="switch"><input type="checkbox" data-path="${esc(id)}" ${v ? "checked" : ""}> ${esc(id)}</label>`;
    return `<div class="field"><label for="f-${esc(id)}">${esc(id)}</label><input id="f-${esc(id)}" data-path="${esc(id)}" dir="ltr"
      ${typeof v === "number" ? 'type="number"' : ""} value="${esc(v)}"></div>`;
  }).join("");
}

function collect(original) {
  const out = structuredClone(original);
  view.querySelectorAll("[data-path]").forEach((el) => {
    const keys = el.dataset.path.split("."), last = keys.pop();
    const parent = keys.reduce((o, k) => o[k], out);
    if (el.dataset.index != null) parent[last][Number(el.dataset.index)] = Number(el.value);
    else if (el.type === "checkbox") parent[last] = el.checked;
    else parent[last] = el.type === "number" ? Number(el.value) : el.value;
  });
  return out;
}

async function rules(kind) {
  const r = await api(`/admin/rules/${kind}`);
  const note = kind === "pricing" ? "סכומים בשקלים שלמים. material_pct הוא אחוז מהמחיר הבסיסי (100 = בסיס)."
                                   : "כל המידות במילימטרים.";
  view.innerHTML = `<p>גרסה פעילה: <strong>${r.version}</strong> · ${new Date(r.created_at).toLocaleString("he-IL")}</p>
    <p class="small">${note} פרסום יוצר גרסה חדשה. הצעות מחיר שכבר נשמרו לא משתנות. הערכים כאן לדוגמה עד שהנגר יאשר אותם.</p>
    <form>${fields(r.data)}<button class="btn primary">פרסום גרסה חדשה</button></form>`;
  view.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { const res = await api(`/admin/rules/${kind}`, { method: "PUT", body: collect(r.data) }); toast(`פורסמה גרסה ${res.version}`); rules(kind); }
    catch (err) { toast(err.message, undefined, { error: true }); }
  });
}

// ---------- accessibility requests ----------

async function a11y() {
  const list = await api("/admin/accessibility/requests");
  view.innerHTML = list.length ? `<table class="spec stack">
    <tr><th>תאריך</th><th>שם</th><th>פרטי קשר</th><th>עמוד</th><th>הפנייה</th><th>לטפל עד</th><th>מצב</th></tr>
    ${list.map((r) => `<tr><td>${new Date(r.created_at).toLocaleDateString("he-IL")}</td><td>${esc(r.name)}</td>
      <td><span dir="ltr">${esc(r.contact)}</span></td><td>${esc(r.page || "")}</td><td style="white-space:pre-wrap">${esc(r.message)}</td>
      <td>${r.overdue ? `<strong style="color:var(--bad)">באיחור</strong> · ` : ""}${new Date(r.due_at).toLocaleDateString("he-IL")}</td>
      <td><button class="btn sm" data-a11y-id="${r.id}" data-status="${r.status === "open" ? "handled" : "open"}">
        ${r.status === "open" ? "סימון כטופל" : "פתיחה מחדש"}</button> <span class="badge ${r.status === "open" ? "on" : "done"}">${r.status === "open" ? "פתוחה" : "טופלה"}</span></td></tr>`).join("")}</table>`
    : `<p class="muted">אין פניות נגישות.</p>`;
  view.querySelectorAll("[data-a11y-id]").forEach((b) => b.addEventListener("click", async () => {
    try {
      await api(`/admin/accessibility/requests/${b.dataset.a11yId}`, { method: "PATCH", body: { status: b.dataset.status } });
      toast(b.dataset.status === "handled" ? "הפנייה סומנה כטופלה" : "הפנייה נפתחה מחדש");
      await a11y();
      view.querySelector(`[data-a11y-id="${b.dataset.a11yId}"]`)?.focus();
    } catch (err) { toast(err.message, undefined, { error: true }); }
  }));
}

// ---------- boot ----------

async function boot() {
  if (auth.user?.role !== "admin") {
    view.innerHTML = `<p>האזור הזה לנגר בלבד.</p><button class="btn primary" data-login>כניסה</button>`;
    view.querySelector("[data-login]").onclick = async () => { if (await authModal("login")) location.reload(); };
    return;
  }
  tabs();
  names = await materialNames();
  try {
    if (params.get("order")) return await orderDetail(params.get("order"));
    await { orders, customers, catalog, materials, pricing: () => rules("pricing"), constraints: () => rules("constraints"), a11y }[tab]?.();
  } catch (err) {
    view.innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`;
  }
}

boot();
