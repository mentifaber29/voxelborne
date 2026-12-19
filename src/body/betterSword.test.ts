import assert from "node:assert/strict";
import { test } from "node:test";
import { bestSword, kitNeeds, swordAgainAfter, swordPlan } from "./betterSword";
import { junkSurplus } from "./junk";

/** z1m-s1 at 86.15 min (the trace's state record): full iron, 3 shields, an iron pickaxe, a stone sword, 11 iron; no free slot. */
const DEATH: Record<string, number> = {
  iron_helmet: 1,
  iron_chestplate: 1,
  iron_leggings: 1,
  iron_boots: 1,
  spruce_planks: 3,
  coal: 5,
  arrow: 6,
  light_gray_wool: 1,
  spruce_log: 8,
  tipped_arrow: 1,
  stick: 1,
  cobbled_deepslate: 9,
  cooked_porkchop: 8,
  calcite: 6,
  raw_copper: 13,
  clay_ball: 48,
  gravel: 16,
  flint: 14,
  bone: 6,
  rabbit_hide: 2,
  shield: 3,
  wheat_seeds: 1,
  smoker: 1,
  rotten_flesh: 11,
  copper_ingot: 1,
  string: 4,
  cooked_beef: 5,
  iron_ingot: 11,
  amethyst_block: 1,
  leather: 3,
  crafting_table: 1,
  stone_sword: 1,
  iron_pickaxe: 1,
  cooked_rabbit: 2,
  raw_gold: 4,
  torch: 3,
  smooth_basalt: 4,
  cobblestone: 96
};

test("7a: z1m-s1's inventory at its death makes the iron sword, with no free slot (the one stick used up frees its slot)", () => {
  const { plan, why } = swordPlan({ inventory: DEATH, tableNear: false, free: 0 });
  assert.ok(plan, why);
  assert.equal(plan.sword, "iron_sword");
  assert.equal(plan.over, "stone_sword");
  assert.equal(plan.needsSticks, false);
  // The kit still missing: a bucket (3, 12a: one does the cast; it was two, 6) and a flint and steel (1): 7 of the 11 to spare.
  assert.equal(plan.spare, 7);
  assert.deepEqual(kitNeeds(DEATH).words, ["1 bucket (3)", "a flint and steel (1)"]);
});

test("7a: junk_out had nothing to throw out of that full inventory (115 plain blocks of the 128 kept, gravel at its 16)", () => {
  assert.deepEqual(junkSurplus(DEATH), []);
});

test("7a: the kit's needs come first: bare with 30 iron, nothing; the armour and the rest covered, the sword", () => {
  const bare = { stone_sword: 1, iron_ingot: 30, stick: 4, oak_planks: 8, crafting_table: 1 };
  assert.equal(kitNeeds(bare).iron, 24 + 3 + 3 + 1 + 3);
  assert.equal(swordPlan({ inventory: bare, tableNear: false, free: 10 }).plan, null);
  const kitted = { ...bare, iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, water_bucket: 1, bucket: 1, flint_and_steel: 1, iron_pickaxe: 1, iron_ingot: 2 };
  assert.equal(kitNeeds(kitted).iron, 0);
  assert.equal(swordPlan({ inventory: kitted, tableNear: false, free: 10 }).plan?.sword, "iron_sword");
  // One ingot short of a piece: still nothing (the boots' 4 kept, 5 carried: 1 spare).
  const noBoots = { ...kitted, iron_boots: 0, iron_ingot: 5 };
  assert.equal(swordPlan({ inventory: noBoots, tableNear: false, free: 10 }).plan, null);
});

test("7a: an iron sword already, or better: nothing; diamonds beyond a diamond pickaxe's 3 make the diamond sword", () => {
  const kit = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, water_bucket: 1, bucket: 1, flint_and_steel: 1, iron_pickaxe: 1, stick: 2, crafting_table: 1 };
  assert.equal(swordPlan({ inventory: { ...kit, iron_sword: 1, iron_ingot: 20 }, tableNear: false, free: 10 }).plan, null);
  assert.equal(swordPlan({ inventory: { ...kit, iron_sword: 1, diamond: 4 }, tableNear: false, free: 10 }).plan, null);
  assert.equal(swordPlan({ inventory: { ...kit, iron_sword: 1, diamond: 5 }, tableNear: false, free: 10 }).plan?.sword, "diamond_sword");
  // With a diamond pickaxe carried two diamonds do; from a stone sword the diamond one before the iron one.
  const withPick = { ...kit, diamond_pickaxe: 1, stone_sword: 1, diamond: 2, iron_ingot: 9 };
  assert.equal(swordPlan({ inventory: withPick, tableNear: false, free: 10 }).plan?.sword, "diamond_sword");
  assert.equal(swordPlan({ inventory: { ...kit, diamond_sword: 1, diamond: 9, iron_ingot: 9 }, tableNear: false, free: 10 }).plan, null);
});

test("7a: the stick and the table come from what is carried; no wood, no plan; no room, no plan", () => {
  const kit = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, water_bucket: 1, bucket: 1, flint_and_steel: 1, iron_pickaxe: 1, stone_sword: 1, iron_ingot: 4 };
  // No stick, no planks, a log: planks first, then sticks; the table made of the rest of the log's planks.
  const log = swordPlan({ inventory: { ...kit, oak_log: 2 }, tableNear: false, free: 5 }).plan;
  assert.deepEqual(log?.planksFrom, { log: "oak_log", planks: "oak_planks" });
  assert.equal(log?.needsSticks, true);
  // No wood at all and no table: nothing; a table near and a stick carried: the sword.
  assert.equal(swordPlan({ inventory: kit, tableNear: false, free: 5 }).plan, null);
  assert.equal(swordPlan({ inventory: { ...kit, stick: 3 }, tableNear: true, free: 5 }).plan?.sword, "iron_sword");
  // Sticks 3 (none used up) and no free slot: no room; 1 free: the sword.
  assert.equal(swordPlan({ inventory: { ...kit, stick: 3 }, tableNear: true, free: 0 }).plan, null);
  assert.match(swordPlan({ inventory: { ...kit, stick: 3 }, tableNear: true, free: 0 }).why, /no room/);
  assert.equal(swordPlan({ inventory: { ...kit, stick: 3 }, tableNear: true, free: 1 }).plan?.sword, "iron_sword");
  // Two sticks to make (planks carried) with one free slot: the sticks take it, the sword has none.
  assert.equal(swordPlan({ inventory: { ...kit, oak_planks: 8 }, tableNear: true, free: 1 }).plan, null);
});

test("7a: the best sword, and the wait after failures (as an arming's)", () => {
  assert.equal(bestSword({ wooden_sword: 1, stone_sword: 1, golden_sword: 1 }), "stone_sword");
  assert.equal(bestSword({ iron_axe: 1 }), null);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(swordAgainAfter), [0, 30000, 60000, 120000, 240000, 240000, 240000]);
});
