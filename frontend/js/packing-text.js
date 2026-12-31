// Task 24: the words of the packing suggestion. Pure functions, no DOM.

export const MAX_ITEMS = 200;
export const ITEMS = {  // label, one, many
  dress: ["שמלות", "שמלה אחת", "שמלות"],
  shirt: ["חולצות", "חולצה אחת", "חולצות"],
  trousers: ["מכנסיים", "זוג מכנסיים אחד", "זוגות מכנסיים"],
  sweater: ["סוודרים", "סוודר אחד", "סוודרים"],
  shoes: ["נעליים (זוגות)", "זוג נעליים אחד", "זוגות נעליים"],
};

/** { sweater: 6, shoes: 1 } → "6 סוודרים וזוג נעליים אחד" */
export function listItems(items) {
  const parts = Object.keys(ITEMS).filter((k) => items[k] > 0).map((k) => (items[k] === 1 ? ITEMS[k][1] : `${items[k]} ${ITEMS[k][2]}`));
  if (parts.length < 2) return parts.join("");
  const last = parts.pop();
  return `${parts.join(", ")} ו${/^\d/.test(last) ? "־" : ""}${last}`;
}

/** What the customer needs to know first: whether everything has a place. */
export function verdict({ fit, left, rails, ops }) {
  if (fit === "partial") {
    const why = !rails && ["dress", "shirt", "trousers"].some((k) => left[k]) ? " במידות האלה אי אפשר להתקין מוט תלייה." : "";
    return `לא מצאנו מקום להכול. נשארו בחוץ: ${listItems(left)}.${why}`;
  }
  const same = ops.length ? "" : " החלוקה הנוכחית כבר מתאימה, ואין מה לשנות.";
  return (fit === "tight" ? "הכול נכנס, אבל כמעט בלי מקום פנוי." : "הכול נכנס, ונשאר גם מקום פנוי.") + same;
}
