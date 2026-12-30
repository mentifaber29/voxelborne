// Round golem1 (docs/phases/golem1.md): the iron golem's task mode in the brain. What a task without it reads knows
// nothing of it: the prompt, the digest and recall; and another mode does not bring it either.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEEP_DARK, IRON_GOLEM } from "../core/taskModes";
import { packsDigest, recallText } from "./memory/digest";
import { MemoryStore } from "./memory/store";
import { packClosed, shippedPacks } from "./packs/library";
import { SYSTEM_PROMPT } from "./prompt";
import { routeByRules } from "./router";

const LIBRARY = shippedPacks();
const BUILD = "Build an iron golem, then fight it and kill it.";

test("golem1: the prompt every task has says nothing of the mode or its skill", () => {
  assert.doesNotMatch(SYSTEM_PROMPT, /iron_golem|fightGolem/);
});

test("golem1: the pack is a task's only when its route names the mode", () => {
  const pack = LIBRARY.packs.find((p) => p.id === IRON_GOLEM);
  assert.ok(pack);
  assert.equal(pack.when, IRON_GOLEM);
  for (const groups of [undefined, [], ["building"], [DEEP_DARK]]) assert.equal(packClosed(pack, groups), true, JSON.stringify(groups));
  assert.equal(packClosed(pack, [IRON_GOLEM]), false);
  const memory = MemoryStore.inMemory().withPacks(LIBRARY);
  assert.ok(!packsDigest(memory, null, { goal: BUILD }).includes(IRON_GOLEM));
  assert.ok(packsDigest(memory, null, { goal: BUILD, groups: [IRON_GOLEM] }).includes(`- ${IRON_GOLEM}: `));
  const recall = (groups: string[]): string => recallText(memory, "iron_golem", null, new Date(), [], undefined, undefined, (p) => packClosed(p, groups));
  assert.match(recall([IRON_GOLEM]), /mc\.fightGolem/);
  assert.doesNotMatch(recall([]), /mc\.fightGolem/);
});

test("golem1: the net's words", () => {
  const words = (goal: string): string[] => routeByRules(goal).groups;
  assert.ok(words(BUILD).includes(IRON_GOLEM));
  assert.ok(words("Kill the iron golem.").includes(IRON_GOLEM));
  for (const other of ["Craft an iron pickaxe.", "Obtain a diamond.", "Kill a warden."]) assert.ok(!words(other).includes(IRON_GOLEM), other);
});
