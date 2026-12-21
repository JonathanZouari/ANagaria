// Run: node --test frontend/tests/
process.env.TZ = "Asia/Jerusalem";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createdAt, dayKey, filterByDay, groupByStatus } from "../js/orders-board.js";

const o = (id, created_at, status = "SUBMITTED") => ({ id, created_at, status });
const ids = (list) => list.map((x) => x.id);

test("a time without an offset is UTC, and the day is the local one", () => {
  assert.equal(dayKey(createdAt(o(1, "2026-12-20T22:30:00.123456"))), "2026-12-21");
  assert.equal(dayKey(createdAt(o(1, "2026-12-20T22:30:00+00:00"))), "2026-12-21");
  assert.equal(dayKey(createdAt(o(1, "2026-12-20T21:30:00Z"))), "2026-12-20");
});

test("both ends of the range are included and an empty end is open", () => {
  const list = [o(1, "2026-12-01T10:00:00"), o(2, "2026-12-10T10:00:00"), o(3, "2026-12-20T10:00:00")];
  assert.deepEqual(ids(filterByDay(list, "2026-12-01", "2026-12-10")), [1, 2]);
  assert.deepEqual(ids(filterByDay(list, "2026-12-10")), [2, 3]);
  assert.deepEqual(ids(filterByDay(list, "", "2026-12-09")), [1]);
  assert.deepEqual(ids(filterByDay(list)), [1, 2, 3]);
});

test("every status has a column, empty ones and unknown ones included", () => {
  const cols = groupByStatus([o(1, "", "PAID"), o(2, "", "NEW"), o(3, "", "PAID")], ["SUBMITTED", "PAID"]);
  assert.deepEqual(cols.map(([s, l]) => [s, ids(l)]), [["SUBMITTED", []], ["PAID", [1, 3]], ["NEW", [2]]]);
});
