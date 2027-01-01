import test from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS, RESULTS, score } from "../js/quiz-data.js";

test("חמש שאלות, וכל תשובה מובילה לדמות קיימת", () => {
  assert.equal(QUESTIONS.length, 5);
  assert.ok(Object.keys(RESULTS).length >= 4);
  for (const { answers } of QUESTIONS) assert.deepEqual(answers.map(([, k]) => k).sort(), Object.keys(RESULTS).sort());
});

test("כל הדמויות ניתנות להשגה, בכל 1,024 צירופי התשובות", () => {
  let combos = [[]];
  for (const { answers } of QUESTIONS) combos = combos.flatMap((c) => answers.map(([, k]) => [...c, k]));
  assert.equal(combos.length, 1024);
  const seen = {};
  for (const c of combos) {
    const key = score(c);
    const count = (k) => c.filter((p) => p === k).length;
    assert.equal(count(key), Math.max(...c.map(count)));  // never beaten by another character
    seen[key] = (seen[key] || 0) + 1;
  }
  assert.deepEqual(Object.keys(seen).sort(), Object.keys(RESULTS).sort());
  assert.deepEqual([...new Set(Object.values(seen))], [256]);  // and none is rarer than another
});

test("בשוויון מנצחת הדמות שנבחרה אחרונה", () => {
  assert.equal(score(["shoes", "shoes", "later", "later", "hang"]), "later");
  assert.equal(score(["later", "later", "shoes", "shoes", "hang"]), "shoes");
});
