// Compare the values supplied by the catalog API without changing any model.
export function comparisonRows(models) {
  const rows = [
    ["width", "רוחב הקירות", m => m.template.walls.map(w => w.width)],
    ["height", "גובה", m => m.template.height],
    ["depth", "עומק", m => m.template.depth],
    ["material", "חומר", m => m.template.material],
    ["doors", "דלתות", m => m.template.doors],
    ["price", "מחיר", m => m.price.available ? [m.price.total, m.price.currency] : null],
  ];
  return rows.map(([key, label, read]) => {
    const values = models.map(read);
    return { key, label, values, different: new Set(values.map(v => JSON.stringify(v))).size > 1 };
  });
}

export function toggleSelection(selected, id) {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else if (next.size < 3) next.add(id);
  return next;
}
