import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { strings } from "../js/strings.he.js";

test("all frontend translation references exist", () => {
  const dir = new URL("../js/", import.meta.url);
  for (const file of readdirSync(dir).filter(f => /\.(js|mjs)$/.test(f) && f !== "strings.he.js")) {
    const source = readFileSync(new URL(file, dir), "utf8");
    assert.doesNotMatch(source, /[א-ת]/, file);
    for (const match of source.matchAll(/he\("([^"]+)"\)/g)) {
      assert.ok(Object.hasOwn(strings, match[1]), `${file}: ${match[1]}`);
    }
  }
});
