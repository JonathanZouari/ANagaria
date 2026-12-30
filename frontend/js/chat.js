// Noa: text chat, dictation (browser speech recognition feeds the same agent endpoint) and the live call (live.js).
import { api } from "./api.js";
import { captionTracker, startLive } from "./live.js";
import { announce, esc, modal, toast } from "./ui.js";

const MIC = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
const SEND = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>`;
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const PHONE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/></svg>`;
const ENDED = {
  customer: "השיחה הסתיימה. התמלול נשאר כאן, ואפשר להמשיך לכתוב.",
  time_limit: "הזמן של השיחה נגמר. התמלול נשאר כאן, ואפשר להמשיך לכתוב.",
  silence: "לא שמענו אתכם כמה זמן, אז סיימנו את השיחה. אפשר להמשיך לכתוב.",
  off_topic: "סיימנו את השיחה, כי היא מיועדת רק לארונות ולנגרות. אפשר להמשיך לעצב ולכתוב.",
};
const RATES = [["0.8", "איטי"], ["1", "רגיל"], ["1.25", "מהיר"], ["1.5", "מהיר מאוד"]];
const loadVoice = () => { try { return { auto: false, rate: "1", ...JSON.parse(localStorage.getItem("noa-voice") || "{}") }; } catch { return { auto: false, rate: "1" }; } };

/**
 * hooks: getConfig() → current view, beforeSend() → Promise (flush pending manual edits),
 * onConfig(view) → apply agent result, reload() → refetch the server's state, suggestions() → [text]
 */
export function createChat(root, hooks) {
  // On a phone (same width as in designer.css) the chat covers the panel, so it starts closed.
  let collapsed = matchMedia("(max-width: 820px)").matches, conversationId = null, busy = false, listening = false, recog = null, spokenTurn = false, voice = loadVoice();
  let live = null;       // { box, tick, warned } from pressing "start" until the call ends
  let liveOn = false;    // the server offers live calls
  const saveVoice = (patch) => { voice = { ...voice, ...patch }; try { localStorage.setItem("noa-voice", JSON.stringify(voice)); } catch { /* this visit only */ } };
  const history = [{ who: "noa", text: "שלום, אני נועה, העוזרת הדיגיטלית. ספרו לי מה אתם צריכים בארון, או שנו אותו ישירות בפאנל. כל שינוי מופיע מיד על הארון." }];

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
        ${liveOn && !live ? `<button class="btn primary sm" data-live ${busy ? "disabled" : ""}>${PHONE} שיחה חיה</button>` : ""}
        <button class="icon-btn" data-collapse aria-label="כיווץ הצ'אט" ${live ? "disabled" : ""}>‹</button></div>
      <div data-live-slot></div>
      <div class="voice-set" ${live ? "hidden" : ""}>
        <label class="switch"><input type="checkbox" id="noa-auto" ${voice.auto ? "checked" : ""}> הקראת תשובות</label>
        <label for="noa-rate">מהירות</label><select id="noa-rate">${RATES.map(([v, l]) => `<option value="${v}" ${v === voice.rate ? "selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <div class="msgs" role="log" tabindex="0" aria-label="השיחה עם נועה" ${live ? 'aria-live="off"' : ""}>${history.map((m) => `<div class="msg ${m.who}">${esc(m.text)}</div>`).join("")}
        ${busy ? `<div class="msg noa muted">נועה חושבת…</div>` : ""}</div>
      <div class="suggest" role="group" aria-label="הצעות לנועה"></div>
      ${listening ? `<div class="listening" role="status"><i></i><i></i><i></i> מקשיבה… לחצו שוב לסיום</div>` : ""}
      <form class="composer"><label class="sr-only" for="chat-in">הודעה לנועה</label>
        <input id="chat-in" autocomplete="off" placeholder="${live ? "אפשר לכתוב אחרי השיחה" : "כתבו לנועה…"}" maxlength="2000" ${busy || live ? "disabled" : ""}>
        <button class="icon-btn mic ${listening ? "on" : ""}" type="button" data-mic ${live ? "disabled" : ""} aria-pressed="${listening}" aria-label="${listening ? "סיום דיבור" : "דיבור עם נועה"}">${MIC}</button>
        <button class="icon-btn" type="submit" aria-label="שליחה" ${busy || live ? "disabled" : ""}>${SEND}</button></form>`;
    const msgs = root.querySelector(".msgs");
    msgs.scrollTop = msgs.scrollHeight;
    root.querySelector("[data-collapse]").onclick = () => { collapsed = true; stopVoice(); render(); };
    root.querySelector("[data-mic]").onclick = () => (listening ? stopVoice() : startVoice());
    root.querySelector("#noa-auto").onchange = (e) => { saveVoice({ auto: e.target.checked }); if (!e.target.checked) speechSynthesis?.cancel(); };
    root.querySelector("#noa-rate").onchange = (e) => saveVoice({ rate: e.target.value });
    if (live) root.querySelector("[data-live-slot]").replaceWith(live.box);  // one element for the whole call, so the video never restarts
    const liveBtn = root.querySelector("[data-live]");
    if (liveBtn) liveBtn.onclick = beginLive;
    renderSuggest();
    root.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const input = root.querySelector("#chat-in");
      if (input.value.trim()) send(input.value.trim());
    };
  }

  function renderSuggest() {
    const box = root.querySelector(".suggest");
    if (!box) return;
    if (live) { box.innerHTML = ""; return; }
    box.innerHTML = hooks.suggestions().map((t) => `<button class="chip" type="button" ${busy ? "disabled" : ""}>${esc(t)}</button>`).join("");
    box.querySelectorAll(".chip").forEach((b) => { b.onclick = () => send(b.textContent); });
  }

  async function send(text, viaVoice = false) {
    if (busy || live) return;
    spokenTurn = viaVoice;
    history.push({ who: "me", text });
    busy = true;
    render();
    try {
      await hooks.beforeSend();
      const conf = hooks.getConfig();
      const res = await api("/agent/chat", { method: "POST", configId: conf.id,
        body: { config_id: conf.id, message: text, conversation_id: conversationId, selected: hooks.selected() } });
      conversationId = res.conversation_id;
      history.push({ who: "noa", text: res.reply });
      hooks.onConfig(res.config);
      announce(`נועה: ${res.reply}`);
      if (spokenTurn || voice.auto) speak(res.reply);
    } catch (err) {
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
    if (busy || live) return;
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

  // ---------- live call ----------

  const consent = () => modal(`<h2>שיחה חיה עם נועה</h2>
      <p>מדברים עם נועה בעברית, ואפשר לפתוח מצלמה ולהראות לה איפה יעמוד הארון. לפני כל שינוי בארון היא תשאל אתכם.</p>
      <p>נועה היא AI. בזמן השיחה הקול שלכם, והתמונה אם תפתחו מצלמה, נשלחים ל-OpenAI. אצלנו נשמר רק התמלול, בלי קול ובלי תמונה.</p>
      <div style="display:flex;gap:10px"><button class="btn primary" type="button" data-ok>התחלת שיחה</button><button class="btn" type="button" data-cancel>ביטול</button></div>`,
  (el, close) => {
    el.querySelector("[data-ok]").onclick = () => close(true);
    el.querySelector("[data-cancel]").onclick = () => close(null);
  });

  function liveBox() {
    const box = document.createElement("section");
    box.className = "live";
    box.setAttribute("aria-label", "שיחה חיה");
    box.innerHTML = `<p class="live-state"><span class="listening" aria-hidden="true"><i></i><i></i><i></i></span><span data-state role="status">מתחברים לנועה…</span>
        <span data-left role="timer" aria-label="זמן שנשאר"></span></p>
      <video autoplay muted playsinline hidden aria-label="התמונה מהמצלמה שלכם"></video><audio autoplay></audio>
      <div class="live-actions"><button class="btn sm" type="button" data-cam aria-pressed="false" disabled>פתיחת מצלמה</button>
        <button class="btn danger sm" type="button" data-hang disabled>סיום שיחה</button></div>`;
    return box;
  }

  async function beginLive() {
    if (live || busy) return;
    if (hooks.getConfig().locked) { toast("העיצוב נשלח לבדיקת הנגר, ואי אפשר לשנות אותו בשיחה."); return; }
    if (!(await consent()) || live || busy) return;
    stopVoice();
    speechSynthesis?.cancel();
    const box = liveBox(), $ = (s) => box.querySelector(s);
    const mine = live = { box, tick: null };
    render();
    const bubble = new Map();
    const addEntry = (entry) => {
      const log = root.querySelector(".msgs"), el = document.createElement("div");
      history.push(entry);
      el.className = `msg ${entry.who}`;
      el.textContent = entry.text;
      bubble.set(entry, el);
      log.append(el);
      log.scrollTop = log.scrollHeight;
    };
    const track = captionTracker(addEntry, (entry) => {
      const log = root.querySelector(".msgs");
      bubble.get(entry).textContent = entry.text;
      log.scrollTop = log.scrollHeight;
    });
    const close = (who, text) => {
      clearInterval(mine.tick);
      live = null;
      history.push({ who, text });
      announce(text);
      render();
      root.querySelector("[data-live]")?.focus();
    };
    try {
      await hooks.beforeSend();
      const conf = hooks.getConfig();
      let version = conf.version;
      const call = await startLive({ configId: conf.id, conversationId, audio: $("audio"), on: {
        caption: track,
        version: (n) => { if (n > version) { version = n; if (n > hooks.getConfig().version) hooks.reload(); } },
        warned: (count) => {  // on screen too, whatever Noa says aloud
          if (!count || mine.warned) return;
          mine.warned = true;
          const entry = { who: "note", text: "שימו לב: השיחה מיועדת לארונות ולנגרות. בפעם הבאה היא תסתיים." };
          addEntry(entry);
          announce(entry.text);
        },
        started: (seconds) => {
          const end = Date.now() + seconds * 1000;
          const show = () => {
            const s = Math.max(0, Math.round((end - Date.now()) / 1000));
            $("[data-left]").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
          };
          $("[data-state]").textContent = "נועה בשיחה";
          $("[data-cam]").disabled = $("[data-hang]").disabled = false;
          $("[data-hang]").focus();
          show();
          mine.tick = setInterval(show, 1000);
        },
        ended: (reason, id) => {
          conversationId = id;
          const text = ENDED[reason];
          close(text ? "note" : "err", text || "השיחה נותקה. אפשר לנסות שוב, או להמשיך לכתוב לנועה.");
        },
      } });
      $("[data-hang]").onclick = () => {
        $("[data-hang]").disabled = $("[data-cam]").disabled = true;
        $("[data-state]").textContent = "מסיימים…";
        call.hangUp();
      };
      $("[data-cam]").onclick = async () => {
        const btn = $("[data-cam]"), video = $("video");
        btn.disabled = true;
        try {
          const stream = await call.toggleCamera();
          video.srcObject = stream;
          video.hidden = !stream;
          btn.textContent = stream ? "סגירת מצלמה" : "פתיחת מצלמה";
          btn.setAttribute("aria-pressed", String(Boolean(stream)));
          announce(stream ? "המצלמה פתוחה" : "המצלמה סגורה");
        } catch (err) { toast(err.message); }
        btn.disabled = $("[data-hang]").disabled;
        if (live === mine) btn.focus();
      };
    } catch (err) { close("err", err.message); }
  }

  render();
  api("/agent/live").then((s) => { if (s.enabled) { liveOn = true; if (!busy && !live && !listening && !collapsed && !root.contains(document.activeElement)) render(); } }).catch(() => { /* writing still works */ });
  return { refresh: renderSuggest };
}
