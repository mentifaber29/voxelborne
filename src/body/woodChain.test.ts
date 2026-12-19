// chain1 (docs/phases/chain1.md): mc.craft makes the planks and sticks it is short of from the wood carried (woodChain.ts): the
// pure plan.
import assert from "node:assert/strict";
import { test } from "node:test";
import { planksOfLog, woodChainPlan, type ChainRecipe } from "./woodChain";

const STONE_AXE: ChainRecipe[] = [{ ingredients: { cobblestone: 3, stick: 2 }, yields: 1 }];
const KINDS = ["oak", "birch", "acacia", "spruce"];
const WOODEN_PICKAXE: ChainRecipe[] = KINDS.map((k) => ({ ingredients: { [`${k}_planks`]: 3, stick: 2 }, yields: 1 }));
const STICK: ChainRecipe[] = KINDS.map((k) => ({ ingredients: { [`${k}_planks`]: 2 }, yields: 4 }));
const IRON_PICKAXE: ChainRecipe[] = [{ ingredients: { iron_ingot: 3, stick: 2 }, yields: 1 }];

test("chain1: stone1b's run 2: the stone axe short of a stick, 2 acacia logs carried: a log cut, sticks of its planks", () => {
  const plan = woodChainPlan(STONE_AXE, { cobblestone: 4, stick: 1, acacia_log: 2, birch_planks: 1 }, 1);
  assert.deepEqual(plan?.steps, [
    { item: "acacia_planks", count: 4, from: "acacia_log" },
    { item: "stick", count: 4, from: "acacia_planks" }
  ]);
  assert.equal(plan?.words, "made first: 4 acacia_planks of 1 acacia_log, 4 stick of 2 acacia_planks");
});

test("chain1: sticks of the planks carried first; the item's own planks are not the sticks'", () => {
  assert.deepEqual(woodChainPlan(STONE_AXE, { cobblestone: 3, oak_planks: 2 }, 1)?.steps, [{ item: "stick", count: 4, from: "oak_planks" }]);
  // The wooden pickaxe takes 3 oak planks: with 4 carried the sticks come of a cut birch log, not of the oak.
  assert.deepEqual(woodChainPlan(WOODEN_PICKAXE, { oak_planks: 4, birch_log: 1 }, 1)?.steps, [
    { item: "birch_planks", count: 4, from: "birch_log" },
    { item: "stick", count: 4, from: "birch_planks" }
  ]);
  // From logs alone: 3 planks and 2 sticks of one log of oak cut is 4 planks, short; two logs.
  const fromLogs = woodChainPlan(WOODEN_PICKAXE, { oak_log: 2 }, 1);
  assert.deepEqual(fromLogs?.steps, [
    { item: "oak_planks", count: 8, from: "oak_log" },
    { item: "stick", count: 4, from: "oak_planks" }
  ]);
  assert.equal(fromLogs?.words, "made first: 8 oak_planks of 2 oak_log, 4 stick of 2 oak_planks");
});

test("chain1: sticks of planks of logs (the stick asked itself); nothing short or the line's refusals: null", () => {
  assert.deepEqual(woodChainPlan(STICK, { spruce_log: 1 }, 4)?.steps, [{ item: "spruce_planks", count: 4, from: "spruce_log" }]);
  assert.equal(woodChainPlan(STONE_AXE, { cobblestone: 3, stick: 2 }, 1), null, "nothing short");
  assert.equal(woodChainPlan(STONE_AXE, { cobblestone: 2, oak_log: 5 }, 1), null, "short of cobblestone: never made here");
  assert.equal(woodChainPlan(IRON_PICKAXE, { iron_ingot: 2, stick: 2, oak_log: 9 }, 1), null, "never iron");
  assert.equal(woodChainPlan(STONE_AXE, { cobblestone: 3, stick: 1 }, 1), null, "no wood to make the stick of");
  assert.equal(woodChainPlan(STONE_AXE, { cobblestone: 3, stick: 1, oak_planks: 1 }, 1), null, "one plank makes no stick");
});

test("chain1: the count asked: two axes take 4 sticks; the logs a log-like item gives", () => {
  assert.deepEqual(woodChainPlan(STONE_AXE, { cobblestone: 6, oak_planks: 2 }, 2)?.steps, [{ item: "stick", count: 4, from: "oak_planks" }]);
  assert.deepEqual(woodChainPlan(STONE_AXE, { cobblestone: 9, oak_planks: 2 }, 3)?.steps, undefined, "6 sticks of 2 planks: short");
  assert.equal(planksOfLog("stripped_dark_oak_wood"), "dark_oak_planks");
  assert.equal(planksOfLog("crimson_stem"), "crimson_planks");
  assert.equal(planksOfLog("mushroom_stem"), null);
  assert.equal(planksOfLog("oak_planks"), null);
});
