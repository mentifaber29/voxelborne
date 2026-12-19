// Round 19i on the server (docs/phases/19i.md): mc.smelt never burns a blaze rod unless the program names it (the owner's
// word, 2026-12-04). The line's chooseFuel took the fuel of the fewest units, so a rod (12 items) went before the logs:
// z19b-s2 at 369.8 min, smelt("acacia_log", 2) burnt a rod (4 to 3) with 13 acacia logs carried; z19d-s5 at 434.2 min,
// smelt("raw_iron", 18) burnt a rod (7 to 6) with 21 dark oak logs carried. Both smelted in the carried furnace, set down
// on open ground (no furnace near) and taken back.
//
// The place plays no part: the fuel is chosen from the inventory before any furnace is looked for. The arena's floor and
// the carried furnace give the cases' path (set down, smelt, take back). The fuel-bearing part of the traces' inventories:
//  1. "z19d": smelt("raw_iron", 18) with 18 raw iron, 21 dark oak logs, 1 coal, 1 stick, 7 rods, the furnace and an iron
//     pickaxe (the brief's 18 with the coal still carried; at the run's smelt the body had cooked 7 with the coal).
//     Fix: 12 logs burnt, the 7 rods kept. Line: 2 rods burnt.
//  2. "z19b": smelt("acacia_log", 2) with 13 acacia logs, 3 sticks, 4 rods, 12 cobblestone, the furnace and a stone
//     pickaxe. Fix: 2 more acacia logs burnt (inputAsFuel), the 4 rods kept. Line: 1 rod burnt.
//  3. "named": smelt("raw_iron", 2, { fuel: "blaze_rod" }) with 5 oak logs and 2 rods: the named rod burns on both arms.
// SMELTRODS19I_ARM=line runs with smeltFuelKnobs off and asserts the line's rods burnt; fix (the default) asserts them kept.
// SMELTRODS19I_REPS (default 3) repetitions of each case; SMELTRODS19I names the cases (a comma list; all by default).
// Run with: npx tsx tools/coordinator/lockrun.ts 2 "19i smelt rods" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/smeltRods19i.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { smelt, smeltFuelKnobs } from "./crafting";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers } from "./testing/helpers";

const ONLY = (process.env.SMELTRODS19I ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LINE = (process.env.SMELTRODS19I_ARM ?? "fix").trim() === "line";
const REPS = Math.max(1, Number(process.env.SMELTRODS19I_REPS ?? 3) || 3);

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context();
const count = (name: string): number => inventoryCount(arena.bot, name);

before(async () => {
  smeltFuelKnobs.keepRods = !LINE;
  smeltFuelKnobs.inputAsFuel = !LINE;
  arena = await openArena("SmeltRodsBot");
});

after(async () => {
  smeltFuelKnobs.keepRods = true;
  smeltFuelKnobs.inputAsFuel = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

async function kit(items: Array<[string, number]>): Promise<void> {
  for (const [item, n] of items) await h.give(item, n);
}

describe(`19i: mc.smelt keeps the blaze rods (${LINE ? "line" : "fix"} arm)`, () => {
  for (let rep = 1; rep <= REPS; rep++) {
    if (want("z19d")) {
      test(`z19d-s5: smelt("raw_iron", 18) with 21 dark oak logs, 1 coal and 7 rods, rep ${rep}`, { timeout: 300_000 }, async (t) => {
        await kit([["raw_iron", 18], ["dark_oak_log", 21], ["coal", 1], ["stick", 1], ["blaze_rod", 7], ["furnace", 1], ["iron_pickaxe", 1]]);
        const t0 = Date.now();
        const r = await smelt(ctx(), "raw_iron", 18);
        const seen = { arm: LINE ? "line" : "fix", seconds: (Date.now() - t0) / 1000, fuelUsed: r.fuelUsed, smelted: r.smelted, rods: count("blaze_rod"), logs: count("dark_oak_log"), coal: count("coal"), furnace: r.furnace };
        t.diagnostic(JSON.stringify(seen));
        assert.deepEqual(r.smelted, { iron_ingot: 18 });
        assert.equal(count("furnace"), 1, "the carried furnace taken back");
        if (LINE) {
          assert.deepEqual(r.fuelUsed, { name: "blaze_rod", count: 2 }, "the line: two rods");
          assert.equal(count("blaze_rod"), 5);
          assert.equal(count("dark_oak_log"), 21);
        } else {
          assert.deepEqual(r.fuelUsed, { name: "dark_oak_log", count: 12 });
          assert.equal(count("blaze_rod"), 7, "every rod kept");
          assert.equal(count("dark_oak_log"), 9);
          assert.equal(count("coal"), 1, "the one coal is short of 18 and stays");
        }
      });
    }
    if (want("z19b")) {
      test(`z19b-s2: smelt("acacia_log", 2) with 13 acacia logs, 3 sticks and 4 rods, rep ${rep}`, { timeout: 120_000 }, async (t) => {
        await kit([["acacia_log", 13], ["stick", 3], ["blaze_rod", 4], ["cobblestone", 12], ["furnace", 1], ["stone_pickaxe", 1]]);
        const t0 = Date.now();
        const r = await smelt(ctx(), "acacia_log", 2);
        const seen = { arm: LINE ? "line" : "fix", seconds: (Date.now() - t0) / 1000, fuelUsed: r.fuelUsed, smelted: r.smelted, rods: count("blaze_rod"), logs: count("acacia_log"), sticks: count("stick"), furnace: r.furnace };
        t.diagnostic(JSON.stringify(seen));
        assert.deepEqual(r.smelted, { charcoal: 2 });
        assert.equal(count("furnace"), 1, "the carried furnace taken back");
        if (LINE) {
          assert.deepEqual(r.fuelUsed, { name: "blaze_rod", count: 1 }, "the line: a rod");
          assert.equal(count("blaze_rod"), 3);
          assert.equal(count("acacia_log"), 11);
        } else {
          assert.deepEqual(r.fuelUsed, { name: "acacia_log", count: 2 });
          assert.equal(count("blaze_rod"), 4, "every rod kept");
          assert.equal(count("acacia_log"), 9, "2 smelted, 2 burnt");
        }
        assert.equal(count("stick"), 3);
      });
    }
  }
  if (want("named")) {
    test('a rod the program names still burns: smelt("raw_iron", 2, { fuel: "blaze_rod" }) with 5 oak logs carried', { timeout: 90_000 }, async (t) => {
      await kit([["raw_iron", 2], ["oak_log", 5], ["blaze_rod", 2], ["furnace", 1], ["stone_pickaxe", 1]]);
      const r = await smelt(ctx(), "raw_iron", 2, { fuel: "blaze_rod" });
      t.diagnostic(JSON.stringify({ arm: LINE ? "line" : "fix", fuelUsed: r.fuelUsed, rods: count("blaze_rod"), logs: count("oak_log") }));
      assert.deepEqual(r.smelted, { iron_ingot: 2 });
      assert.deepEqual(r.fuelUsed, { name: "blaze_rod", count: 1 });
      assert.equal(count("blaze_rod"), 1);
      assert.equal(count("oak_log"), 5);
    });
  }
});
