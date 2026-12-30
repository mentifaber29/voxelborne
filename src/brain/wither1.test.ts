// Round wither1 (docs/phases/wither1.md): the wither's mode in the brain. Nothing of it is in the prompt, the reference or the
// packs of a task without it; it is a group of its own, told apart from the deep dark's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEEP_DARK, WITHER } from "../core/taskModes";
import { WITHER_SCENARIOS } from "../eval/scenarios/wither";
import { API_REFERENCE, MODE_SKILLS } from "./apiReference";
import { packsDigest, recallText } from "./memory/digest";
import { MemoryStore } from "./memory/store";
import { packClosed, shippedPacks } from "./packs/library";
import { SYSTEM_PROMPT } from "./prompt";
import { routeByRules } from "./router";
import { STUCK_SYSTEM } from "./stuckAdvice";

const LIBRARY = shippedPacks();
const GOAL = "Summon the wither and kill it.";

test("wither1: a task without the mode reads no word of the skill, the mode or its pack", () => {
  for (const [what, text] of Object.entries({ prompt: SYSTEM_PROMPT, reference: API_REFERENCE, stuck: STUCK_SYSTEM })) {
    assert.ok(!text.includes("fightWither"), what);
    assert.ok(!/nether star/i.test(text) || what === "reference", what);
  }
  const memory = MemoryStore.inMemory().withPacks(LIBRARY);
  for (const groups of [undefined, [], ["building"], [DEEP_DARK]] as Array<string[] | undefined>) {
    assert.ok(!packsDigest(memory, null, { goal: GOAL, ...(groups ? { groups } : {}) }).includes("- wither: "), String(groups));
    assert.equal(recallText(memory, WITHER, null, new Date(), [], undefined, undefined, (p) => packClosed(p, groups)).includes("fightWither"), false);
  }
});

test("wither1: the words are the net, and its pack is the task's", () => {
  const byWords = (goal: string): string[] => routeByRules(goal).groups;
  for (const s of WITHER_SCENARIOS) {
    assert.deepEqual(byWords(String(s.goal)), [WITHER], s.id);
    assert.deepEqual(s.modes, [WITHER]);
  }
  assert.deepEqual(byWords("Kill the ender dragon."), []);
  assert.deepEqual(byWords("Kill the warden."), ["deep_dark"]);
  // mode13: the net acts for every task now, and a wither skeleton is no wither.
  for (const goal of ["Collect 3 wither skeleton skulls.", "Kill 5 wither skeletons in the fortress.", "Pick a wither rose."]) assert.deepEqual(byWords(goal), [], goal);
  assert.deepEqual(byWords("Get 3 wither skeleton skulls, then summon the wither."), [WITHER]);
  const memory = MemoryStore.inMemory().withPacks(LIBRARY);
  assert.match(packsDigest(memory, null, { goal: GOAL, groups: [WITHER] }), /- wither: .*\[fits this task/);
  assert.ok(recallText(memory, WITHER, null, new Date(), [], undefined, undefined, (p) => packClosed(p, [WITHER])).includes(MODE_SKILLS.fightWither));
});
