import { he } from "./strings.he.js";
// Compare the values supplied by the catalog API without changing any model.
export function comparisonRows(models) {
  const rows = [
    ["width", he("comparison_width"), m => m.template.walls.map(w => w.width)],
    ["height", he("comparison_height"), m => m.template.height],
    ["depth", he("comparison_depth"), m => m.template.depth],
    ["material", he("comparison_material"), m => m.template.material],
    ["doors", he("comparison_doors"), m => m.template.doors],
    ["price", he("comparison_price"), m => m.price.available ? [m.price.total, m.price.currency] : null],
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
