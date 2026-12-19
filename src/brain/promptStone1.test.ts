// stone1 (docs/phases/stone1.md): the stone pickaxe, axe and sword right after the wooden pickaxe, their stone dug a few blocks
// down 16 or more from the spawn point on dry ground, 4 logs for the wood before them, and the three lines the owner cut for
// them. STONE_FIRST=line gives the prompt of before the round (this file then checks the old lines are there).
import assert from "node:assert/strict";
import test from "node:test";
import { SYSTEM_PROMPT, TEAM_SYSTEM_PROMPT } from "./prompt";

const line = (process.env.STONE_FIRST ?? "").trim().toLowerCase() === "line";
const CUT = ["Tools wear out:", "Fights go far better with a sword", 'mc.smelt("raw_iron", 3) turns raw_iron into iron_ingot.'];

test("stone1: the stone tools right after the wooden pickaxe, before the wood reserve, in the solo and the team prompt", () => {
  for (const prompt of [SYSTEM_PROMPT, TEAM_SYSTEM_PROMPT]) {
    if (line) {
      assert.ok(!prompt.includes("a stone axe"), "the line has no stone line");
      assert.match(prompt, /gather 24 logs of one overworld kind at the start/);
      continue;
    }
    const budget = prompt.indexOf("- Wood budget:");
    const tools = prompt.indexOf("- Any task begun without tools: right after the wooden pickaxe, a stone pickaxe, a stone axe and a stone sword");
    // stone1b: the depth said (STONE1B=off: stone1's "a few blocks").
    const stone1b = (process.env.STONE1B ?? "").trim().toLowerCase() !== "off";
    const stone = prompt.indexOf(
      stone1b
        ? "- Their stone: mc.digDown where you stand until stone, some 10 blocks down (grass and dirt lie over it), 16 blocks or more from your spawn point"
        : "- Their stone: mc.digDown a few blocks where you stand, 16 blocks or more from your spawn point"
    );
    const wood = prompt.indexOf("- Always carry wood: gather 24 logs of one overworld kind after those stone tools");
    assert.ok(budget > 0 && budget < tools && tools < stone && stone < wood, `order: ${budget} ${tools} ${stone} ${wood}`);
    assert.match(prompt.slice(stone, wood), /Never stone seen at or in water/);
    if (stone1b) assert.ok(!prompt.slice(stone, wood).includes("a few blocks"), "stone1b: no 'a few blocks' left in the stone line");
  }
});

test("stone1: the owner's three cut lines are gone on the fix and there on the line", () => {
  for (const words of CUT) assert.equal(SYSTEM_PROMPT.includes(words), line, words);
  // Kept by the owner's word: cobblestone only with a pickaxe, and the ores' tiers.
  assert.match(SYSTEM_PROMPT, /Stone drops cobblestone only when mined with a pickaxe/);
});

test("stone1: the wood budget's numbers add up, the body's spare stone pickaxe counted", () => {
  if (line) return;
  const m = /- Wood budget: from nothing, (\d+) logs make .*?\((\d+) planks: (\d+) for the table, (\d+) for the pickaxe, (\d+) for (\d+) sticks, (\d+) spare\)/.exec(SYSTEM_PROMPT);
  assert.ok(m, "the budget line");
  const [logs, planks, table, pickaxe, stickPlanks, sticks, spare] = m.slice(1).map(Number);
  assert.equal(planks, logs * 4);
  assert.equal(table + pickaxe + stickPlanks + spare, planks);
  assert.equal(sticks, stickPlanks * 2);
  // The wooden pickaxe 2, the stone pickaxe 2, the body's spare stone pickaxe 2 (earlyGear.ts 7p), the axe 2, the sword 1.
  assert.ok(sticks >= 2 + 2 + 2 + 2 + 1, `${sticks} sticks`);
  // And the stone: the pickaxe 3, the axe 3, the sword 2.
  assert.match(SYSTEM_PROMPT, /a stone pickaxe, a stone axe and a stone sword \(8 cobblestone\)/);
});
