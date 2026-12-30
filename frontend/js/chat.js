// Noa: text chat + voice (browser speech recognition feeds the same agent endpoint; realtime voice provider is TBD, T01)
// + photos of the wall (task 6): Noa estimates a size, the customer approves it on a card before anything changes.
import { api } from "./api.js";
import { startCall } from "./live.js";
import { announce, esc, modal, toast } from "./ui.js";

const MIC = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
const SEND = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>`;
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const RATES = [["0.8", "איטי"], ["1", "רגיל"], ["1.25", "מהיר"], ["1.5", "מהיר מאוד"]];
const CAM = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
const UPLOAD = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>`;
const PHONE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>`;
const VIDEO = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>`;
const MAX_PHOTOS = 3, PHOTO_EDGE = 1600;
// A camera frame goes to the agent only when the request is about the wall or its size (frames count as photos).
const ABOUT_WALL = /קיר|גומח|מיד|הערכ|תעריכ|רוחב|גובה|עומק|תסתכל|רוא|מצלמ|צילום|תמונ|מקום/;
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
  // live call: null when there is none; "connecting" | "live" while it runs
  let call = null, callState = null, cancelCall = false, callStart = 0, clock = null, framesSince = 0, agentChain = Promise.resolve();
  let heardLog = "", heardSent = 0;  // everything the customer said in the call, and how much of it Noa's agent already got
  if (!address) history.push({ who: "noa", text: "איך נוח לכם שאפנה אליכם?", ask: true });

  function render() {
    const keep = root.contains(document.activeElement) && document.activeElement.id ? document.activeElement.id : null;
    draw();
    if (keep) root.querySelector(`#${CSS.escape(keep)}`)?.focus();  // a redraw must not throw keyboard users out
  }

  function draw() {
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
        ${callState ? "" : `<button class="icon-btn call" id="noa-call" type="button" data-noa="call" aria-label="שיחה עם נועה בקול ובווידאו">${PHONE}</button>`}
        <button class="icon-btn" data-collapse aria-label="כיווץ הצ'אט">‹</button></div>
      ${callState ? callBar() : ""}
      ${callState ? "" : `<div class="voice-set">
        <label class="switch"><input type="checkbox" id="noa-auto" ${voice.auto ? "checked" : ""}> הקראת תשובות</label>
        <label for="noa-rate">מהירות</label><select id="noa-rate">${RATES.map(([v, l]) => `<option value="${v}" ${v === voice.rate ? "selected" : ""}>${l}</option>`).join("")}</select>
      </div>`}
      <div class="msgs" role="log" aria-label="השיחה עם נועה">${history.map(renderMsg).join("")}
        ${busy ? `<div class="msg noa muted">נועה חושבת…</div>` : ""}</div>
      <div class="suggest" role="group" aria-label="הצעות לנועה"></div>
      ${listening ? `<div class="listening" role="status"><i></i><i></i><i></i> מקשיבה… לחצו שוב לסיום</div>` : ""}
      <div class="photo-bar" ${callState ? "hidden" : ""}>
        <div class="photo-btns"><button type="button" class="btn sm" data-noa="camera" ${busy || photos.length >= MAX_PHOTOS ? "disabled" : ""}>${CAM}צילום</button>
          <button type="button" class="btn sm" data-noa="upload" ${busy || photos.length >= MAX_PHOTOS ? "disabled" : ""}>${UPLOAD}העלאה</button>
          <input type="file" id="noa-cam" accept="image/*" capture="environment" hidden>
          <input type="file" id="noa-file" accept="image/*" multiple hidden>
          <button type="button" class="btn sm call-cta" id="noa-call-cta" data-noa="call" ${busy ? "disabled" : ""}>${VIDEO}שיחת וידאו עם נועה</button></div>
        ${photos.length ? `<ul class="thumbs" aria-label="תמונות שיישלחו לנועה">${photos.map((ph, i) => `<li><img src="${ph.url}" alt="תמונה ${i + 1}"><button type="button" class="x" data-noa="unphoto" data-i="${i}" aria-label="הסרת תמונה ${i + 1}">×</button></li>`).join("")}</ul>` : ""}
        <p class="photo-note">התמונה משמשת רק להערכת מידות וסגנון, ונמחקת מיד אחרי התשובה. עד ${MAX_PHOTOS} תמונות.</p>
      </div>
      <form class="composer"><label class="sr-only" for="chat-in">הודעה לנועה</label>
        <input id="chat-in" autocomplete="off" placeholder="כתבו לנועה…" maxlength="2000" ${busy ? "disabled" : ""}>
        <button class="icon-btn mic ${listening ? "on" : ""}" type="button" data-mic aria-pressed="${listening}" aria-label="${listening ? "סיום דיבור" : "דיבור עם נועה"}" ${callState ? "hidden" : ""}>${MIC}</button>
        <button class="icon-btn" type="submit" aria-label="שליחה" ${busy ? "disabled" : ""}>${SEND}</button></form>`;
    const msgs = root.querySelector(".msgs");
    msgs.scrollTop = msgs.scrollHeight;
    if (call?.cameraOn) { root.querySelector(".call-cam")?.append(call.camView); call.camView.play?.().catch(() => {}); }
    root.querySelector("[data-collapse]").onclick = () => { collapsed = true; stopVoice(); render(); };
    root.querySelector("[data-mic]").onclick = () => (listening ? stopVoice() : startVoice());
    const auto = root.querySelector("#noa-auto"), rate = root.querySelector("#noa-rate");
    if (auto) auto.onchange = (e) => { saveVoice({ auto: e.target.checked }); if (!e.target.checked) speechSynthesis?.cancel(); };
    if (rate) rate.onchange = (e) => saveVoice({ rate: e.target.value });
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
    const list = callState ? [] : [...(last?.reply ? ["להסביר יותר"] : []), ...hooks.suggestions()];  // in a call, just talk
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
      if (res.proposal) history.forEach((m) => { if (m.proposal && ["open", "edit"].includes(m.proposal.state)) m.proposal.state = "replaced"; });
      history.push({ who: "noa", text: res.reply, reply: true, proposal: res.proposal ? { ...res.proposal, state: "open" } : null,
                     choices: res.choices || null });
      hooks.onConfig(res.config);
      announce(`נועה: ${res.reply}`);
      if (call) call.say(`הלקוח כתב בצ'אט, וזו התשובה שהוצגה לו. אמרי אותה בקצרה במילים שלך: ${res.reply}`);
      else if (spokenTurn || voice.auto) speak(res.reply);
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
    if (busy || callState) return;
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

  // ---------- live voice and video call ----------

  function callBar() {
    const live = callState === "live", muted = call?.muted, cam = call?.cameraOn;
    return `<div class="call-bar" role="region" aria-label="שיחה עם נועה">
      <div class="call-top"><span class="call-dot ${live ? "on" : ""}" aria-hidden="true"></span>
        <span class="call-status">${live ? (muted ? "בשיחה · המיקרופון מושתק" : "בשיחה עם נועה") : "מתחברת לנועה…"}</span>
        <span class="call-time" aria-hidden="true">${clockText()}</span></div>
      ${cam ? `<div class="call-cam"></div>` : ""}
      <div class="call-btns">
        <button type="button" class="btn sm" id="noa-mute" data-noa="mute" aria-pressed="${!!muted}" ${live ? "" : "disabled"}>${muted ? "ביטול השתקה" : "השתקה"}</button>
        <button type="button" class="btn sm" id="noa-video" data-noa="video" aria-pressed="${!!cam}" ${live ? "" : "disabled"}>${VIDEO}${cam ? "כיבוי מצלמה" : "מצלמה"}</button>
        ${cam ? `<button type="button" class="btn sm primary" id="noa-snap" data-noa="snapcall">${CAM}צלם לנועה</button>` : ""}
        <button type="button" class="btn sm danger" id="noa-hangup" data-noa="hangup">סיום שיחה</button></div>
      <p class="call-note">השיחה עוברת ל-OpenAI בזמן אמת ולא נשמרת. כשהמצלמה פתוחה, נועה רואה את מה שמצולם.</p>
    </div>`;
  }

  function clockText() {
    if (!callStart) return "00:00";
    const s = Math.floor((Date.now() - callStart) / 1000);
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  async function startLive() {
    if (callState || busy) return;
    stopVoice();
    speechSynthesis?.cancel();
    callState = "connecting";
    cancelCall = false;
    render();
    root.querySelector("#noa-hangup")?.focus();
    announce("מתחברת לנועה…");
    try {
      await hooks.beforeSend();
      call = await startCall({ configId: hooks.getConfig().id, address: address || "plural", onEvent: onCallEvent });
      if (cancelCall) { call.hangup(); return; }  // hung up while connecting
      callState = "live";
      callStart = Date.now();
      heardLog = ""; heardSent = 0;
      clock = setInterval(() => { const t = root.querySelector(".call-time"); if (t) t.textContent = clockText(); }, 1000);
      announce("השיחה עם נועה התחילה. אפשר לדבר.");
    } catch (err) {
      call = null; callState = null;
      history.push({ who: "err", text: err.message || "השיחה עם נועה לא זמינה כרגע. אפשר לכתוב לה בצ'אט." });
      announce(history[history.length - 1].text);
    }
    render();
    root.querySelector(callState ? "#noa-hangup" : "#noa-call")?.focus();
  }

  function onCallEvent(ev) {
    if (ev.type === "heard") liveText("me", ev.delta);
    else if (ev.type === "said") liveText("noa", ev.delta);
    else if (ev.type === "delegate") delegate(ev.id);
    else if (ev.type === "closed") callEnded(ev.reason);
  }

  // Each speaker's words stream into that speaker's open bubble, even when they talk over each other
  // (Noa says "יופי" while the customer is still talking). A bubble closes after a short silence of its speaker.
  const lastDelta = { me: 0, noa: 0 }, openAt = { me: -1, noa: -1 };
  function liveText(who, delta) {
    if (!delta) return;
    const now = Date.now();
    let i = openAt[who];
    if (i < 0 || !history[i]?.live || history[i].done || now - lastDelta[who] > 1500) {
      if (i >= 0 && history[i]) history[i].done = true;
      history.push({ who, text: "", live: true });
      i = openAt[who] = history.length - 1;
      render();
    }
    lastDelta[who] = now;
    history[i].text += delta;
    if (who === "me") heardLog += delta;
    const el = root.querySelector(`.msg[data-i="${i}"]`), msgs = root.querySelector(".msgs");
    if (!el) return;
    const pinned = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;
    el.textContent = history[i].text.trim();
    if (pinned) msgs.scrollTop = msgs.scrollHeight;
  }

  // GPT-Live hands anything that touches the design back to us: the text agent does it, with its tools and cards.
  function delegate(id) {
    agentChain = agentChain.then(() => runDelegation(id)).catch(() => {});
  }

  async function runDelegation(id) {
    await new Promise((ok) => setTimeout(ok, 500));  // let the end of the customer's sentence arrive
    const heard = heardLog.slice(heardSent).replace(/\s+/g, " ").trim();
    heardSent = heardLog.length;
    if (!heard) {  // GPT-Live sometimes delegates the same request twice: do not run it (or send a frame) again
      call?.say("אין בקשה חדשה מהלקוח מאז התוצאה הקודמת, והיא עדיין בתוקף. אל תחזרי עליה; שאלי אם יש עוד משהו.", id);
      return;
    }
    let frame = null;
    if (call?.cameraOn && (framesSince === 0 || ABOUT_WALL.test(heard))) frame = await call.frame();
    await askAgent(`הלקוח אמר: "${heard}"`, frame, id);
  }

  // The customer presses "צלם לנועה" in a call: this frame, and whatever they just said, go to the agent now.
  async function snapForNoa() {
    const frame = await call?.frame();
    if (!frame) { toast("המצלמה עוד לא מוכנה. נסו שוב בעוד רגע."); return; }
    const heard = heardLog.slice(heardSent).replace(/\s+/g, " ").trim();
    heardSent = heardLog.length;
    announce("התמונה נשלחה לנועה");
    agentChain = agentChain.then(() => askAgent(`הלקוח צילם לך עכשיו במצלמה${heard ? ` ואמר: "${heard}"` : ""}. תארי בקצרה מה רואים (הקיר, הגומחה, הארון, מכשולים). אם יש מידה ידועה, כמו גובה התקרה, הציעי מידות עם propose_dimensions; אם אין, שאלי עליה.`, frame, null)).catch(() => {});
  }

  async function askAgent(said, frame, id) {
    const before = history.filter((m) => m.live && m.who === "noa").pop()?.text.trim();
    if (frame) {
      framesSince++;
      history.push({ who: "me", text: "תמונה מהמצלמה נשלחה לנועה", imgs: [frame.url] });
      render();
    }
    const message = `[בשיחה קולית] ${before ? `(נועה אמרה: "${before.slice(-300)}") ` : ""}${said}`.slice(0, 2000);
    try {
      await hooks.beforeSend();
      const conf = hooks.getConfig();
      const res = await api("/agent/chat", { method: "POST", configId: conf.id,
        body: { config_id: conf.id, message, conversation_id: conversationId, selected: hooks.selected(),
                images: frame ? [{ media_type: frame.media_type, data: frame.data }] : [], address: address || "plural" } });
      conversationId = res.conversation_id;
      hooks.onConfig(res.config);
      if (res.proposal) history.forEach((m) => { if (m.proposal && ["open", "edit"].includes(m.proposal.state)) m.proposal.state = "replaced"; });
      if (res.proposal || res.choices) {
        history.push({ who: "noa", text: "", proposal: res.proposal ? { ...res.proposal, state: "open" } : null, choices: res.choices || null });
        render();
      }
      const shown = res.proposal ? " כרטיס ההערכה מוצג ללקוח בצ'אט, עם כפתורי אישור ותיקון." : res.choices ? " האפשרויות מוצגות ללקוח ככפתורים בצ'אט." : "";
      call?.say(`תוצאה מהמערכת: ${res.reply}${shown}`, id);
    } catch (err) {
      call?.say(`לא הצלחתי לבצע את זה: ${err.message || "תקלה"}. הציעי ללקוח לנסות שוב או לשנות ישירות בפאנל.`, id);
      hooks.reload();
    }
  }

  function callEnded(reason) {
    clearInterval(clock);
    call = null; callState = null; callStart = 0; framesSince = 0;
    for (const who of ["me", "noa"]) { if (history[openAt[who]]) history[openAt[who]].done = true; openAt[who] = -1; }
    const text = reason === "expired" ? "השיחה הסתיימה כי עבר הזמן המרבי לשיחה. אפשר להתחיל שיחה חדשה מתי שתרצו."
      : reason === "connection_lost" ? "השיחה נותקה. אפשר להתחיל שיחה חדשה, או להמשיך כאן בכתב."
      : "השיחה עם נועה הסתיימה. אפשר להמשיך כאן בכתב.";
    history.push({ who: "noa", text });
    announce(text);
    render();
    root.querySelector("#noa-call")?.focus();
  }

  window.addEventListener("pagehide", () => { call?.hangup(); });

  // ---------- messages with photos, the size card and style options ----------

  function renderMsg(m, i) {
    const imgs = m.imgs?.length ? `<div class="msg-photos">${m.imgs.map((u, k) => `<img src="${u}" alt="תמונה ${k + 1} שנשלחה לנועה">`).join("")}</div>` : "";
    let extra = "";
    if (m.ask) extra = address ? "" : `<div class="chips">${ADDRESS.map(([v, l]) => `<button type="button" class="chip" data-noa="address" data-v="${v}">${l}</button>`).join("")}</div>`;
    if (m.proposal) extra = card(m.proposal, i);
    if (m.choices) extra = `<div class="chips" role="group" aria-label="הצעות סגנון">${m.choices.map((c, k) => `<button type="button" class="chip" data-noa="choice" data-m="${i}" data-k="${k}" aria-pressed="${m.picked === k}" ${busy ? "disabled" : ""}>${esc(c.label)}</button>`).join("")}</div>`;
    return `<div class="msg ${m.who}${m.live ? " live" : ""}" data-i="${i}">${imgs}${m.text ? esc(m.text) : ""}${extra}</div>`;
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
    if (p.state === "replaced") ctl = `<p class="est-done">הוחלף בהערכה חדשה, למטה.</p>`;
    return `<div class="est" role="group" aria-labelledby="est-${i}-h"><p class="est-h" id="est-${i}-h">הערכה מהתמונה, לא מדידה</p>
      <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>${obst}${ctl}</div>`;
  }

  // "צילום": the device camera with a live preview and a capture button. Phones without camera access in the
  // browser, and any refusal, fall back to the system picker.
  async function snapCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return root.querySelector("#noa-cam").click();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch {
      toast("אין הרשאה למצלמה. אפשר לאשר אותה בהגדרות הדפדפן, או להעלות תמונה.");
      return;
    }
    const shot = await modal(`<h2>צילום לנועה</h2>
      <video class="snap-view" autoplay playsinline muted aria-label="מה שהמצלמה רואה עכשיו"></video>
      <p class="snap-tip">כוונו כך שיראו את כל הקיר או הארון, מהרצפה עד התקרה.</p>
      <div class="snap-btns"><button type="button" class="btn primary" data-snap>${CAM}צלם</button><button type="button" class="btn" data-close>ביטול</button></div>`,
    (box, close) => {
      const view = box.querySelector("video");
      view.srcObject = stream;
      box.querySelector("[data-close]").onclick = () => close(null);
      box.querySelector("[data-snap]").onclick = () => {
        if (!view.videoWidth) return;
        const c = Object.assign(document.createElement("canvas"), { width: view.videoWidth, height: view.videoHeight });
        c.getContext("2d").drawImage(view, 0, 0);
        c.toBlob((blob) => close(blob), "image/jpeg", 0.9);
      };
    });
    stream.getTracks().forEach((t) => t.stop());
    root.querySelector('[data-noa="camera"]')?.focus();
    if (shot) await addPhotos([new File([shot], "camera.jpg", { type: "image/jpeg" })]);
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
      case "camera": return snapCamera();
      case "snapcall": return snapForNoa();
      case "call": return startLive();
      case "hangup":
        if (call) return call.hangup();
        cancelCall = true; callState = null; render(); announce("השיחה בוטלה"); return root.querySelector("#noa-call")?.focus();
      case "mute": call.mute(!call.muted); announce(call.muted ? "המיקרופון מושתק" : "המיקרופון פתוח"); render(); return;
      case "video": {
        try {
          const on = await call.camera(!call.cameraOn);
          if (on) framesSince = 0;
          announce(on ? "המצלמה פתוחה. נועה רואה את מה שמצולם" : "המצלמה כבויה");
        } catch (err) { toast(err.message); }
        render();
        return;
      }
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
