// Time machine (task 30): walk through the saved versions of a design. Display only, the design itself never changes.
import { announce, cm, esc, LABELS, toast } from "./ui.js";
import { canRecord, chapterIndexes, playFilm, recordFilm } from "./film.js";
import { orderDate } from "./order-dates.js";

const KIND_ONLY_LIMIT = 2;  // more changed cells than this are told as one change of the inside

const NO_VIDEO = "לא הצלחנו ליצור קובץ וידאו בדפדפן הזה";
const was = (label, now, before) => `${label}: ${now} (${before === 1 ? "היה 1" : `היו ${before}`})`;

function cellChanges(prev, next) {
  const out = [];
  next.walls.forEach((wall, wi) => wall.cells.forEach((cell, ci) => {
    const old = prev.walls[wi].cells[ci];
    if (JSON.stringify(old) === JSON.stringify(cell)) return;
    const where = next.walls.length > 1 ? `קיר ${wi + 1}, תא ${ci + 1}` : `תא ${ci + 1}`;
    if (old.kind !== cell.kind) return out.push(`${where}: ${LABELS.kind[cell.kind]}`);  // the new counts follow from the new kind
    const what = [];
    if (old.shelves !== cell.shelves) what.push(was("מדפים", cell.shelves, old.shelves));
    if (old.drawers !== cell.drawers) what.push(was("מגירות", cell.drawers, old.drawers));
    out.push(`ב${where} ${what.join(", ")}`);
  }));
  return out;
}

/** What changed between two versions, as short Hebrew phrases. Pure. */
export function changes(prev, next, materials = {}) {
  const out = [];
  const size = (label, a, b) => { if (a !== b) out.push(`${label} השתנה מ-${cm(a)} ל-${cm(b)} ס״מ`); };
  const sameWalls = prev.walls.length === next.walls.length;
  if (prev.category !== next.category) out.push(`סוג: ${LABELS.category[next.category]}`);
  if (!sameWalls) out.push(was("קירות", next.walls.length, prev.walls.length));
  else next.walls.forEach((w, i) => size(next.walls.length > 1 ? `הרוחב של קיר ${i + 1}` : "הרוחב", prev.walls[i].width, w.width));
  size("הגובה", prev.height, next.height);
  size("העומק", prev.depth, next.depth);
  if (prev.material !== next.material) out.push(`חומר: ${materials[next.material] || "כבר לא בקטלוג"}`);
  if (prev.doors !== next.doors) out.push(LABELS.doors[next.doors]);
  if (prev.mirror !== next.mirror) out.push(next.mirror ? "נוספה דלת מראה" : "הוסרה דלת המראה");
  if (prev.handle !== next.handle) out.push(`ידיות: ${LABELS.handle[next.handle]}`);
  if (sameWalls) {
    const count = (d) => d.walls.reduce((n, w) => n + w.cells.length, 0);
    if (next.walls.some((w, i) => w.cells.length !== prev.walls[i].cells.length)) out.push(was("תאים", count(next), count(prev)));
    else {
      const cells = cellChanges(prev, next);
      out.push(...(cells.length > KIND_ONLY_LIMIT ? ["החלוקה הפנימית השתנתה"] : cells));
    }
  }
  return out.length ? out : ["בלי שינוי שרואים"];
}

/** Who made a version. In carpenter mode the reader is the carpenter, so "you" would be wrong. */
export function author(source, orderMode) {
  if (source === "agent") return "נועה";
  if (source === "admin") return orderMode ? "אתם" : "הנגר";
  return orderMode ? "הלקוח" : "אתם";
}

const when = (iso) => orderDate(iso).toLocaleString("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

/** The film's caption for a chapter: at most two changes, so there is time to read them. Pure. */
export function captionLines(list) {
  return list.length <= 2 ? list : [list[0], `ועוד ${list.length - 1} שינויים`];
}

/**
 * hooks: button (opens and closes), load() → Promise<versions, oldest first>, onShow() (redraw the stage),
 * materials (code → name), orderMode, viewer, constraints, stage (gets the "filming" class), caption (the film's text on the stage).
 * `shown` is the version on the stage, or null when showing the present.
 */
export function createTimeline(root, { button, load, onShow, materials, orderMode, viewer, constraints, stage, caption }) {
  let versions = [], at = 0, stopFilm = null, loading = false;
  const $ = (sel) => root.querySelector(sel);

  root.innerHTML = `
    <div class="tl-text"><p class="tl-what"></p><p class="tl-meta"></p></div>
    <div class="tl-row">
      <button class="btn primary sm" type="button" data-tl="play">נגן סרטון</button>
      <input type="range" min="0" step="1" aria-label="גרסה של העיצוב">
      <button class="btn sm" type="button" data-tl="video">הורדת הסרטון</button>
      <button class="btn sm" type="button" data-tl="close">חזרה לעכשיו</button>
    </div>`;
  const range = $("input"), play = $('[data-tl="play"]'), video = $('[data-tl="video"]');
  video.hidden = !canRecord();

  const whatOf = (i, from = i - 1) => (i ? changes(versions[from].data, versions[i].data, materials) : ["כאן התחיל העיצוב"]);

  /** The text and the slider only; the film draws the stage by itself. */
  function mark(i) {
    at = i;
    const v = versions[at], what = whatOf(at).join(" · ");
    const meta = `גרסה ${at + 1} מתוך ${versions.length} · ${author(v.source, orderMode)} · ${when(v.created_at)}`;
    range.value = at;
    range.setAttribute("aria-valuetext", `${meta}. ${what}`);
    $(".tl-what").innerHTML = esc(what);
    $(".tl-meta").innerHTML = esc(meta);
  }
  function show(i) { mark(i); onShow(); }

  function filming(on) {
    stage.classList.toggle("filming", on);
    caption.hidden = !on;
    play.textContent = on ? "עצירה" : "נגן סרטון";
    video.disabled = on;
    if (!on) stage.classList.remove("dusk");
  }

  async function film(record) {
    if (stopFilm || loading) return;
    let tape = null;
    if (record) {
      loading = true;
      try { tape = await recordFilm(); } catch { return toast(NO_VIDEO); } finally { loading = false; }
      if (root.hidden) return tape.cancel();  // closed in the meantime
    }
    const stops = chapterIndexes(versions.length);
    const steps = stops.map((v, i) => ({ data: versions[v].data, lines: captionLines(whatOf(v, stops[i - 1])),
      note: `גרסה ${v + 1} מתוך ${versions.length} · ${author(versions[v].source, orderMode)}` }));
    filming(true);
    if (record) video.textContent = "מכין סרטון…";
    announce(record ? "מכין את הסרטון. זה יכול לקחת חצי דקה" : "הסרטון מתנגן");  // the chapters pass too fast to be read aloud
    stopFilm = playFilm(viewer, constraints, steps, {
      still: matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-calm"),
      finale: { lines: [orderMode ? "וזה הארון" : "וזה הארון שלכם"], note: `אחרי ${versions.length - 1} שינויים` },
      tape,
      onStep: (i) => mark(stops[i]),
      caption: ({ lines, note, dark }) => {
        caption.innerHTML = `${lines.map((l) => `<strong>${esc(l)}</strong>`).join("")}<span>${esc(note)}</span>`;
        stage.classList.toggle("dusk", dark);
      },
      onEnd: (finished) => {
        stopFilm = null;
        filming(false);
        video.textContent = "הורדת הסרטון";
        if (finished) { show(versions.length - 1); announce("הסרטון הסתיים"); }
        if (tape && finished) tape.finish().then(download, () => toast(NO_VIDEO));
        else tape?.cancel();
      },
    });
  }

  function download(blob) {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: "hanagaria-film.mp4" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast("הסרטון נשמר");
  }

  /** Stops where the film is; the caller redraws the stage. */
  const stop = () => stopFilm?.();

  async function open() {
    if (loading) return;
    loading = true;
    try {
      const list = await load();
      if (list.length < 2) return toast("עוד אין שינויים בעיצוב הזה. שנו משהו, ואז אפשר לחזור אחורה.");
      versions = list;
      range.max = versions.length - 1;
      root.hidden = false;
      button.setAttribute("aria-expanded", "true");
      show(versions.length - 1);
      range.focus();
    } catch (err) { toast(err.message); }
    finally { loading = false; }
  }

  function close() {
    if (root.hidden) return;
    const focused = root.contains(document.activeElement);
    stop();
    versions = [];
    root.hidden = true;
    button.setAttribute("aria-expanded", "false");
    onShow();
    if (focused) button.focus();
  }

  button.addEventListener("click", () => (root.hidden ? open() : close()));
  range.addEventListener("input", () => { const to = Number(range.value); stop(); show(to); });
  play.addEventListener("click", () => { if (stopFilm) { stop(); show(at); } else film(false); });
  video.addEventListener("click", () => film(true));
  $('[data-tl="close"]').addEventListener("click", close);
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  return { get shown() { return versions[at] || null; }, close };
}
