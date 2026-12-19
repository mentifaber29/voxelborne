// Round smelt1 on the server (docs/phases/smelt1.md): mc.smelt reads an item a furnace makes as the output when no input of
// that name is carried (smeltFrom.ts). stone1's evals: both runs that smelted first called mc.smelt("iron_ingot", 3) and were
// refused ("need 3 iron_ingot to smelt, have 0"). The carried furnace is set down on the arena's floor, used and taken back.
// Cases (SMELT1_CASES, all by default), each on both arms (SMELT1_ARMS, default "line,fix": smeltFromKnobs.on off and on):
//  - "ingot": smelt("iron_ingot", 3) with 3 raw iron and a coal. Line: refused, need 3 iron_ingot. Fix: 3 ingots, raw iron gone.
//  - "glass": smelt("glass", 2) with 2 sand. Line: refused. Fix: 2 glass.
//  - "stone": smelt("stone", 1) with 1 stone and 4 cobblestone: the stone carried is the input on both arms (1 smooth_stone).
//  - "none": smelt("iron_ingot", 3) with no ore: refused on both; the fix's words name raw_iron and where an ingot comes from.
// Run with: npm run test:file -- src/body/smelt1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { smelt } from "./crafting";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { smeltFromKnobs } from "./smeltFrom";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers } from "./testing/helpers";

const CASES = (process.env.SMELT1_CASES ?? "ingot,glass,stone,none").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.SMELT1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context();
const count = (name: string): number => inventoryCount(arena.bot, name);

before(async () => {
  arena = await openArena("Smelt1Bot");
});

after(async () => {
  smeltFromKnobs.on = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

async function kit(items: Array<[string, number]>): Promise<void> {
  for (const [item, n] of [...items, ["coal", 1], ["furnace", 1], ["stone_pickaxe", 1]] as Array<[string, number]>) await h.give(item, n);
}

/** The smelt's result, or its refusal's code and words. */
async function tryDo(item: string, n: number): Promise<{ smelted?: Record<string, number>; read?: string; refused?: string }> {
  try {
    const r = await smelt(ctx(), item, n);
    return { smelted: r.smelted, read: r.read };
  } catch (error) {
    if (error instanceof ActionError) return { refused: `${error.code}: ${error.message}` };
    throw error;
  }
}

for (const arm of ARMS) {
  describe(`smelt1: mc.smelt by what smelting gives (${arm} arm)`, () => {
    const fix = arm === "fix";
    beforeEach(() => {
      smeltFromKnobs.on = fix;
    });
    if (CASES.includes("ingot")) {
      test(`ingot: smelt("iron_ingot", 3) with 3 raw iron (${arm})`, { timeout: 120_000 }, async (t) => {
        await kit([["raw_iron", 3]]);
        const t0 = Date.now();
        const r = await tryDo("iron_ingot", 3);
        t.diagnostic(JSON.stringify({ arm, seconds: (Date.now() - t0) / 1000, ...r, raw_iron: count("raw_iron"), iron_ingot: count("iron_ingot") }));
        if (fix) {
          assert.deepEqual(r.smelted, { iron_ingot: 3 });
          assert.equal(r.read, "iron_ingot is what smelting gives; it is smelted from raw_iron, iron_ore or deepslate_iron_ore: raw_iron went in");
          assert.equal(count("raw_iron"), 0);
          assert.equal(count("furnace"), 1, "the carried furnace taken back");
        } else {
          assert.equal(r.refused, "missing_item: need 3 iron_ingot to smelt, have 0");
          assert.equal(count("raw_iron"), 3);
        }
      });
    }
    if (CASES.includes("glass")) {
      test(`glass: smelt("glass", 2) with 2 sand (${arm})`, { timeout: 120_000 }, async (t) => {
        await kit([["sand", 2]]);
        const r = await tryDo("glass", 2);
        t.diagnostic(JSON.stringify({ arm, ...r, glass: count("glass"), sand: count("sand") }));
        if (fix) assert.deepEqual(r.smelted, { glass: 2 });
        else assert.match(r.refused ?? "", /^missing_item: need 2 glass to smelt, have 0/);
      });
    }
    if (CASES.includes("stone")) {
      test(`stone: smelt("stone", 1) with 1 stone and 4 cobblestone: the stone carried goes in (${arm})`, { timeout: 120_000 }, async (t) => {
        await kit([["stone", 1], ["cobblestone", 4]]);
        const r = await tryDo("stone", 1);
        t.diagnostic(JSON.stringify({ arm, ...r, stone: count("stone"), cobblestone: count("cobblestone"), smooth_stone: count("smooth_stone") }));
        assert.deepEqual(r.smelted, { smooth_stone: 1 });
        assert.equal(r.read, undefined);
        assert.equal(count("cobblestone"), 4);
      });
    }
    if (CASES.includes("none")) {
      test(`none: smelt("iron_ingot", 3) with no ore (${arm})`, { timeout: 60_000 }, async (t) => {
        await kit([]);
        const r = await tryDo("iron_ingot", 3);
        t.diagnostic(JSON.stringify({ arm, ...r }));
        assert.equal(
          r.refused,
          fix
            ? "missing_item: need 3 raw_iron to smelt, have 0 (iron_ingot is what smelting gives; it is smelted from raw_iron, iron_ore or deepslate_iron_ore)"
            : "missing_item: need 3 iron_ingot to smelt, have 0"
        );
      });
    }
  });
}
