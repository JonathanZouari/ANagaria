// Carpenter / admin: order inbox and professional review, customers, catalog, materials, price list, dimension limits.
import { api, auth } from "./api.js";
import { authModal, elevationSVG, esc, footer, header, LABELS, materialNames, money, priceLines, specRows, specTable, toast } from "./ui.js";
import { LOCALE, T } from "./strings.he.js";

const t = T.admin, col = t.col;
const date = (iso) => new Date(iso).toLocaleDateString(LOCALE);

header("admin");
footer();
const params = new URLSearchParams(location.search);
const view = document.getElementById("view");
const TABS = t.tabs;
let tab = params.get("tab") || "orders", names = {};

function tabs() {
  document.getElementById("tabs").innerHTML = Object.entries(TABS).map(([k, l]) =>
    `<a class="chip soft" style="display:inline-flex;align-items:center;text-decoration:none" href="admin.html?tab=${k}" aria-pressed="${k === tab}" ${k === tab ? 'aria-current="page"' : ""}>${l}</a>`).join("");
}

// ---------- orders ----------

async function orders() {
  const status = params.get("status") || "";
  const list = await api(`/admin/orders${status ? `?status=${encodeURIComponent(status)}` : ""}`);
  const filter = [["", T.common.all], ...Object.entries(LABELS.status)].map(([k, l]) =>
    `<a class="chip soft" style="display:inline-flex;align-items:center;text-decoration:none" href="admin.html?tab=orders&status=${k}" aria-pressed="${k === status}">${l}</a>`).join("");
  view.innerHTML = `<div class="chips" style="margin-bottom:16px">${filter}</div>${list.length ? `<table class="spec">
    <tr><th>${col.order}</th><th>${col.customer}</th><th>${col.status}</th><th>${col.amount}</th><th>${col.date}</th></tr>
    ${list.map((o) => `<tr><td><a href="admin.html?order=${o.id}">${T.common.order(o.id)}</a></td><td>${esc(o.customer?.name)}</td>
      <td><span class="badge ${o.status === "SUBMITTED" ? "on" : ""}">${LABELS.status[o.status] || esc(o.status)}</span></td>
      <td class="price">${money(o.current.quote?.total, o.current.quote?.currency)}</td><td>${date(o.created_at)}</td></tr>`).join("")}</table>`
    : `<p class="muted">${t.noOrders}</p>`}`;
}

async function orderDetail(id) {
  const o = await api(`/admin/orders/${id}`);
  const editLink = `designer.html?id=${encodeURIComponent(o.config_id)}&order=${o.id}&step=4`;
  let actions = "";
  if (o.status === "SUBMITTED") {
    actions = `<div class="card"><h2>${t.review}</h2>
      <div class="field"><label for="notes">${t.reviewNotes}</label><textarea id="notes" rows="3" maxlength="2000"></textarea></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary" data-approve>${t.approve}</button>
      <a class="btn" href="${editLink}">${t.revise}</a></div></div>`;
  } else if (o.status !== "PAID") {
    actions = `<p><a class="btn" href="${editLink}">${t.reviseAgain}</a></p>`;
  } else {
    actions = `<p class="ok-note"><strong>${t.paid}</strong>${t.paidHelp} <button class="btn sm" onclick="print()">${t.print}</button></p>`;
  }
  view.innerHTML = `<a class="small" href="admin.html">${t.allOrders}</a>
    <h2 style="font-size:28px;margin-top:8px">${T.common.order(o.id)} · <span class="badge on">${LABELS.status[o.status] || esc(o.status)}</span></h2>
    <p>${esc(o.customer?.name)} · <span dir="ltr">${esc(o.customer?.email)}</span> · <span dir="ltr">${esc(o.customer?.phone)}</span></p>
    ${o.carpenter_note ? `<p class="small">${t.lastNote}${esc(o.carpenter_note)}</p>` : ""}
    <div style="display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start;margin:16px 0">
      <div class="card" style="flex:1;min-width:320px"><h3>${T.common.version(o.current.version)}${o.current.version !== o.submitted.version ? t.customerSent(o.submitted.version) : ""}</h3>
        <div class="thumb">${elevationSVG(o.current.data, { width: 340 })}</div>${specTable(specRows(o.current.data, names))}</div>
      <div class="card" style="flex:1;min-width:280px"><h3>${t.quote}</h3>${priceLines(o.current.quote)}
        ${o.payment ? `<p class="small" style="margin-top:10px">${t.paymentLine(esc(o.payment.status), money(o.payment.amount, o.payment.currency), o.payment.version)}</p>` : ""}</div>
    </div>${actions}`;
  view.querySelector("[data-approve]")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      await api(`/admin/orders/${o.id}/review`, { method: "POST", body: { notes: view.querySelector("#notes").value } });
      toast(t.approved);
      orderDetail(id);
    } catch (err) { toast(err.message); e.target.disabled = false; }
  });
}

// ---------- customers / catalog / materials ----------

async function customers() {
  const list = await api("/admin/customers");
  view.innerHTML = list.length ? `<table class="spec"><tr><th>${col.name}</th><th>${col.email}</th><th>${col.phone}</th><th>${col.orders}</th><th>${col.joined}</th></tr>
    ${list.map((c) => `<tr><td>${esc(c.name)}</td><td dir="ltr">${esc(c.email)}</td><td dir="ltr">${esc(c.phone)}</td><td>${c.orders}</td>
      <td>${date(c.created_at)}</td></tr>`).join("")}</table>` : `<p class="muted">${t.noCustomers}</p>`;
}

async function catalog() {
  const list = await api("/admin/catalog/models");
  view.innerHTML = `<p><a class="btn primary" href="designer.html?category=wardrobe&step=4">${t.newModel}</a></p>
    <table class="spec"><tr><th>${col.preview}</th><th>${col.name}</th><th>${col.fixedPrice}</th><th>${col.active}</th><th></th></tr>
    ${list.map((m) => `<tr data-id="${m.id}"><td><div class="thumb" style="width:110px">${elevationSVG(m.template, { width: 90 })}</div></td>
      <td><div class="field" style="margin:0"><label class="sr-only" for="t${m.id}">${col.name}</label><input id="t${m.id}" name="title" value="${esc(m.title)}"></div></td>
      <td><div class="field" style="margin:0"><label class="sr-only" for="p${m.id}">${col.fixedPrice}</label><input id="p${m.id}" name="price" type="number" min="0" dir="ltr"
        value="${m.fixed_price ?? ""}" placeholder="${t.computed}"></div></td>
      <td><label class="switch"><input type="checkbox" name="active" ${m.active ? "checked" : ""}><span class="sr-only">${col.active}</span></label></td>
      <td><button class="btn sm" data-save>${T.common.save}</button></td></tr>`).join("")}</table>`;
  view.querySelectorAll("[data-save]").forEach((b) => b.addEventListener("click", async () => {
    const tr = b.closest("tr"), price = tr.querySelector('[name="price"]').value;
    try {
      await api(`/admin/catalog/models/${tr.dataset.id}`, { method: "PATCH", body: { title: tr.querySelector('[name="title"]').value,
        active: tr.querySelector('[name="active"]').checked, ...(price === "" ? { clear_fixed_price: true } : { fixed_price: Number(price) }) } });
      toast(T.common.saved);
    } catch (err) { toast(err.message); }
  }));
}

async function materials() {
  const list = await api("/admin/materials");
  const row = (m, isNew = false) => `<tr><td><input aria-label="${col.code}" name="code" dir="ltr" value="${esc(m.code)}" ${isNew ? "" : "readonly"} style="width:100px"></td>
    <td><input aria-label="${col.name}" name="name" value="${esc(m.name)}"></td>
    <td><input aria-label="${col.color}" type="color" name="color" value="${esc(m.color)}"></td><td><input aria-label="${col.edgeColor}" type="color" name="edge" value="${esc(m.edge)}"></td>
    <td><input aria-label="${col.sort}" type="number" name="sort" value="${m.sort}" style="width:70px"></td>
    <td><input aria-label="${col.active}" type="checkbox" name="active" ${m.active ? "checked" : ""}></td><td><button class="btn sm" data-save>${isNew ? t.add : T.common.save}</button></td></tr>`;
  view.innerHTML = `<p class="small">${t.materialNote}</p>
    <table class="spec"><tr><th>${col.code}</th><th>${col.name}</th><th>${col.color}</th><th>${col.edge}</th><th>${col.sort}</th><th>${col.active}</th><th></th></tr>
    ${list.map((m) => row(m)).join("")}${row({ code: "", name: "", color: "#cccccc", edge: "#999999", sort: 10, active: true }, true)}</table>`;
  view.querySelectorAll("[data-save]").forEach((b) => b.addEventListener("click", async () => {
    const tr = b.closest("tr"), v = (n) => tr.querySelector(`[name="${n}"]`);
    const body = { code: v("code").value.trim(), name: v("name").value, color: v("color").value, edge: v("edge").value,
                   sort: Number(v("sort").value), active: v("active").checked };
    try { await api(`/admin/materials/${encodeURIComponent(body.code)}`, { method: "PUT", body }); toast(T.common.saved); materials(); }
    catch (err) { toast(err.message); }
  }));
}

// ---------- versioned rules (generic form over the JSON document) ----------

function fields(obj, path = []) {
  return Object.entries(obj).map(([k, v]) => {
    const p = [...path, k], id = p.join(".");
    if (Array.isArray(v)) {
      return `<div class="field"><span style="font-weight:500">${esc(id)}</span><div style="display:flex;gap:8px">
        ${v.map((x, i) => `<input aria-label="${esc(id)} ${i ? t.max : t.min}" type="number" data-path="${esc(id)}" data-index="${i}" value="${x}" dir="ltr">`).join("")}</div></div>`;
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
  const note = kind === "pricing" ? t.pricingNote : t.constraintsNote;
  view.innerHTML = `<p>${t.activeVersion} <strong>${r.version}</strong> · ${new Date(r.created_at).toLocaleString(LOCALE)}</p>
    <p class="small">${note}${t.rulesNote}</p>
    <form>${fields(r.data)}<button class="btn primary">${t.publish}</button></form>`;
  view.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { const res = await api(`/admin/rules/${kind}`, { method: "PUT", body: collect(r.data) }); toast(t.published(res.version)); rules(kind); }
    catch (err) { toast(err.message); }
  });
}

// ---------- boot ----------

async function boot() {
  if (auth.user?.role !== "admin") {
    view.innerHTML = `<p>${t.staffOnly}</p><button class="btn primary" data-login>${T.common.login}</button>`;
    view.querySelector("[data-login]").onclick = async () => { if (await authModal("login")) location.reload(); };
    return;
  }
  tabs();
  names = await materialNames();
  try {
    if (params.get("order")) return await orderDetail(params.get("order"));
    await { orders, customers, catalog, materials, pricing: () => rules("pricing"), constraints: () => rules("constraints") }[tab]?.();
  } catch (err) {
    view.innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`;
  }
}

boot();
