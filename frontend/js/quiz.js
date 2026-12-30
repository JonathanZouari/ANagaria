// "Which wardrobe are you?" quiz page (task 32). The design is created only when the visitor asks to open it.
import { api, guest } from "./api.js";
import { designOps, QUESTIONS, RESULTS, resultFor } from "./quiz-data.js";
import { elevationSVG, esc, footer, header } from "./ui.js";

header("quiz");
footer();

const box = document.getElementById("quiz");
let picks = [];  // one result key per answered question
let step = 0;    // question index; QUESTIONS.length means the result

function questionHTML() {
  const q = QUESTIONS[step], n = step + 1;
  return `<p class="small" id="quiz-count">שאלה ${n} מתוך ${QUESTIONS.length}</p>
    <div class="quiz-bar" aria-hidden="true"><span style="width:${(n / QUESTIONS.length) * 100}%"></span></div>
    <h2 id="quiz-title" tabindex="-1" aria-describedby="quiz-count">${esc(q.text)}</h2>
    <div class="quiz-answers" role="group" aria-labelledby="quiz-title">
      ${q.answers.map(([key, text]) => `<button type="button" class="quiz-answer" data-pick="${key}" aria-pressed="${picks[step] === key}">${esc(text)}</button>`).join("")}</div>
    ${step ? `<button type="button" class="btn ghost" data-back>לשאלה הקודמת</button>` : ""}`;
}

function resultHTML() {
  const r = RESULTS[resultFor(picks)];
  const url = new URL("quiz.html", location.href).href;
  const share = `https://wa.me/?text=${encodeURIComponent(`יצאתי ${r.name} ${r.icon} בחידון "איזה ארון אתם?" של הנגריה. ומה אתם? ${url}`)}`;
  return `<div class="quiz-result">
    <div><p class="quiz-icon" aria-hidden="true">${r.icon}</p>
      <h2 id="quiz-title" tabindex="-1"><span class="small">הארון שלכם הוא</span> ${esc(r.name)}</h2>
      <p>${esc(r.text)}</p></div>
    <div class="thumb">${elevationSVG(r.design, { width: 320 })}</div></div>
    <p class="alert" role="alert" hidden></p>
    <div class="row"><button type="button" class="btn primary" data-open>לפתוח את הארון שלי במעצב</button>
      <a class="btn" href="${esc(share)}" target="_blank" rel="noopener">שיתוף בוואטסאפ</a>
      <button type="button" class="btn ghost" data-restart>להתחיל מחדש</button></div>
    <p class="small">במעצב אפשר לשנות הכול, ורואים שם גם את המחיר.</p>`;
}

function render({ focus = true } = {}) {
  box.innerHTML = step < QUESTIONS.length ? questionHTML() : resultHTML();
  if (focus) document.getElementById("quiz-title").focus();  // the new question or result is read aloud
}

async function createDesign(design) {
  let view = await api("/configurations", { method: "POST", body: { category: design.category } });
  if (view.guest_token) guest.set(view.id, view.guest_token);
  for (const [op, args] of designOps(design)) {
    try {
      view = await api(`/configurations/${view.id}`, { method: "PATCH", configId: view.id, body: { expected_version: view.version, op, args } });
    } catch (err) {
      if (err.status !== 422) throw err;  // 422: the carpenter changed a rule or a material; keep the default for this part
    }
  }
  return view.id;
}

async function openDesign(button) {
  const alert = box.querySelector(".alert");
  const label = button.textContent;
  alert.hidden = true;
  button.disabled = true;
  button.textContent = "בונים את הארון…";
  try {
    location.href = `designer.html?id=${encodeURIComponent(await createDesign(RESULTS[resultFor(picks)].design))}`;
  } catch (err) {
    alert.textContent = err.message;
    alert.hidden = false;
    button.disabled = false;
    button.textContent = label;
    button.focus();
  }
}

box.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.pick) {
    picks = [...picks.slice(0, step), b.dataset.pick, ...picks.slice(step + 1)];
    step += 1;
    render();
  } else if (b.hasAttribute("data-back")) {
    step -= 1;
    render();
  } else if (b.hasAttribute("data-restart")) {
    picks = [];
    step = 0;
    render();
  } else if (b.hasAttribute("data-open")) openDesign(b);
});

// Coming back from the designer can restore this page with the button still disabled.
window.addEventListener("pageshow", (e) => { if (e.persisted) render({ focus: false }); });

render({ focus: false });
