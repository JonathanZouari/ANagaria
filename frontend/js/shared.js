// Read-only view of a shared design (task #10). Nothing here can change the design: it only calls GET /shared/{token}.
import { api } from "./api.js";
import { elevationSVG, esc, footer, LABELS, LOGO, materialNames, priceLines, specRows, specTable } from "./ui.js";

document.getElementById("logo").innerHTML = `${LOGO}<span>הנגריה</span>`;
footer();
const main = document.getElementById("main");

const token = new URLSearchParams(location.search).get("t");
history.replaceState(null, "", location.pathname);  // keep the token out of the address bar and history after load

const fmtDate = (iso) => new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric" });

function message(title, text) {
  document.title = `${title} · הנגריה`;
  main.innerHTML = `<section class="card" style="max-width:560px;margin:40px auto" role="alert">
    <h1 style="font-size:24px;margin-top:0">${esc(title)}</h1><p>${esc(text)}</p>
    <a class="btn primary" href="designer.html?category=wardrobe">לעיצוב ארון משלכם</a></section>`;
  main.focus?.();
}

async function show() {
  if (!token) return message("הקישור לא נמצא", "הקישור חסר או שגוי. בקשו מהשולח קישור חדש.");
  let view;
  try {
    view = await api(`/shared/${encodeURIComponent(token)}`);
  } catch (err) {
    if (err.status === 410) return message("תוקף הקישור פג", "אפשר לבקש מהשולח קישור חדש.");
    if (err.status === 429) return message("יותר מדי בקשות", "נסו שוב בעוד דקה.");
    if (err.status === 404) return message("הקישור לא נמצא", "ייתכן שהוא הועתק לא נכון. בקשו מהשולח קישור חדש.");
    return message("לא הצלחנו לטעון את העיצוב", err.message);
  }
  const names = await materialNames();
  const { data, quote } = view;
  document.title = `${LABELS.category[data.category]} · עיצוב משותף · הנגריה`;
  main.innerHTML = `
    <p class="badge on" style="display:inline-block">צפייה בלבד</p>
    <h1 style="font-size:30px;margin:8px 0 4px" tabindex="-1" id="h1">${esc(LABELS.category[data.category])}: עיצוב ששותף איתכם</h1>
    <p class="small">הקישור תקף עד ${esc(fmtDate(view.expires_at))}. לא ניתן לערוך את העיצוב מכאן.</p>
    <div class="shared-grid" style="display:grid;gap:28px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin-top:24px">
      <section class="card" aria-labelledby="h-view"><h2 id="h-view" style="font-size:20px;margin-top:0">מבט מלפנים</h2>
        <div class="shared-fig">${elevationSVG(data, { width: 420 })}</div></section>
      <section class="card" aria-labelledby="h-spec"><h2 id="h-spec" style="font-size:20px;margin-top:0">מפרט</h2>
        ${specTable(specRows(data, names))}</section>
      <section class="card" aria-labelledby="h-price"><h2 id="h-price" style="font-size:20px;margin-top:0">הצעת מחיר</h2>
        ${quote.available ? priceLines(quote) : `<p><strong>לא זמינה</strong>: חסר כלל מחיר, ולכן אין הצעה לעיצוב הזה כרגע.</p>`}
        <p class="small">המחיר לדוגמה בלבד, ונקבע סופית בבדיקת הנגר.</p></section>
    </div>
    <p style="margin-top:28px"><a class="btn primary" href="designer.html?category=wardrobe">רוצים לעצב משלכם?</a></p>`;
  document.getElementById("h1").focus();
}

show();
