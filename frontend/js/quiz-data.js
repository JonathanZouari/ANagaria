// "Which wardrobe are you?" (task 32): the questions, the four characters and the scoring. No DOM here.

// Each answer counts for one character. The order differs per question, so position gives nothing away.
export const QUESTIONS = [
  { q: "הכיסא בחדר שלכם הוא:", answers: [
    ["כיסא. ברור", "minimal"], ["ארון נוסף", "later"], ["מדף לנעליים", "shoes"], ["קולב עם ארבע רגליים", "hang"]] },
  { q: "כמה זוגות נעליים יש לכם?", answers: [
    ["מספר שלא אומרים בקול", "shoes"], ["שניים. שמאל וימין, פעמיים", "minimal"], ["לא יודע, הם מתחת למיטה", "later"], ["אחד לכל שמלה או חליפה", "hang"]] },
  { q: "כביסה נקייה אצלכם:", answers: [
    ["עוברת ישר לקולב", "hang"], ["גרה בסל עד הכביסה הבאה", "later"], ["מקופלת בדיוק לשלושה", "minimal"], ["ממתינה, כי מסדרים קודם את הנעליים", "shoes"]] },
  { q: "חבר פותח לכם את הארון בלי להזהיר:", answers: [
    ["אין בעיה, יש שם שלוש חולצות", "minimal"], ["הכול נופל עליו", "later"], ["הוא מוצא שורה של קופסאות ממוינות", "shoes"], ["הוא הולך לאיבוד בין המעילים", "hang"]] },
  { q: "מה המשפט שלכם?", answers: [
    ["“אחר כך אסדר”", "later"], ["“זה לא מתקמט אם תולים נכון”", "hang"], ["“את זה עוד לא יש לי בצבע הזה”", "shoes"], ["“אין לי צורך בזה”", "minimal"]] },
];

// `design` is applied with the same operations the designer uses.
export const RESULTS = {
  minimal: { name: "המינימליסטית", line: "מעט, מדויק, ובלי ידיות מיותרות. הקיר הלבן הוא חלק מהעיצוב.",
    design: { width: 1200, template: "hang", material: "white", doors: "hinged", handle: "push", mirror: false } },
  shoes: { name: "אספן הנעליים", line: "לכל זוג מדף, ולכל מדף סיפור. אגוז, כי אוסף רציני.",
    design: { width: 2400, template: "shelves", material: "walnut", doors: "hinged", handle: "bar", mirror: false } },
  hang: { name: "מלכת הקולבים", line: "הכול תלוי, הכול נראה. ומראה, כמובן.",
    design: { width: 3000, template: "hang", material: "oak", doors: "sliding", handle: "bar", mirror: true } },
  later: { name: "אלוף ה„אחר כך אסדר”", line: "הרבה מגירות. סוגרים, ואף אחד לא יודע.",
    design: { width: 2400, template: "drawers", material: "ash", doors: "hinged", handle: "knob", mirror: false } },
};

/** The most chosen character; a tie goes to the one chosen last, so the same answers always agree. */
export function score(picks) {
  const count = (k) => picks.filter((p) => p === k).length;
  return picks.reduce((best, k) => (count(k) >= count(best) ? k : best));
}
