import test from "node:test";
import assert from "node:assert/strict";
import { COMMANDS, parseCommand } from "../js/voice-commands.js";

test("at least 6 commands, each with several phrasings that all reach it", () => {
  assert.ok(COMMANDS.length >= 6);
  for (const c of COMMANDS) {
    assert.ok(c.phrases.length >= 3, c.id);
    for (const p of c.phrases) assert.equal(parseCommand(p)?.id, c.id, p);
  }
});

test("the task's own examples", () => {
  assert.equal(parseCommand("תפתח דלתות").id, "open");
  assert.equal(parseCommand("תסתובב").id, "rotate");
  assert.equal(parseCommand("לילה").id, "night");
  assert.equal(parseCommand("תתקרב").id, "zoomIn");
});

test("punctuation, vowel marks and politeness do not matter", () => {
  assert.equal(parseCommand("  נועה, תִּפְתַּח דלתות בבקשה! ").id, "open");
  assert.equal(parseCommand("ארון, תיפתח!").id, "open");
});

test("anything else goes to Noa", () => {
  for (const text of ["תפתח דלתות הזזה", "אני רוצה תאורה בארון", "כמה זה עולה בלילה", "תסגור את ההזמנה", "", "בבקשה", "מספיק", "בוקר טוב", "לילה טוב"]) {
    assert.equal(parseCommand(text), null, text);
  }
});
