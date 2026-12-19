// Round 19i (docs/phases/19i.md): mc.smelt never burns a blaze rod unless the program names it (the owner's word,
// 2026-12-04). The line's chooseFuel took the fuel of the fewest units, so a rod (12 items) went before the logs:
// z19b-s2 at 369.8 min (smelt("acacia_log", 2), rods 4 to 3) and z19d-s5 at 434.2 min (smelt("raw_iron", 18), rods 7 to
// 6). The inventories below are the traces' state records just before each smelt. The server test is smeltRods19i.itest.ts.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cookFuel, cookFuelValue } from "./cook";
import { smeltFuel, smeltFuelKnobs } from "./crafting";
import { ActionError } from "./errors";
import { tableKitKnobs } from "./tableKit";

// 19g4 (tableKit.ts spend): with no crafting table carried the wood burns only beyond the table's 4 planks' worth; that rule is
// tableKit19g4.test.ts's. Here the fuel rule alone, as on a bot that carries a table (the runs' kits below carry one).
tableKitKnobs.spend = false;

/** z19b-s2 at 369.36 min, before smelt("acacia_log", 2): 13 acacia logs, 3 sticks, 4 rods, no coal, no planks. */
const Z19B = { iron_helmet: 1, iron_chestplate: 3, iron_leggings: 2, iron_boots: 1, golden_helmet: 1, acacia_boat: 1, acacia_door: 3, bow: 1, smoker: 1, acacia_log: 13, iron_pickaxe: 1, blaze_rod: 4, spider_eye: 1, iron_ingot: 10, brown_wool: 1, wheat_seeds: 2, stick: 3, raw_iron: 9, shield: 2, string: 6, arrow: 32, water_bucket: 1, ender_pearl: 4, bone: 5, rotten_flesh: 6, flint: 2, furnace: 1, cobblestone: 12, stone_pickaxe: 2, crafting_table: 1, iron_sword: 1, cooked_porkchop: 9 };
/** z19d-s5 at 432.22 min, before smelt("raw_iron", 18) (11 smelted: the body had cooked 7 with the 1 coal): 21 dark oak logs, 1 stick, 7 rods. */
const Z19D = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, dark_oak_log: 21, iron_sword: 1, shield: 3, raw_copper: 4, stick: 1, raw_iron: 11, dark_oak_boat: 2, iron_ingot: 3, cobblestone: 57, stone_pickaxe: 1, arrow: 25, blaze_rod: 7, string: 4, feather: 8, dark_oak_door: 2, cooked_porkchop: 3, glow_berries: 1, netherrack: 1, golden_helmet: 1, bow: 1, ender_pearl: 4, cooked_beef: 6, crafting_table: 1, iron_pickaxe: 1, diamond_sword: 1, water_bucket: 1, dirt: 3, cooked_mutton: 5, smoker: 2 };

const lineKnobs = (): void => {
  smeltFuelKnobs.keepRods = false;
  smeltFuelKnobs.inputAsFuel = false;
};
afterEach(() => {
  smeltFuelKnobs.keepRods = true;
  smeltFuelKnobs.inputAsFuel = true;
});

const missing = (fn: () => unknown, words: RegExp): void =>
  assert.throws(fn, (e: unknown) => e instanceof ActionError && e.code === "missing_item" && words.test(e.message), String(words));

test("19i z19b-s2: smelt('acacia_log', 2) burns 2 of the acacia logs, not a rod; the line burnt a rod", () => {
  assert.deepEqual(smeltFuel(Z19B, 2, "acacia_log"), { name: "acacia_log", count: 2 });
  lineKnobs();
  assert.deepEqual(smeltFuel(Z19B, 2, "acacia_log"), { name: "blaze_rod", count: 1 }, "the line: the rod, the input no fuel for itself");
});

test("19i z19d-s5: smelt('raw_iron', 11) burns 8 dark oak logs, not a rod; the line burnt a rod", () => {
  assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron"), { name: "dark_oak_log", count: 8 });
  lineKnobs();
  assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron"), { name: "blaze_rod", count: 1 });
});

test("19i the brief's z19d case: 18 raw iron with 21 logs, 1 coal and 7 rods: 12 logs (the coal short); the line 2 rods", () => {
  const inv = { ...Z19D, raw_iron: 18, coal: 1 };
  assert.deepEqual(smeltFuel(inv, 18, "raw_iron"), { name: "dark_oak_log", count: 12 });
  lineKnobs();
  assert.deepEqual(smeltFuel(inv, 18, "raw_iron"), { name: "blaze_rod", count: 2 });
});

test("19i coal still goes first when it covers the smelt; a rod named by the program still burns", () => {
  assert.deepEqual(smeltFuel({ ...Z19D, coal: 2 }, 11, "raw_iron"), { name: "coal", count: 2 });
  assert.deepEqual(smeltFuel(Z19D, 11, "raw_iron", "blaze_rod"), { name: "blaze_rod", count: 1 });
  assert.deepEqual(smeltFuel(Z19D, 18, "raw_iron", "blaze_rod"), { name: "blaze_rod", count: 2 });
  missing(() => smeltFuel({ raw_iron: 30, blaze_rod: 2 }, 30, "raw_iron", "blaze_rod"), /^need 3 blaze_rod as fuel, have 2$/);
});

test("19i only rods carried: no fuel (the line burnt them); the words unchanged", () => {
  missing(() => smeltFuel({ raw_iron: 4, blaze_rod: 7 }, 4, "raw_iron"), /^no fuel for 4 item\(s\): carry coal, charcoal, planks or logs$/);
  lineKnobs();
  assert.deepEqual(smeltFuel({ raw_iron: 4, blaze_rod: 7 }, 4, "raw_iron"), { name: "blaze_rod", count: 1 });
});

test("19i a log burns itself only beyond what is smelted; coal before it when it covers the smelt", () => {
  missing(() => smeltFuel({ oak_log: 3 }, 2, "oak_log"), /^no fuel/);
  assert.deepEqual(smeltFuel({ oak_log: 4 }, 2, "oak_log"), { name: "oak_log", count: 2 });
  assert.deepEqual(smeltFuel({ oak_log: 4, coal: 1 }, 2, "oak_log"), { name: "coal", count: 1 });
  missing(() => smeltFuel({ oak_log: 3 }, 2, "oak_log", "oak_log"), /^need 2 oak_log as fuel, have 1 beyond the 2 smelted$/);
  lineKnobs();
  missing(() => smeltFuel({ oak_log: 30 }, 2, "oak_log"), /^no fuel/);
  missing(() => smeltFuel({ oak_log: 30 }, 2, "oak_log", "oak_log"), /^need 2 oak_log as fuel, have 30$/);
});

test("19i blaze powder is no fuel for the smelt nor for the body's cooking; the body's cooking never takes a rod (6c)", () => {
  missing(() => smeltFuel({ raw_iron: 2, blaze_powder: 10 }, 2, "raw_iron"), /^no fuel/);
  missing(() => smeltFuel({ raw_iron: 2, blaze_powder: 10 }, 2, "raw_iron", "blaze_powder"), /^blaze_powder is not a known fuel$/);
  assert.equal(cookFuelValue("blaze_rod"), 0);
  assert.equal(cookFuelValue("blaze_powder"), 0);
  assert.equal(cookFuel({ blaze_rod: 7, blaze_powder: 4 }, 8), null);
  assert.equal(cookFuel({ blaze_rod: 7, coal: 1 }, 8)?.name, "coal");
});
