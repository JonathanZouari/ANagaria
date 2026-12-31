import assert from "node:assert/strict";
import { test } from "node:test";
import { listItems, verdict } from "../js/packing-text.js";

test("items are listed in natural Hebrew", () => {
  assert.equal(listItems({}), "");
  assert.equal(listItems({ dress: 1 }), "שמלה אחת");
  assert.equal(listItems({ sweater: 6, shoes: 3 }), "6 סוודרים ו־3 זוגות נעליים");
  assert.equal(listItems({ shirt: 2, sweater: 0, trousers: 4, shoes: 1 }), "2 חולצות, 4 זוגות מכנסיים וזוג נעליים אחד");
});

test("the verdict says what is left out, and why when there is no rail", () => {
  const plan = { fit: "partial", left: { shirt: 5 }, rails: false, ops: [{}] };
  assert.match(verdict(plan), /נשארו בחוץ: 5 חולצות\. במידות האלה/);
  assert.doesNotMatch(verdict({ ...plan, left: { shoes: 5 } }), /מוט/);
  assert.match(verdict({ fit: "tight", left: {}, rails: true, ops: [] }), /כמעט בלי מקום פנוי\. החלוקה הנוכחית כבר מתאימה/);
});
