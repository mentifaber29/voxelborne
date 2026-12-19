// Round 19i2 on the server (docs/phases/19i2.md), a follow-up of 19i: in the End run a blaze rod is never fuel, named by
// the model too. The owner's word (2026-12-04, translated): "in the End run, block blaze rods as fuel completely,
// for the model too". 19i (smeltRods19i.itest.ts) kept the rods from mc.smelt's own choice; a program that named
// { fuel: "blaze_rod" } still burnt one. smeltFuelKnobs.endRunRods refuses it in the End run (bowLock.ts isEndRun, set
// here as the brain sets it from the dragon goal).
//
// The place plays no part (the fuel is chosen from the inventory before a furnace is looked for), as in 19i: the arena's
// floor and the carried furnace. The cases, all in the End run:
//  1. "named": smelt("raw_iron", 2, { fuel: "blaze_rod" }) with 5 oak logs, 2 rods, the furnace and a stone pickaxe.
//     Line (endRunRods off): 1 rod burnt, 2 iron. Fix: refused (missing_item, the rods kept for the eyes of ender),
//     nothing set down, the 2 rods and 2 raw iron kept.
//  2. "rodsOnly": smelt("raw_iron", 2) with only 2 rods to burn: no fuel on both arms (19i keeps them); the fix's line
//     names the rods kept.
//  3. "z19b": smelt("acacia_log", 2) unnamed with 13 acacia logs, 3 sticks, 4 rods (19i's z19b-s2 case) in the End run:
//     2 acacia logs burnt and the 4 rods kept on both arms (19i's keepRods holds the unnamed choice).
// SMELTRODS19I2_ARM=line runs with endRunRods off (19i's knobs on, as main has them). SMELTRODS19I2_REPS (default 3)
// repetitions of each case; SMELTRODS19I2 names the cases (a comma list; all by default).
// Run with: npx tsx tools/coordinator/lockrun.ts 2 "19i2 smelt rods" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/smeltRods19i2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { isEndRun, setEndRun } from "./bowLock";
import { smelt, smeltFuelKnobs } from "./crafting";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers } from "./testing/helpers";

const ONLY = (process.env.SMELTRODS19I2 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LINE = (process.env.SMELTRODS19I2_ARM ?? "fix").trim() === "line";
const REPS = Math.max(1, Number(process.env.SMELTRODS19I2_REPS ?? 3) || 3);
const ARM = LINE ? "line" : "fix";
const KEPT = /the blaze rods are kept for the eyes of ender in this run for the dragon/;

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context();
const count = (name: string): number => inventoryCount(arena.bot, name);

before(async () => {
  smeltFuelKnobs.endRunRods = !LINE;
  arena = await openArena("SmeltRods2Bot");
  setEndRun(arena.bot, true);
});

after(async () => {
  smeltFuelKnobs.endRunRods = true;
  if (arena) setEndRun(arena.bot, false);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  assert.equal(isEndRun(arena.bot), true, "the End run");
});

async function kit(items: Array<[string, number]>): Promise<void> {
  for (const [item, n] of items) await h.give(item, n);
}

/** The furnaces standing within 6 of the bot (one the smelt set down and left would show here). */
function furnacesNear(): number {
  const id = arena.bot.registry.blocksByName.furnace.id;
  return arena.bot.findBlocks({ matching: id, maxDistance: 6, count: 8 }).length;
}

describe(`19i2: in the End run mc.smelt never burns a blaze rod, named or not (${ARM} arm)`, () => {
  for (let rep = 1; rep <= REPS; rep++) {
    if (want("named")) {
      test(`named: smelt("raw_iron", 2, { fuel: "blaze_rod" }) with 5 oak logs and 2 rods, rep ${rep}`, { timeout: 120_000 }, async (t) => {
        await kit([["raw_iron", 2], ["oak_log", 5], ["blaze_rod", 2], ["furnace", 1], ["stone_pickaxe", 1]]);
        const t0 = Date.now();
        let outcome: string;
        let fuelUsed: unknown = null;
        try {
          const r = await smelt(ctx(), "raw_iron", 2, { fuel: "blaze_rod" });
          outcome = `smelted ${JSON.stringify(r.smelted)}`;
          fuelUsed = r.fuelUsed;
        } catch (error) {
          if (!(error instanceof ActionError)) throw error;
          outcome = `${error.code}: ${error.message}`;
        }
        const seen = { arm: ARM, seconds: (Date.now() - t0) / 1000, outcome, fuelUsed, rods: count("blaze_rod"), rawIron: count("raw_iron"), ingots: count("iron_ingot"), logs: count("oak_log"), furnace: count("furnace"), furnacesNear: furnacesNear() };
        t.diagnostic(JSON.stringify(seen));
        assert.equal(count("oak_log"), 5, "the logs are not touched on either arm");
        assert.equal(count("furnace"), 1, "the carried furnace still carried");
        assert.equal(furnacesNear(), 0, "no furnace left standing");
        if (LINE) {
          assert.deepEqual(fuelUsed, { name: "blaze_rod", count: 1 }, "the line: the named rod burns");
          assert.equal(count("blaze_rod"), 1);
          assert.equal(count("iron_ingot"), 2);
        } else {
          assert.match(outcome, /^missing_item: blaze_rod is never fuel: /);
          assert.match(outcome, KEPT);
          assert.equal(count("blaze_rod"), 2, "both rods kept");
          assert.equal(count("raw_iron"), 2, "nothing smelted");
        }
      });
    }
    if (want("rodsOnly")) {
      test(`rodsOnly: smelt("raw_iron", 2) with only 2 rods to burn, rep ${rep}`, { timeout: 60_000 }, async (t) => {
        await kit([["raw_iron", 2], ["blaze_rod", 2], ["furnace", 1], ["stone_pickaxe", 1]]);
        let outcome = "";
        try {
          const r = await smelt(ctx(), "raw_iron", 2);
          outcome = `smelted ${JSON.stringify(r.smelted)} with ${JSON.stringify(r.fuelUsed)}`;
        } catch (error) {
          if (!(error instanceof ActionError)) throw error;
          outcome = `${error.code}: ${error.message}`;
        }
        t.diagnostic(JSON.stringify({ arm: ARM, outcome, rods: count("blaze_rod"), rawIron: count("raw_iron") }));
        assert.equal(count("blaze_rod"), 2, "19i keeps the rods from the unnamed choice on both arms");
        assert.match(outcome, /^missing_item: no fuel for 2 item\(s\): carry coal, charcoal, planks or logs/);
        if (LINE) assert.doesNotMatch(outcome, KEPT, "the line: 19i's words");
        else assert.match(outcome, KEPT, "the fix: the rods named kept");
      });
    }
    if (want("z19b")) {
      test(`z19b-s2 in the End run: smelt("acacia_log", 2) with 13 acacia logs, 3 sticks and 4 rods, rep ${rep}`, { timeout: 120_000 }, async (t) => {
        await kit([["acacia_log", 13], ["stick", 3], ["blaze_rod", 4], ["cobblestone", 12], ["furnace", 1], ["stone_pickaxe", 1]]);
        const t0 = Date.now();
        const r = await smelt(ctx(), "acacia_log", 2);
        t.diagnostic(JSON.stringify({ arm: ARM, seconds: (Date.now() - t0) / 1000, fuelUsed: r.fuelUsed, smelted: r.smelted, rods: count("blaze_rod"), logs: count("acacia_log"), furnace: r.furnace }));
        assert.deepEqual(r.smelted, { charcoal: 2 });
        assert.deepEqual(r.fuelUsed, { name: "acacia_log", count: 2 });
        assert.equal(count("blaze_rod"), 4, "every rod kept");
        assert.equal(count("acacia_log"), 9);
        assert.equal(count("furnace"), 1, "the carried furnace taken back");
      });
    }
  }
});
