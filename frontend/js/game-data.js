// Sample wardrobes only, never a customer's order. The sizes follow the cut list rules
// (18 mm panels); backs and drawer boxes are cut from other sheets and are left out.
// Each row: name, length, width (mm), quantity.
export const LEVELS = [
  { id: "small", name: "ארונית", note: "80 × 90", boards: 2, parts: [
    ["דופן", 900, 395, 2], ["תקרה / רצפה", 764, 395, 2], ["מדף", 764, 395, 3]] },
  { id: "hang", name: "ארון תלייה", note: "120 × 200", boards: 4, parts: [
    ["דופן", 2000, 595, 2], ["תקרה / רצפה", 1164, 595, 2], ["מחיצה", 1964, 595, 1], ["מדף", 573, 595, 4]] },
  { id: "drawers", name: "ארון עם מגירות", note: "120 × 200", boards: 4, parts: [
    ["דופן", 2000, 495, 2], ["תקרה / רצפה", 1164, 495, 2], ["מחיצה", 1964, 495, 1], ["מדף", 573, 495, 6],
    ["חזית מגירה", 573, 200, 8]] },
];

export const expand = (level) => level.parts
  .flatMap(([name, w, h, qty]) => Array.from({ length: qty }, () => ({ name, w, h })))
  .map((part, id) => ({ ...part, id }));
