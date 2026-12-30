// Noa: text chat + voice (browser speech recognition feeds the same agent endpoint; realtime voice provider is TBD, T01)
// + photos of the wall (task 6): Noa estimates a size, the customer approves it on a card before anything changes.
import { api } from "./api.js";
import { announce, esc, toast } from "./ui.js";

const MIC = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
const SEND = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>`;
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const RATES = [["0.8", "איטי"], ["1", "רגיל"], ["1.25", "מהיר"], ["1.5", "מהיר מאוד"]];
const CAM = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
const UPLOAD = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>`;
const MAX_PHOTOS = 3, PHOTO_EDGE = 1600;
const ADDRESS = [["masculine", "בלשון זכר"], ["feminine", "בלשון נקבה"], ["plural", "ברבים"]];
const DIMS = [["width", "רוחב"], ["height", "גובה"], ["depth", "עומק"]];
const loadAddress = () => { try { return localStorage.getItem("noa-address"); } catch { return null; } };

/** A photo as Noa needs it: at most 1600 px on its long edge, JPEG, base64 (keeps uploads small and cheap). */
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, PHOTO_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  const blob = await new Promise((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
  const data = await new Promise((ok, fail) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = fail; fr.readAsDataURL(blob); });
  return { url: URL.createObjectURL(blob), media_type: "image/jpeg", data };
}

const loadVoice = () => { try { return { auto: false, rate: "1", ...JSON.parse(localStorage.getItem("noa-voice") || "{}") }; } catch { return { auto: false, rate: "1" }; } };

/**
 * hooks: getConfig() → current view, beforeSend() → Promise (flush pending manual edits),
 * onConfig(view) → apply agent result, reload() → refetch after a failure, suggestions() → [text]
 */
export function createChat(root, hooks) {
  let collapsed = false, conversationId = null, busy = false, listening = false, recog = null, spokenTurn = false, voice = loadVoice();
  const saveVoice = (patch) => { voice = { ...voice, ...patch }; try { localStorage.setItem("noa-voice", JSON.stringify(voice)); } catch { /* this visit only */ } };
  const history = [{ who: "noa", text: "שלום, אני נועה, העוזרת הדיגיטלית. ספרו לי מה אתם צריכים בארון, או שנו אותו ישירות בפאנל. כל שינוי מופיע מיד על הארון. אפשר גם לצלם לי את הקיר, ואציע מידות." }];
  let address = loadAddress(), photos = [];
  if (!address) history.push({ who: "noa", text: "איך נוח לכם שאפנה אליכם?", ask: true });

  function render() {
    if (collapsed) {
      root.className = "chat collapsed";
      root.innerHTML = `<button class="icon-btn" data-expand aria-label="פתיחת הצ'אט עם נועה"><span class="avatar" aria-hidden="true">נ</span></button>
        <button class="icon-btn mic" data-mic aria-label="דיבור עם נועה">${MIC}</button>`;
      root.querySelector("[data-expand]").onclick = () => { collapsed = false; render(); };
      root.querySelector("[data-mic]").onclick = () => { collapsed = false; render(); startVoice(); };
      return;
    }
    root.className = "chat";
    root.innerHTML = `<div class="chat-head"><span class="avatar" aria-hidden="true">נ</span>
        <div class="who"><strong>נועה</strong><small>העוזרת הדיגיטלית · AI</small></div>
        <button class="icon-btn" data-collapse aria-label="כיווץ הצ'אט">‹</button></div>
      <div class="voice-set">
        <label class="switch"><input type="checkbox" id="noa-auto" ${voice.auto ? "checked" : ""}> הקראת תשובות</label>
        <label for="noa-rate">מהירות</label><select id="noa-rate">${RATES.map(([v, l]) => `<option value="${v}" ${v === voice.rate ? "selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <div class="msgs" role="log" aria-label="השיחה עם נועה">${history.map(renderMsg).join("")}
        ${busy ? `<div class="msg noa muted">נועה חושבת…</div>` : ""}</div>
      <div class="suggest" role="group" aria-label="הצעות לנועה"></div>
      ${listening ? `<div class="listening" role="status"><i></i><i></i><i></i> מקשיבה… לחצו שוב לסיום</div>` : ""}
      <div class="photo-bar">
        <div class="photo-btns"><button type="button" class="btn sm" data-noa="camera" ${busy || photos.length >= MAX_PHOTOS ? "disabled" : ""}>${CAM}צילום</button>
          <button type="button" class="btn sm" data-noa="upload" ${busy || photos.length >= MAX_PHOTOS ? "disabled" : ""}>${UPLOAD}העלאה</button>
          <input type="file" id="noa-cam" accept="image/*" capture="environment" hidden>
          <input type="file" id="noa-file" accept="image/*" multiple hidden></div>
        ${photos.length ? `<ul class="thumbs" aria-label="תמונות שיישלחו לנועה">${photos.map((ph, i) => `<li><img src="${ph.url}" alt="תמונה ${i + 1}"><button type="button" class="x" data-noa="unphoto" data-i="${i}" aria-label="הסרת תמונה ${i + 1}">×</button></li>`).join("")}</ul>` : ""}
        <p class="photo-note">התמונה משמשת רק להערכת מידות וסגנון, ונמחקת מיד אחרי התשובה. עד ${MAX_PHOTOS} תמונות.</p>
      </div>
      <form class="composer"><label class="sr-only" for="chat-in">הודעה לנועה</label>
        <input id="chat-in" autocomplete="off" placeholder="כתבו לנועה…" maxlength="2000" ${busy ? "disabled" : ""}>
        <button class="icon-btn mic ${listening ? "on" : ""}" type="button" data-mic aria-pressed="${listening}" aria-label="${listening ? "סיום דיבור" : "דיבור עם נועה"}">${MIC}</button>
        <button class="icon-btn" type="submit" aria-label="שליחה" ${busy ? "disabled" : ""}>${SEND}</button></form>`;
    const msgs = root.querySelector(".msgs");
    msgs.scrollTop = msgs.scrollHeight;
    root.querySelector("[data-collapse]").onclick = () => { collapsed = true; stopVoice(); render(); };
    root.querySelector("[data-mic]").onclick = () => (listening ? stopVoice() : startVoice());
    root.querySelector("#noa-auto").onchange = (e) => { saveVoice({ auto: e.target.checked }); if (!e.target.checked) speechSynthesis?.cancel(); };
    root.querySelector("#noa-rate").onchange = (e) => saveVoice({ rate: e.target.value });
    renderSuggest();
    root.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const input = root.querySelector("#chat-in");
      if (input.value.trim() || photos.length) send(input.value.trim());
    };
    root.querySelector("#noa-cam").onchange = (e) => addPhotos(e.target.files);
    root.querySelector("#noa-file").onchange = (e) => addPhotos(e.target.files);
  }

  function renderSuggest() {
    const box = root.querySelector(".suggest"), msgs = root.querySelector(".msgs");
    if (!box) return;
    const pinned = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
    const last = history[history.length - 1];
    const list = [...(last?.reply ? ["להסביר יותר"] : []), ...hooks.suggestions()];
    box.innerHTML = list.map((t) => `<button class="chip" type="button" ${busy ? "disabled" : ""}>${esc(t)}</button>`).join("");
    box.querySelectorAll(".chip").forEach((b) => { b.onclick = () => send(b.textContent); });
    if (pinned) msgs.scrollTop = msgs.scrollHeight;  // new chips shrink the log: keep the latest message in view
  }

  async function send(text, viaVoice = false) {
    if (busy) return;
    spokenTurn = viaVoice;
    const sent = photos;
    photos = [];
    history.push({ who: "me", text, imgs: sent.map((ph) => ph.url) });
    busy = true;
    render();
    try {
      await hooks.beforeSend();
      const conf = hooks.getConfig();
      const res = await api("/agent/chat", { method: "POST", configId: conf.id,
        body: { config_id: conf.id, message: text, conversation_id: conversationId, selected: hooks.selected(),
                images: sent.map(({ media_type, data }) => ({ media_type, data })), address: address || "plural" } });
      conversationId = res.conversation_id;
      history.push({ who: "noa", text: res.reply, reply: true, proposal: res.proposal ? { ...res.proposal, state: "open" } : null,
                     choices: res.choices || null });
      hooks.onConfig(res.config);
      announce(`נועה: ${res.reply}`);
      if (spokenTurn || voice.auto) speak(res.reply);
    } catch (err) {
      if (sent.length && !photos.length) photos = sent;  // let them try again without picking the photos anew
      const text = err.message || "נועה לא זמינה כרגע. אפשר להמשיך לעצב ידנית.";
      history.push({ who: "err", text });
      announce(text);
      hooks.reload();  // never assume a change happened (or didn't): show the server's state
    } finally {
      busy = false;
      render();
      root.querySelector("#chat-in")?.focus();
    }
  }

  function speak(text) {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "he-IL";
    u.rate = Number(voice.rate) || 1;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  function startVoice() {
    if (!Recognition) { toast("הדפדפן לא תומך בזיהוי דיבור. אפשר להקליד לנועה."); return; }
    if (busy) return;
    speechSynthesis?.cancel();
    recog = new Recognition();
    recog.lang = "he-IL";
    recog.interimResults = false;
    let finalText = "";
    recog.onresult = (e) => { finalText = Array.from(e.results).map((r) => r[0].transcript).join(" "); };
    recog.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("אין הרשאה למיקרופון. אפשר להקליד במקום.");
      else if (e.error !== "aborted" && e.error !== "no-speech") toast("הקלטת הקול נכשלה. נסו שוב או הקלידו.");
    };
    recog.onend = () => {
      listening = false;
      render();
      if (finalText.trim()) send(finalText.trim(), true);
    };
    listening = true;
    render();
    recog.start();  // the browser asks for microphone permission on first use
  }

  function stopVoice() { if (recog && listening) recog.stop(); }

  // ---------- messages with photos, the size card and style options ----------

  function renderMsg(m, i) {
    const imgs = m.imgs?.length ? `<div class="msg-photos">${m.imgs.map((u, k) => `<img src="${u}" alt="תמונה ${k + 1} שנשלחה לנועה">`).join("")}</div>` : "";
    let extra = "";
    if (m.ask) extra = address ? "" : `<div class="chips">${ADDRESS.map(([v, l]) => `<button type="button" class="chip" data-noa="address" data-v="${v}">${l}</button>`).join("")}</div>`;
    if (m.proposal) extra = card(m.proposal, i);
    if (m.choices) extra = `<div class="chips" role="group" aria-label="הצעות סגנון">${m.choices.map((c, k) => `<button type="button" class="chip" data-noa="choice" data-m="${i}" data-k="${k}" aria-pressed="${m.picked === k}" ${busy ? "disabled" : ""}>${esc(c.label)}</button>`).join("")}</div>`;
    return `<div class="msg ${m.who}">${imgs}${m.text ? esc(m.text) : ""}${extra}</div>`;
  }

  function card(p, i) {
    const range = (d) => `בערך ${d.min} עד ${d.max} ס״מ`;
    const rows = [["רוחב", range(p.width)], ["גובה", range(p.height)]];
    if (p.depth.value) rows.push(["עומק", `${p.depth.value} ס״מ${p.depth.seen ? "" : " (לא רואים בתמונה, זו הצעה)"}`]);
    const obst = p.obstacles.length ? `<p class="est-obst">שימו לב: ${p.obstacles.map(esc).join(", ")}</p>` : "";
    let ctl = "";
    if (p.state === "open") ctl = `<div class="est-btns"><button type="button" class="btn primary sm" data-noa="approve" data-m="${i}" ${busy ? "disabled" : ""}>לאשר ולעדכן את הארון</button>
        <button type="button" class="btn sm" data-noa="edit" data-m="${i}">לתקן</button><button type="button" class="btn sm" data-noa="cancel" data-m="${i}">לבטל</button></div>`;
    if (p.state === "edit") ctl = `<div class="est-edit">${DIMS.filter(([k]) => k !== "depth" || p.depth.value).map(([k, l]) => {
        const d = p[k], [lo, hi] = d.allowed;
        return `<label for="est-${i}-${k}">${l} (ס״מ)</label><input id="est-${i}-${k}" type="number" inputmode="numeric" dir="ltr" min="${lo}" max="${hi}" value="${d.value}" data-k="${k}">`;
      }).join("")}</div><p class="est-err" id="est-${i}-err" role="alert"></p>
      <div class="est-btns"><button type="button" class="btn primary sm" data-noa="approve" data-m="${i}" ${busy ? "disabled" : ""}>לאשר את המידות</button><button type="button" class="btn sm" data-noa="cancel" data-m="${i}">לבטל</button></div>`;
    if (p.state === "applied") ctl = `<p class="est-done">המידות עודכנו בארון.</p>`;
    if (p.state === "cancelled") ctl = `<p class="est-done">בוטל. הארון לא השתנה.</p>`;
    return `<div class="est" role="group" aria-labelledby="est-${i}-h"><p class="est-h" id="est-${i}-h">הערכה מהתמונה, לא מדידה</p>
      <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>${obst}${ctl}</div>`;
  }

  async function addPhotos(files) {
    const room = MAX_PHOTOS - photos.length;
    const list = [...files].filter((f) => f.type.startsWith("image/")).slice(0, room);
    if (files.length > room) toast(`אפשר לשלוח עד ${MAX_PHOTOS} תמונות בהודעה אחת.`);
    for (const f of list) {
      try { photos.push(await shrink(f)); } catch { toast("לא הצלחתי לקרוא את התמונה. נסו תמונה אחרת."); }
    }
    if (list.length) announce(`נוספו ${list.length} תמונות. אפשר לכתוב הודעה ולשלוח.`);
    render();
    root.querySelector("#chat-in")?.focus();
  }

  async function approve(i) {
    const m = history[i], p = m.proposal;
    const dims = { wall: p.wall, width: p.width.value, height: p.height.value, depth: p.depth.value };
    if (p.state === "edit") {
      const err = root.querySelector(`#est-${i}-err`);
      for (const input of root.querySelectorAll(`[id^="est-${i}-"][data-k]`)) {
        const v = Number(input.value), ok = input.value !== "" && v >= Number(input.min) && v <= Number(input.max);
        input.setAttribute("aria-invalid", String(!ok));
        if (!ok) { err.textContent = `${DIMS.find(([k]) => k === input.dataset.k)[1]}: בין ${input.min} ל-${input.max} ס״מ`; input.focus(); return; }
        dims[input.dataset.k] = Math.round(v);
      }
    }
    busy = true;
    render();
    const ok = await hooks.applyDims(dims);
    busy = false;
    if (!ok) { render(); return; }  // the designer already said what failed
    p.state = "applied";
    const said = `אישרתי את המידות: רוחב ${dims.width}, גובה ${dims.height}${dims.depth ? `, עומק ${dims.depth}` : ""} ס״מ.`;
    announce("המידות עודכנו בארון");
    send(said);  // Noa follows up (style options) as a separate message
  }

  root.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-noa]");
    if (!b || b.disabled) return;
    const i = Number(b.dataset.m), m = history[i];
    switch (b.dataset.noa) {
      case "camera": return root.querySelector("#noa-cam").click();
      case "upload": return root.querySelector("#noa-file").click();
      case "unphoto": { const [gone] = photos.splice(Number(b.dataset.i), 1); URL.revokeObjectURL(gone.url); announce("התמונה הוסרה"); render(); return; }
      case "address": {
        address = b.dataset.v;
        try { localStorage.setItem("noa-address", address); } catch { /* this visit only */ }
        history.push({ who: "me", text: b.textContent });
        render();
        return root.querySelector("#chat-in")?.focus();
      }
      case "edit": m.proposal.state = "edit"; render(); return root.querySelector(`#est-${i}-width`)?.focus();
      case "cancel": m.proposal.state = "cancelled"; announce("בוטל. הארון לא השתנה"); render(); return;
      case "approve": return approve(i);
      case "choice": {
        const c = m.choices[Number(b.dataset.k)];
        busy = true; render();
        const ok = await hooks.applyLook(c.appearance);
        busy = false;
        if (ok) { m.picked = Number(b.dataset.k); announce(`עודכן: ${c.label}`); }
        render();
      }
    }
  });

  render();
  return { refresh: renderSuggest };
}
