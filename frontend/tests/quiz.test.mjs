import assert from "node:assert/strict";
import test from "node:test";
import { designOps, QUESTIONS, RESULTS, resultFor } from "../js/quiz-data.js";

const keys = Object.keys(RESULTS);
const allPicks = QUESTIONS.reduce((lists, q) => lists.flatMap((l) => q.answers.map(([key]) => [...l, key])), [[]]);

test("there are 5 questions and at least 4 results, and every question offers each result once", () => {
  assert.equal(QUESTIONS.length, 5);
  assert.ok(keys.length >= 4);
  for (const q of QUESTIONS) assert.deepEqual(q.answers.map(([key]) => key).sort(), [...keys].sort());
});

test("every result is reachable, and none is favoured", () => {
  const counts = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const picks of allPicks) counts[resultFor(picks)] += 1;
  assert.equal(allPicks.length, 4 ** 5);
  for (const k of keys) assert.equal(counts[k], allPicks.length / keys.length, k);
});

test("the most frequent answer wins, and a tie goes to the one picked first", () => {
  assert.equal(resultFor(["star", "shoes", "shoes", "chair", "minimal"]), "shoes");
  assert.equal(resultFor(["chair", "star", "star", "chair", "minimal"]), "chair");
  assert.equal(resultFor(["minimal", "star", "shoes", "shoes", "star"]), "star");
});

test("designOps sets each wall's width before its cells, and the material on its own", () => {
  const ops = designOps(RESULTS.star.design);
  assert.deepEqual(ops[0], ["set_category", { category: "walkin", walls: 2 }]);
  for (const wall of [0, 1]) {
    const size = ops.findIndex(([op, a]) => op === "set_dimensions" && a.wall === wall);
    const cell = ops.findIndex(([op, a]) => op === "update_cell" && a.wall === wall);
    assert.ok(size > 0 && size < cell);
  }
  assert.deepEqual(ops.at(-1), ["set_appearance", { material: "walnut" }]);
});
