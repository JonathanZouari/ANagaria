// Hebrew names for the parts in models/wardrobe.glb (node names come from tools/wardrobe-model/placements.json).
const NAMES = {
  side_left: "דופן שמאל", side_right: "דופן ימין", plinth: "צוקל", bottom: "לוח תחתון", top: "לוח עליון", back: "גב",
  divider_left: "מחיצה שמאלית", divider_right: "מחיצה ימנית",
  shelf_left_low: "מדף תחתון, תא שמאלי", shelf_left_top: "מדף עליון, תא שמאלי",
  shelf_mid_low: "מדף מעל המגירות", shelf_mid_top: "מדף עליון, תא אמצעי",
  rail_left: "מוט תלייה, תא שמאלי", rail_mid: "מוט תלייה, תא אמצעי",
  bracket_left: "זווית לקיר, שמאל", bracket_right: "זווית לקיר, ימין",
};
const DOORS = { 1: 1, 2: 2, 5: 3, 6: 4 };
const NUMBERED = [
  [/^shelf_right_(\d)$/, (n) => `מדף ${n}, תא ימני`],
  [/^runner_l_(\d)$/, (n) => `מסילה שמאלית, מגירה ${n}`],
  [/^runner_r_(\d)$/, (n) => `מסילה ימנית, מגירה ${n}`],
  [/^tray_(\d)$/, (n) => `ארגז מגירה ${n}`],
  [/^drawer_front_(\d)$/, (n) => `חזית מגירה ${n}`],
  [/^door_(\d)$/, (n) => `דלת ${DOORS[n]}`],
  [/^handle_(\d)$/, (n) => `ידית, דלת ${DOORS[n]}`],
];

export function partName(node) {
  if (NAMES[node]) return NAMES[node];
  for (const [pattern, name] of NUMBERED) {
    const m = node.match(pattern);
    if (m) return name(m[1]);
  }
  return node;
}
