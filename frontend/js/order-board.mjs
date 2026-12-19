// Dates in the board follow the browser's local calendar. SQLite may omit UTC offsets.
export const orderStatuses = ["SUBMITTED", "REVISION_PENDING_CUSTOMER", "PAYMENT_PENDING", "PAID"];

export function orderDate(value) {
  if (!value) return null;
  const normalized = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(value) ? value + "Z" : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function calendarDay(date) {
  if (!date) return "";
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

export function orderColumns(orders, from = "", to = "") {
  const columns = new Map(orderStatuses.map(status => [status, []]));
  for (const order of orders) {
    const day = calendarDay(orderDate(order.created_at));
    if ((from && (!day || day < from)) || (to && (!day || day > to))) continue;
    if (!columns.has(order.status)) columns.set(order.status, []);
    columns.get(order.status).push(order);
  }
  return [...columns].map(([status, items]) => ({ status, items }));
}
