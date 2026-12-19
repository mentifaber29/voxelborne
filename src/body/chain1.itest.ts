// Round chain1 on the server (docs/phases/chain1.md): a program's mc.craft makes the planks and sticks it is short of from the
// wood carried (woodChain.ts). stone1b's run 2 (2.8 min): mc.craft("stone_axe") refused "2 stick (have 1)" with 2 acacia logs
// carried, and the model went on to iron without the axe.
// Cases (CHAIN1_CASES, all by default), each on both arms (CHAIN1_ARMS, default "line,fix": woodChainKnobs.on off and on), a
// program's mc.craft with a crafting table carried:
//  - "axe": the run's kit: 4 cobblestone, 1 stick, 2 acacia logs, 1 birch plank. Line: refused. Fix: the axe, a log cut, sticks.
//  - "pickaxe": mc.craft("wooden_pickaxe") with 2 oak logs only. Line: refused. Fix: the pickaxe of 8 planks and 4 sticks made.
//  - "iron": mc.craft("iron_pickaxe") with 2 iron ingots, 2 sticks and 5 oak logs: refused on both (no chain beyond wood).
//  - "notable": the axe's kit with 1 acacia log and no table carried or near: what each arm does (the table's 4 planks).
// Run with: npm run test:file -- src/body/chain1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { inventoryCount } from "./items";
import { woodChainKnobs } from "./woodChain";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers } from "./testing/helpers";

const CASES = (process.env.CHAIN1_CASES ?? "axe,pickaxe,iron,notable").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.CHAIN1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);

let arena: Arena;
const h = arenaHelpers(() => arena);
const count = (name: string): number => inventoryCount(arena.bot, name);

before(async () => {
  arena = await openArena("Chain1Bot");
});

after(async () => {
  woodChainKnobs.on = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

async function craftWith(t: { diagnostic: (s: string) => void }, arm: string, kit: Array<[string, number]>, item: string) {
  for (const [name, n] of kit) await h.give(name, n);
  const r = await arena.body.runProgram(`return await mc.craft("${item}", 1);`, { timeoutMs: 60_000 });
  const inv: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) inv[i.name] = (inv[i.name] ?? 0) + i.count;
  const seen = { arm, item, status: r.status, error: r.error ? `${r.error.code ?? ""}: ${r.error.message}` : undefined, value: r.value, inv };
  t.diagnostic(JSON.stringify(seen));
  return seen;
}

for (const arm of ARMS) {
  describe(`chain1: mc.craft makes its planks and sticks (${arm} arm)`, () => {
    const fix = arm === "fix";
    beforeEach(() => {
      woodChainKnobs.on = fix;
    });
    if (CASES.includes("axe")) {
      test(`axe: stone1b run 2's kit, mc.craft("stone_axe") (${arm})`, { timeout: 90_000 }, async (t) => {
        const seen = await craftWith(t, arm, [["cobblestone", 4], ["stick", 1], ["acacia_log", 2], ["birch_planks", 1], ["crafting_table", 1]], "stone_axe");
        if (fix) {
          assert.equal(seen.status, "ok", seen.error);
          assert.equal(count("stone_axe"), 1);
          assert.match(JSON.stringify(seen.value), /made first: 4 acacia_planks of 1 acacia_log, 4 stick of 2 acacia_planks/);
          assert.equal(count("acacia_log"), 1, "one log cut, one kept");
          assert.equal(count("birch_planks"), 1);
        } else {
          assert.match(seen.error ?? "", /missing_ingredients: cannot craft stone_axe: one craft needs 3 cobblestone \(have 4\), 2 stick \(have 1\)/);
        }
      });
    }
    if (CASES.includes("pickaxe")) {
      test(`pickaxe: mc.craft("wooden_pickaxe") with 2 oak logs (${arm})`, { timeout: 90_000 }, async (t) => {
        const seen = await craftWith(t, arm, [["oak_log", 2], ["crafting_table", 1]], "wooden_pickaxe");
        if (fix) {
          assert.equal(seen.status, "ok", seen.error);
          assert.equal(count("wooden_pickaxe"), 1);
          assert.equal(count("oak_planks"), 3, "8 cut, 3 to the pickaxe, 2 to the sticks");
          assert.equal(count("stick"), 2);
        } else assert.match(seen.error ?? "", /^missing_ingredients/);
      });
    }
    if (CASES.includes("iron")) {
      test(`iron: mc.craft("iron_pickaxe") short of an ingot: no chain beyond wood (${arm})`, { timeout: 60_000 }, async (t) => {
        const seen = await craftWith(t, arm, [["iron_ingot", 2], ["stick", 2], ["oak_log", 5], ["crafting_table", 1]], "iron_pickaxe");
        assert.match(seen.error ?? "", /^missing_ingredients: cannot craft iron_pickaxe/);
        assert.equal(count("oak_log"), 5, "no log cut");
      });
    }
    if (CASES.includes("notable")) {
      test(`notable: the axe with 1 acacia log and no table (${arm})`, { timeout: 90_000 }, async (t) => {
        const seen = await craftWith(t, arm, [["cobblestone", 4], ["stick", 1], ["acacia_log", 1]], "stone_axe");
        assert.notEqual(seen.status, "ok", "no table, and its 4 planks are the sticks' too");
      });
    }
  });
}
