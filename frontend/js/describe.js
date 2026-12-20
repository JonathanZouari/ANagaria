// Text description of a design for screen readers: the same data the 3D view draws, as sentences.
// Pure (no DOM), so it can be unit tested with `node --test frontend/tests/`.
import { cellWidth } from "./geometry.js";

const KIND = { hang: "תלייה", shelves: "מדפים", drawers: "מגירות", combo: "תלייה + מגירות" };
const DOORS = { hinged: "דלתות ציר", sliding: "דלתות הזזה", none: "בלי דלתות" };
const HANDLE = { bar: "ידית מוט שחור", knob: "ידית כפתור פליז", push: "פתיחה בלחיצה" };
const cm = (mm) => `${+(mm / 10).toFixed(1)}`;
const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);

function cellText(c, widthMm) {
  const parts = [KIND[c.kind] || c.kind];
  if (c.shelves) parts.push(count(c.shelves, "מדף אחד", "מדפים"));
  if (c.drawers) parts.push(count(c.drawers, "מגירה אחת", "מגירות"));
  if (widthMm != null) parts.push(`רוחב ${cm(widthMm)} ס״מ`);
  return parts.join(", ");
}

const place = (data, wi, ci) => `${data.walls.length > 1 ? `קיר ${wi + 1}, ` : ""}תא ${ci + 1}`;

export function describeDesign(data, materials = {}) {
  const walls = data.walls;
  const cellsTotal = walls.reduce((s, w) => s + w.cells.length, 0);
  const size = walls.length > 1
    ? `חדר ארונות עם ${walls.length} קירות (${walls.map((w) => cm(w.width)).join(" + ")} ס״מ)`
    : `${data.category === "walkin" ? "חדר ארונות" : "ארון"} ברוחב ${cm(walls[0].width)} ס״מ`;
  const summary = `${size}, גובה ${cm(data.height)}, עומק ${cm(data.depth)} ס״מ. `
    + `${materials[data.material] || data.material}, ${DOORS[data.doors]}${data.doors !== "none" ? `, ${HANDLE[data.handle] || ""}` : ""}`
    + `${data.mirror ? ", עם מראה" : ""}. ${count(cellsTotal, "תא אחד", "תאים")}.`;
  const cells = walls.flatMap((w, wi) => w.cells.map((c, ci) => ({ wall: wi, cell: ci, label: `${place(data, wi, ci)}: ${cellText(c, cellWidth(w))}` })));
  return { summary, cells };
}

/** One sentence about the first difference between two designs, or null when nothing changed. */
export function describeChange(prev, next, materials = {}) {
  if (!prev || !next) return null;
  if (prev.category !== next.category || prev.walls.length !== next.walls.length) {
    return `עכשיו ${describeDesign(next, materials).summary}`;
  }
  for (let i = 0; i < next.walls.length; i++) {
    if (prev.walls[i].width !== next.walls[i].width) {
      return `הרוחב${next.walls.length > 1 ? ` של קיר ${i + 1}` : ""} שונה ל-${cm(next.walls[i].width)} ס״מ, ${count(next.walls[i].cells.length, "תא אחד", "תאים")}`;
    }
  }
  if (prev.height !== next.height) return `הגובה שונה ל-${cm(next.height)} ס״מ`;
  if (prev.depth !== next.depth) return `העומק שונה ל-${cm(next.depth)} ס״מ`;
  if (prev.material !== next.material) return `החומר שונה ל${materials[next.material] || next.material}`;
  if (prev.doors !== next.doors) return `הדלתות שונו ל${DOORS[next.doors]}`;
  if (prev.handle !== next.handle) return `הידית שונתה ל${HANDLE[next.handle]}`;
  if (prev.mirror !== next.mirror) return next.mirror ? "נוספה מראה" : "המראה הוסרה";
  for (let wi = 0; wi < next.walls.length; wi++) {
    const a = prev.walls[wi].cells, b = next.walls[wi].cells;
    if (a.length !== b.length) return `${next.walls.length > 1 ? `קיר ${wi + 1}: ` : ""}עכשיו ${count(b.length, "תא אחד", "תאים")}`;
    for (let ci = 0; ci < b.length; ci++) {
      const x = a[ci], y = b[ci];
      if (x.kind !== y.kind || x.shelves !== y.shelves || x.drawers !== y.drawers) return `${place(next, wi, ci)} עודכן: ${cellText(y)}`;
    }
  }
  return null;
}
