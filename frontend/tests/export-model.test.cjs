const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/viewer3d.js'), 'utf8')
  .replace(/^import .*;\s*$/gm, '')
  .replace('export class Viewer', 'class Viewer');
const Viewer = vm.runInNewContext(`${source}\nViewer`, { matchMedia: () => ({ matches: false }), THREE: {} });

function part(kind, solid = false) {
  return { isGroup: kind === 'group', isMesh: kind === 'mesh', userData: { solid }, visible: false,
    children: [], material: { visible: false, clone() { return { visible: this.visible }; } },
    add(child) { this.children.push(child); },
    clone() { const result = part(kind, solid); result.position = this.position; return result; } };
}

test('export copies physical parts and omits editing overlays without changing the viewer', () => {
  const viewer = Object.create(Viewer.prototype);
  const root = part('group'), wall = part('group'), panel = part('mesh', true), hit = part('mesh'), line = part('line');
  panel.position = 2.4;
  wall.add(panel); wall.add(hit); root.add(wall); root.add(line); viewer.root = root;
  const result = viewer.exportModel();
  assert.equal(result.children.length, 1);
  assert.equal(result.children[0].children.length, 1);
  assert.equal(result.children[0].children[0].position, 2.4);
  assert.equal(result.children[0].children[0].material.visible, true);
  assert.equal(panel.material.visible, false);
  assert.equal(root.children.length, 2);
});
