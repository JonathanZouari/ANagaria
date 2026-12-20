import { test } from "node:test";
import assert from "node:assert/strict";
import { orderColumns, orderDate, calendarDay } from "../js/order-board.mjs";

test("board includes empty and unknown statuses", () => {
  const columns = orderColumns([{ status: "NEW", created_at: "2026-01-01T12:00:00Z" }]);
  assert.equal(columns.length, 5);
  assert.equal(columns[4].items.length, 1);
});
test("inclusive local date range and invalid dates", () => {
  const date = orderDate("2026-01-15T12:00:00Z"), day = calendarDay(date);
  const orders = [{ status: "PAID", created_at: date.toISOString() }, { status: "PAID", created_at: "invalid" }];
  assert.equal(orderColumns(orders, day, day).flatMap(c => c.items).length, 1);
  assert.equal(orderDate("2026-01-15T12:00:00").toISOString(), "2026-01-15T12:00:00.000Z");
});
