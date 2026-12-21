// Pure helpers for the carpenter's orders board (no DOM), so they can be tested with node.

/** Creation time. The API sends UTC, and SQLite drops the offset, so a missing one means UTC. */
export const createdAt = (order) => new Date(/(Z|[+-]\d\d:?\d\d)$/.test(order.created_at) ? order.created_at : `${order.created_at}Z`);

/** Local calendar day as YYYY-MM-DD, the same format as <input type="date">. */
export function dayKey(date) {
  const p = (n, len = 2) => String(n).padStart(len, "0");
  return `${p(date.getFullYear(), 4)}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Orders created between two days, both included. An empty bound is open. */
export const filterByDay = (orders, from = "", to = "") => orders.filter((o) => {
  const day = dayKey(createdAt(o));
  return (!from || day >= from) && (!to || day <= to);
});

/** One [status, orders] column per known status, also when empty. An unknown status gets its own column, so no order is hidden. */
export function groupByStatus(orders, statuses) {
  const columns = new Map(statuses.map((s) => [s, []]));
  for (const o of orders) columns.has(o.status) ? columns.get(o.status).push(o) : columns.set(o.status, [o]);
  return [...columns];
}
