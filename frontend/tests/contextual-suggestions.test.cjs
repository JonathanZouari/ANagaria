const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const js = path.join(__dirname, "..", "js");
const designer = fs.readFileSync(path.join(js, "designer.js"), "utf8");
const start = designer.indexOf("function suggestions() {");
const end = designer.indexOf("\nfunction render() {", start);
assert.ok(start >= 0 && end > start);
const geometry = fs.readFileSync(path.join(js, "geometry.js"), "utf8").replaceAll("export ", "");

function suggest(step, selected = null, overrides = {}) {
  const state = {
    step, selected,
    view: { issues: [], locked: false, data: {
      height: 2400, material: "white", doors: "hinged",
      walls: [{ width: 1800, cells: [
        { kind: "hang", shelves: 1, drawers: 0 },
        { kind: "shelves", shelves: 3, drawers: 1 },
      ] }],
    } },
    options: {
      constraints: { panel: 18, shelf_gap: 250, drawer_height: 200, hang_height: 1000,
        max_count: 8, drawer_min_cell_width: 450 },
      materials: [{ code: "white", name: "לבן" }, { code: "oak", name: "אלון" }],
    },
    ...overrides,
  };
  const source = fs.readFileSync(path.join(js, "strings.he.js"), "utf8");
  const strings = JSON.parse(source.split("export const strings = ")[1].split(";\nexport function")[0]);
  const ctx = vm.createContext({ S: state, orderMode: null, he: key => strings[key] ?? key });
  vm.runInContext(geometry + "\n" + designer.slice(start, end), ctx);
  return Array.from(vm.runInContext("suggestions()", ctx));
}

test("steps provide distinct suggestions", () => {
  const results = [1, 2, 3, 4].map(step => suggest(step).join("|"));
  assert.equal(new Set(results).size, 4);
});
test("selected cells use their visible number and current contents", () => {
  const first = suggest(2, { wall: 0, cell: 0 });
  const second = suggest(2, { wall: 0, cell: 1 });
  assert.ok(first.some(s => s.includes("בתא 1")));
  assert.ok(second.some(s => s.includes("בתא 2")));
  assert.ok(second.some(s => s.includes("תסירי מגירה")));
});
test("a stale selection does not crash", () => {
  assert.ok(suggest(2, { wall: 9, cell: 9 }).length > 0);
});
test("locked designs offer only informational prompts", () => {
  assert.deepEqual(suggest(2, null, { view: { locked: true } }), ["מה כולל העיצוב?", "כמה זה עולה ולמה?"]);
});
test("issues are prioritized", () => {
  const view = { issues: [{ message: "בעיה" }], data: { doors: "sliding", material: "white" } };
  assert.equal(suggest(3, null, { view })[0], "תתקני את הבעיה");
});
