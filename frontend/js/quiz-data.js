// "Which wardrobe are you?" quiz (task 32): questions, results and scoring. Pure logic, no DOM, so `node --test` can check it.

/** Each answer is [result it points to, text]. Every question has one answer per result, in a different order. */
export const QUESTIONS = [
  { text: "הכיסא בחדר שלכם הוא:", answers: [
    ["minimal", "כיסא. יושבים עליו."],
    ["chair", "ארון נוסף, רק בלי דלתות."],
    ["shoes", "התחנה שבה נועלים, מתלבטים ומחליפים."],
    ["star", "הקהל. הוא רואה כל לוק לפני כולם."]] },
  { text: "חמש דקות לפני שיוצאים מהבית, אתם:", answers: [
    ["shoes", "מול המראה, עם נעל אחרת בכל רגל."],
    ["star", "בחולצה הרביעית."],
    ["minimal", "כבר בחוץ."],
    ["chair", "מחפשים את החולצה שהייתה כאן אתמול."]] },
  { text: "פותחים את הארון. מה קורה?", answers: [
    ["chair", "משהו נופל. תמיד משהו נופל."],
    ["minimal", "שקט. שש חולצות, שישה קולבים."],
    ["star", "מתחילה מוזיקת פתיחה."],
    ["shoes", "קופסאות. קופסאות עד התקרה."]] },
  { text: "אורזים לסוף שבוע. מה במזוודה?", answers: [
    ["star", "שלושה לוקים ליום, ועוד אחד למקרה שתהיה מסיבה."],
    ["shoes", "ארבעה זוגות נעליים ומברשת שיניים."],
    ["chair", "מה שהיה בראש הערימה."],
    ["minimal", "איזו מזוודה? יש תיק גב."]] },
  { text: "חבר מבקש להשאיל משהו מהארון. מה עונים?", answers: [
    ["minimal", "\"קח. גם ככה רציתי להיפטר מאחד.\""],
    ["chair", "\"בשמחה, רק תעזור לי למצוא אותו.\""],
    ["star", "\"יש לי בדיוק כזה, בשלושה צבעים.\""],
    ["shoes", "\"הכול, חוץ מהלבנות.\""]] },
];

const cell = (kind, shelves = 0, drawers = 0) => ({ kind, shelves, drawers });

/** `design` has the same shape as the server's configuration, in mm. It draws the preview and produces the operations. */
export const RESULTS = {
  minimal: {
    icon: "🌿", name: "המינימליסטית",
    text: "מעט בגדים, וכל אחד במקום שלו. גם הארון שלכם שותק: לבן, חלק, ובלי ידיות.",
    design: { category: "wardrobe", height: 2400, depth: 600, material: "white", doors: "hinged", mirror: false, handle: "push",
      walls: [{ width: 1600, cells: [cell("hang", 1), cell("shelves", 4, 2)] }] },
  },
  shoes: {
    icon: "👟", name: "אספן הנעליים",
    text: "יש לכם שתי רגליים, ואתם לא נותנים לזה לעצור אתכם. קיבלתם קיר של מדפים פתוחים, כי אוסף כזה לא מסתירים.",
    design: { category: "wardrobe", height: 2400, depth: 400, material: "ash", doors: "none", mirror: false, handle: "bar",
      walls: [{ width: 1800, cells: [cell("shelves", 8), cell("shelves", 8)] }] },
  },
  chair: {
    icon: "🪑", name: "מלכת הכיסא",
    text: "הערימה על הכיסא היא שיטה, ורק אתם מבינים אותה. הנה ארון עם הרבה מגירות ודלתות הזזה: סוגרים, ואין בלגן.",
    design: { category: "wardrobe", height: 2400, depth: 600, material: "oak", doors: "sliding", mirror: false, handle: "bar",
      walls: [{ width: 2400, cells: [cell("combo", 1, 3), cell("shelves", 5, 3), cell("hang", 1)] }] },
  },
  star: {
    icon: "🌟", name: "כוכב המסלול",
    text: "אתם לא מתלבשים, אתם עולים לבמה. מגיע לכם חדר ארונות שלם מאגוז, עם תלייה לכל הלוקים.",
    design: { category: "walkin", height: 2500, depth: 600, material: "walnut", doors: "none", mirror: false, handle: "bar",
      walls: [{ width: 2400, cells: [cell("hang", 1), cell("combo", 1, 2), cell("hang", 1)] },
              { width: 1800, cells: [cell("shelves", 5, 2), cell("hang", 1)] }] },
  },
};

/** picks: one result key per question, in order. The most frequent key wins; in a tie, the one picked first. */
export function resultFor(picks) {
  const count = (key) => picks.filter((p) => p === key).length;
  return picks.reduce((best, key) => (count(key) > count(best) ? key : best), picks[0]);
}

/** The [op, args] list that turns a new design into `design`, for the server's apply_op(). */
export function designOps(design) {
  const ops = design.category === "walkin" ? [["set_category", { category: "walkin", walls: design.walls.length }]] : [];
  design.walls.forEach((w, wall) => {
    // Width first: it decides how many cells the server gives the wall.
    ops.push(["set_dimensions", { wall, width: w.width, height: design.height, depth: design.depth }]);
    w.cells.forEach((c, i) => ops.push(["update_cell", { wall, cell: i, ...c }]));
  });
  const { material, doors, mirror, handle } = design;
  // Separate, so a material the carpenter has switched off does not cancel the doors as well.
  ops.push(["set_appearance", { doors, mirror, handle }], ["set_appearance", { material }]);
  return ops;
}
