// Round mode1 (docs/phases/mode1.md): the task modes' list (taskModes.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEEP_DARK, IRON_GOLEM, TASK_MODES, WITHER, modesAmong, taskMode } from "./taskModes";

test("mode1: the deep dark is the first task mode; ids are one word a route and a pack can name", () => {
  assert.deepEqual(TASK_MODES.map((m) => m.id), [DEEP_DARK, IRON_GOLEM, WITHER]);
  assert.equal(taskMode("building"), null, "a tool group is no mode");
  for (const m of TASK_MODES) {
    assert.match(m.id, /^[a-z][a-z_]*$/, m.id);
    assert.ok(m.adds && m.when && m.not && m.title, m.id);
    assert.ok(m.words.length > 0, `${m.id}: the net's words`);
    for (const w of m.words) assert.match(w, /^[a-z]+(_[a-z]+){0,2}$/, `${m.id}: ${w} as wordsOf has it`);
  }
});

test("mode1: the modes among a route's groups, in the list's order; none for a route without one and for no route", () => {
  assert.deepEqual(modesAmong(["building", DEEP_DARK]), [DEEP_DARK]);
  assert.deepEqual(modesAmong(["building", "settlement"]), []);
  assert.deepEqual(modesAmong([]), []);
  assert.deepEqual(modesAmong(undefined), []);
  assert.deepEqual(modesAmong(null), []);
});
