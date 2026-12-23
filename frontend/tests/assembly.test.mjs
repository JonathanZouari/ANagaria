// Run: node --test frontend/tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import { ASSEMBLY_ORDER, assemblyPlan } from "../js/geometry.js";

const span = (plan, kinds, kind) => {
  const own = plan.parts.filter((_, i) => kinds[i] === kind);
  return [Math.min(...own.map((p) => p.start)), Math.max(...own.map((p) => p.start + p.duration))];
};

test("each kind finishes before the next one starts, whatever order the parts were built in", () => {
  const kinds = ["door", "body", "drawer", "body", "shelf", "partition", "shelf", "door", "body"];
  const plan = assemblyPlan(kinds);
  assert.equal(plan.parts.length, kinds.length);
  const spans = ASSEMBLY_ORDER.map((k) => span(plan, kinds, k));
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] >= spans[i - 1][1] - 1e-9);
});

test("the sequence takes 2 to 4 seconds for every mix of parts", () => {
  for (let mask = 1; mask < 32; mask++) for (const n of [1, 3, 60]) {
    const kinds = ASSEMBLY_ORDER.filter((_, i) => mask & (1 << i)).flatMap((k) => Array(n).fill(k));
    const { parts, total } = assemblyPlan(kinds);
    assert.ok(total >= 2 && total <= 4, `${total}`);
    assert.ok(parts.every((p) => p.start >= 0 && p.duration > 0 && p.start + p.duration <= total + 1e-9));
    assert.ok(Math.abs(Math.max(...parts.map((p) => p.start + p.duration)) - total) < 1e-9, "no idle time at the end");
  }
});

test("missing kinds take no time", () => {
  const plan = assemblyPlan(["body", "door"]);
  assert.deepEqual(plan.steps, ["body", "door"]);
  assert.ok(Math.abs(plan.parts[1].start - (plan.parts[0].start + plan.parts[0].duration)) < 1e-9);
});
