// Round 19i2 (docs/phases/19i2.md), a follow-up of 19i: in the End run a blaze rod is never fuel, named by the model too.
// The owner's word (2026-12-04, translated): "in the End run, block blaze rods as fuel completely, for the model
// too". 19i made mc.smelt never burn a rod unless the program names it ({ fuel: "blaze_rod" }); in the End run
// (bowLock.ts isEndRun, set from the dragon goal) smeltFuelKnobs.endRunRods refuses the named rod as well, with the words
// why, and the no-fuel line names the rods kept. Outside the End run 19i's rule stays. The inventories are 19i's: the
// z19b-s2 and z19d-s5 state records before the smelts that burnt a rod. The server test is smeltRods19i2.itest.ts.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { setEndRun } from "./bowLock";
import { cookFuel } from "./cook";
import { smelt, smeltFuel, smeltFuelKnobs } from "./crafting";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { tableKitKnobs } from "./tableKit";

// 19g4 (tableKit.ts spend): with no crafting table carried the wood burns only beyond the table's 4 planks' worth; that rule is
// tableKit19g4.test.ts's. Here the fuel rule alone, as on a bot that carries a table (the runs' kits below carry one).
tableKitKnobs.spend = false;

/** z19b-s2 at 369.36 min (19i's test): 13 acacia logs, 3 sticks, 4 rods, no coal, no planks. */
const Z19B = { iron_helmet: 1, iron_chestplate: 3, iron_leggings: 2, iron_boots: 1, golden_helmet: 1, acacia_boat: 1, acacia_door: 3, bow: 1, smoker: 1, acacia_log: 13, iron_pickaxe: 1, blaze_rod: 4, spider_eye: 1, iron_ingot: 10, brown_wool: 1, wheat_seeds: 2, stick: 3, raw_iron: 9, shield: 2, string: 6, arrow: 32, water_bucket: 1, ender_pearl: 4, bone: 5, rotten_flesh: 6, flint: 2, furnace: 1, cobblestone: 12, stone_pickaxe: 2, crafting_table: 1, iron_sword: 1, cooked_porkchop: 9 };
/** z19d-s5 at 432.22 min (19i's test): 21 dark oak logs, 1 stick, 7 rods, 11 raw iron. */
const Z19D = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, dark_oak_log: 21, iron_sword: 1, shield: 3, raw_copper: 4, stick: 1, raw_iron: 11, dark_oak_boat: 2, iron_ingot: 3, cobblestone: 57, stone_pickaxe: 1, arrow: 25, blaze_rod: 7, string: 4, feather: 8, dark_oak_door: 2, cooked_porkchop: 3, glow_berries: 1, netherrack: 1, golden_helmet: 1, bow: 1, ender_pearl: 4, cooked_beef: 6, crafting_table: 1, iron_pickaxe: 1, diamond_sword: 1, water_bucket: 1, dirt: 3, cooked_mutton: 5, smoker: 2 };

const END_RUN = true;
const KEPT = /the blaze rods are kept for the eyes of ender in this run for the dragon/;

afterEach(() => {
  smeltFuelKnobs.keepRods = true;
  smeltFuelKnobs.inputAsFuel = true;
  smeltFuelKnobs.endRunRods = true;
});

const missing = (fn: () => unknown, words: RegExp): void =>
  assert.throws(fn, (e: unknown) => e instanceof ActionError && e.code === "missing_item" && words.test(e.message), String(words));

test("19i2 the End run: a rod the program names is refused, with the words why; the line (endRunRods off) burnt it", () => {
  missing(() => smeltFuel(Z19D, 11, "raw_iron", "blaze_rod", END_RUN), /^blaze_rod is never fuel: the blaze rods are kept for the eyes of ender in this run for the dragon; smelt with coal, charcoal, planks or logs$/);
  missing(() => smeltFuel({ raw_iron: 2, blaze_rod: 2, coal: 5 }, 2, "raw_iron", "blaze_rod", END_RUN), KEPT);
  // Refused whatever the count carried: too few rods says the same, not "need N blaze_rod as fuel".
  missing(() => smeltFuel({ raw_iron: 30, blaze_rod: 2 }, 30, "raw_iron", "blaze_rod", END_RUN), KEPT);
  smeltFuelKnobs.endRunRods = false;
  assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron", "blaze_rod", END_RUN), { name: "blaze_rod", count: 1 }, "the line: 19i's named rod burns");
  assert.deepEqual(smeltFuel(Z19D, 18, "raw_iron", "blaze_rod", END_RUN), { name: "blaze_rod", count: 2 });
});

test("19i2 the End run: an unnamed smelt never picks a rod, even with 19i's keepRods off", () => {
  assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron", undefined, END_RUN), { name: "dark_oak_log", count: 8 });
  assert.deepEqual(smeltFuel(Z19B, 2, "acacia_log", undefined, END_RUN), { name: "acacia_log", count: 2 });
  smeltFuelKnobs.keepRods = false;
  smeltFuelKnobs.inputAsFuel = false;
  assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron", undefined, END_RUN), { name: "dark_oak_log", count: 8 }, "endRunRods holds without keepRods");
  missing(() => smeltFuel(Z19B, 2, "acacia_log", undefined, END_RUN), KEPT);
  smeltFuelKnobs.endRunRods = false;
  assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron", undefined, END_RUN), { name: "blaze_rod", count: 1 }, "all knobs off: the rod of the fewest units");
});

test("19i2 the End run: only rods carried, the no-fuel line names them kept (19i's open point 2)", () => {
  missing(() => smeltFuel({ raw_iron: 4, blaze_rod: 7 }, 4, "raw_iron", undefined, END_RUN), /^no fuel for 4 item\(s\): carry coal, charcoal, planks or logs \(the blaze rods are kept for the eyes of ender in this run for the dragon\)$/);
  // No rods carried: 19i's words, word for word.
  missing(() => smeltFuel({ raw_iron: 4 }, 4, "raw_iron", undefined, END_RUN), /^no fuel for 4 item\(s\): carry coal, charcoal, planks or logs$/);
  smeltFuelKnobs.endRunRods = false;
  missing(() => smeltFuel({ raw_iron: 4, blaze_rod: 7 }, 4, "raw_iron", undefined, END_RUN), /^no fuel for 4 item\(s\): carry coal, charcoal, planks or logs$/);
});

test("19i2 the End run: other fuels untouched (coal first, a named coal, log or stick, the named fuel short)", () => {
  assert.deepEqual(smeltFuel({ ...Z19D, coal: 2 }, 11, "raw_iron", undefined, END_RUN), { name: "coal", count: 2 });
  assert.deepEqual(smeltFuel({ ...Z19D, coal: 2 }, 11, "raw_iron", "coal", END_RUN), { name: "coal", count: 2 });
  assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron", "dark_oak_log", END_RUN), { name: "dark_oak_log", count: 8 });
  assert.deepEqual(smeltFuel({ raw_iron: 1, stick: 2, blaze_rod: 3 }, 1, "raw_iron", "stick", END_RUN), { name: "stick", count: 2 });
  missing(() => smeltFuel({ raw_iron: 30, coal: 2, blaze_rod: 7 }, 30, "raw_iron", "coal", END_RUN), /^need 4 coal as fuel, have 2$/);
  missing(() => smeltFuel({ oak_log: 3 }, 2, "oak_log", "oak_log", END_RUN), /^need 2 oak_log as fuel, have 1 beyond the 2 smelted$/);
  missing(() => smeltFuel({ raw_iron: 2, blaze_powder: 10 }, 2, "raw_iron", "blaze_powder", END_RUN), /^blaze_powder is not a known fuel$/);
  // The body's own cooking never took a rod (6c), in any run.
  assert.equal(cookFuel({ blaze_rod: 7 }, 8), null);
});

test("19i2 outside the End run: 19i's rule as it was (a named rod burns, an unnamed smelt keeps them, the words unchanged)", () => {
  for (const endRun of [false, undefined]) {
    assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron", "blaze_rod", endRun), { name: "blaze_rod", count: 1 });
    assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron", undefined, endRun), { name: "dark_oak_log", count: 8 });
    assert.deepEqual(smeltFuel(Z19B, 2, "acacia_log", undefined, endRun), { name: "acacia_log", count: 2 });
    missing(() => smeltFuel({ raw_iron: 4, blaze_rod: 7 }, 4, "raw_iron", undefined, endRun), /^no fuel for 4 item\(s\): carry coal, charcoal, planks or logs$/);
    missing(() => smeltFuel({ raw_iron: 30, blaze_rod: 2 }, 30, "raw_iron", "blaze_rod", endRun), /^need 3 blaze_rod as fuel, have 2$/);
  }
});

/** A bot with only what mc.smelt reads before its fuel choice: the registry's items and the inventory's slots. */
function fakeBot(items: Record<string, number>): Bot {
  const names = ["raw_iron", "blaze_rod", "coal", "oak_log", "furnace"];
  const itemsByName = Object.fromEntries(names.map((name, i) => [name, { id: 100 + i, name, stackSize: 64 }]));
  const slots: Array<{ name: string; count: number } | null> = new Array(5).fill(null);
  for (const [name, count] of Object.entries(items)) slots.push({ name, count });
  return { registry: { itemsByName }, inventory: { slots } } as unknown as Bot;
}

test("19i2 mc.smelt reads the End run from the bot (bowLock.ts isEndRun): the named rod refused before any furnace is looked for", async () => {
  const bot = fakeBot({ raw_iron: 2, blaze_rod: 2, oak_log: 5 });
  const ctx = { bot } as unknown as ActionContext;
  setEndRun(bot, true);
  await assert.rejects(smelt(ctx, "raw_iron", 2, { fuel: "blaze_rod" }), (e: unknown) => e instanceof ActionError && e.code === "missing_item" && KEPT.test(e.message));
  const rodsOnly = fakeBot({ raw_iron: 2, blaze_rod: 2 });
  setEndRun(rodsOnly, true);
  await assert.rejects(smelt({ bot: rodsOnly } as unknown as ActionContext, "raw_iron", 2), (e: unknown) => e instanceof ActionError && /^no fuel for 2 item\(s\)/.test(e.message) && KEPT.test(e.message));
  setEndRun(rodsOnly, false);
  await assert.rejects(smelt({ bot: rodsOnly } as unknown as ActionContext, "raw_iron", 2), (e: unknown) => e instanceof ActionError && /^no fuel for 2 item\(s\): carry coal, charcoal, planks or logs$/.test(e.message));
});
