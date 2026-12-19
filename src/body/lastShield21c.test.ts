// 21c (docs/phases/21c.md): the last shield made again before it breaks (lastShield.ts, earlyGear.ts shieldPlan), on z21g's kit.
import assert from "node:assert/strict";
import { test } from "node:test";
import { earlyGearPlan, ironBeforeShield, shieldPlan, type GearView } from "./earlyGear";
import { SHIELD_USES, lastShieldKnobs, lastShieldWorn, shieldIronKnobs } from "./lastShield";

const WORN = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const uses = (n: number): number => n / SHIELD_USES;

/** z21g (snap-4cf14b9f) at 238.3 min, the Nether's warped forest: the shield in the off hand at 111 of 336 since 238.20 (the state record, carried). */
const Z21G_238: Record<string, number> = {
  coal: 6, oak_log: 7, birch_door: 3, raw_iron: 15, gold_nugget: 8, feather: 16, cooked_porkchop: 10, water_bucket: 1, cooked_beef: 23, raw_gold: 1,
  iron_helmet: 1, oak_boat: 2, flint: 16, arrow: 7, iron_pickaxe: 1, iron_ingot: 2, oak_planks: 2, cobbled_deepslate: 8, ender_pearl: 13, furnace: 1,
  warped_roots: 3, stick: 2, stone_pickaxe: 1, cooked_chicken: 3, crafting_table: 1, warped_nylium: 7, stone_sword: 1, cooked_mutton: 13, netherrack: 120,
  iron_sword: 1
};
/** z21g at 313.1 min, by the fortress's blaze spawner: the shield at 31 of 336 ("31/336 ALMOST BROKEN" in the model's result), 1 iron ingot. */
const Z21G_313: Record<string, number> = {
  coal: 5, oak_log: 5, birch_door: 3, raw_iron: 10, gold_nugget: 8, stick: 2, feather: 16, water_bucket: 1, raw_gold: 1, iron_helmet: 1, magma_cream: 1,
  flint: 16, iron_ingot: 1, arrow: 8, oak_boat: 2, crafting_table: 1, bone: 4, ender_pearl: 13, soul_sand: 40, cooked_beef: 13, soul_soil: 13,
  iron_pickaxe: 1, cooked_porkchop: 9, blaze_rod: 7, iron_sword: 1, netherrack: 1, stone_pickaxe: 1
};
/** z21g at 259.8 min: its iron pickaxe gone (259.72), 2 iron ingots, a stone pickaxe made of the blackstone. */
const Z21G_259: Record<string, number> = { ...Z21G_238, iron_pickaxe: 0, iron_ingot: 2, oak_log: 6, oak_planks: 2 };

const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({
  worn: { ...WORN },
  offHand: "shield",
  carried,
  tableNear: false,
  free: 4,
  dimension: "the_nether",
  ...more
});

test("21c lastShieldWorn: one shield worn under the mark (a third), none with two, none above it, none with the knob off", () => {
  assert.equal(lastShieldWorn([uses(111)]), uses(111));
  assert.equal(lastShieldWorn([uses(31)]), uses(31));
  assert.equal(lastShieldWorn([uses(112)]), null);
  assert.equal(lastShieldWorn([uses(31), 1]), null);
  assert.equal(lastShieldWorn([uses(31), uses(31)]), null);
  assert.equal(lastShieldWorn([]), null);
  assert.equal(lastShieldWorn(undefined), null);
  assert.equal(lastShieldWorn([uses(31)], { on: false, mark: 1 / 3 }), null);
  assert.equal(lastShieldWorn([0.4], { on: true, mark: 0.5 }), 0.4);
});

test("21c z21g at 238.3 min: the last shield at 111 of 336, 2 iron ingots and an iron pickaxe: a new one of an oak log's planks", () => {
  const { plan, why } = shieldPlan(view(Z21G_238, { shieldsLeft: [uses(111)] }));
  assert.ok(plan, why);
  assert.equal(plan.kind, "oak");
  assert.deepEqual(plan.planksFrom, { log: "oak_log", planks: "oak_planks", count: 4 });
  assert.deepEqual(plan.renew, { left: uses(111) });
  assert.match(why, /^the last shield 33 % left \(111 of 336 uses\), 2 iron ingots carried$/);
  // The line (the knob off): "a shield carried", nothing made.
  lastShieldKnobs.on = false;
  try {
    assert.deepEqual(shieldPlan(view(Z21G_238, { shieldsLeft: [uses(111)] })), { plan: null, why: "a shield carried" });
  } finally {
    lastShieldKnobs.on = true;
  }
});

test("21c z21g at 313.1 min: 31 of 336 and the last iron ingot: made (the reserve's ingots hold back only a spare pickaxe)", () => {
  const { plan, why } = shieldPlan(view(Z21G_313, { shieldsLeft: [uses(31)] }));
  assert.ok(plan, why);
  assert.equal(plan.iron, 1);
  assert.match(why, /^the last shield 9 % left \(31 of 336 uses\), 1 iron ingot carried$/);
  // The whole moment: the shield alone in the first tier, the words of the reaction.
  const whole = earlyGearPlan(view(Z21G_313, { shieldsLeft: [uses(31)] }));
  assert.ok(whole.plan, whole.why);
  assert.deepEqual(whole.plan.shield?.renew, { left: uses(31) });
  assert.deepEqual(whole.plan.wear, []);
  assert.match(whole.why, /^the last shield 9 % left \(31 of 336 uses\), 1 iron ingot carried: a new shield made of 1 iron ingot and 6 oak_planks before it breaks, into the off hand \(the worn one carried as the spare\)$/);
});

test("21c two shields (the worn one and a spare), or one above the mark: none made", () => {
  assert.deepEqual(shieldPlan(view({ ...Z21G_313, shield: 1 }, { shieldsLeft: [uses(31), 1] })), { plan: null, why: "a shield carried" });
  assert.deepEqual(shieldPlan(view(Z21G_313, { shieldsLeft: [0.5] })), { plan: null, why: "a shield carried" });
  // No shares read (an older view): as the line.
  assert.deepEqual(shieldPlan(view(Z21G_313)), { plan: null, why: "a shield carried" });
  // The one shield carried with the off hand empty: its replacement too (the wear step puts the worn one on first).
  assert.ok(shieldPlan(view({ ...Z21G_313, shield: 1 }, { offHand: null, shieldsLeft: [uses(31)] })).plan);
});

test("21c missing iron, planks or a table: none made, the words say why", () => {
  const short = (carried: Record<string, number>, more: Partial<GearView> = {}) => shieldPlan(view(carried, { shieldsLeft: [uses(31)], ...more }));
  assert.deepEqual(short({ ...Z21G_313, iron_ingot: 0 }), { plan: null, why: "the last shield 9 % left (31 of 336 uses), no iron ingot" });
  // No wood at all (the table carried): none.
  const noWood = short({ ...Z21G_313, oak_log: 0, stick: 0 });
  assert.equal(noWood.plan, null);
  assert.match(noWood.why, /no 6 planks/);
  // 5 planks and no log: none.
  assert.equal(short({ ...Z21G_313, oak_log: 0, oak_planks: 5 }).plan, null);
  // No table carried nor near, and the wood only for the shield (2 logs: 8 planks, 2 left): none; a third log makes the table too.
  assert.equal(short({ ...Z21G_313, crafting_table: 0, oak_log: 2 }).plan, null);
  assert.ok(short({ ...Z21G_313, crafting_table: 0, oak_log: 3 }).plan);
  // A table near: made with no table carried.
  assert.ok(short({ ...Z21G_313, crafting_table: 0, oak_log: 2 }, { tableNear: true }).plan);
});

test("21c the iron budget's order before a shield: the iron pickaxe's 3 with none of iron (z21g 259.8 min), 16i's sword's 2 with no usable sword", (t) => {
  // 29d (docs/phases/29d.md, the owner's word of 2026-12-13): the iron pickaxe holds the last shield's ingot back no more; 21c's
  // order is the line's (shieldIronKnobs.first off), pinned here as it was; 29d's own in lastShield29d.test.ts.
  shieldIronKnobs.first = false;
  t.after(() => {
    shieldIronKnobs.first = true;
  });
  // z21g from 259.72 to 265.4: no iron pickaxe, 2 ingots: kept for it.
  const at259 = shieldPlan(view(Z21G_259, { shieldsLeft: [uses(97)] }));
  assert.equal(at259.plan, null);
  assert.equal(at259.why, "the last shield 29 % left (97 of 336 uses), 2 iron ingots kept for the iron_pickaxe (3)");
  assert.ok(shieldPlan(view({ ...Z21G_259, iron_ingot: 4 }, { shieldsLeft: [uses(97)] })).plan);
  assert.match(shieldPlan(view({ ...Z21G_259, iron_ingot: 4 }, { shieldsLeft: [uses(97)] })).why, /4 iron ingots carried \(3 kept for the iron_pickaxe \(3\)\)$/);
  // No usable sword (a golden one), an iron pickaxe: the sword's 2 first.
  const golden = { ...Z21G_313, iron_sword: 0, golden_sword: 1, iron_ingot: 2 };
  assert.equal(shieldPlan(view(golden, { shieldsLeft: [uses(31)] })).why, "the last shield 9 % left (31 of 336 uses), 2 iron ingots kept for the iron_sword (2)");
  assert.ok(shieldPlan(view({ ...golden, iron_ingot: 3 }, { shieldsLeft: [uses(31)] })).plan);
  // Neither: 5 kept, 6 make it.
  const neither = { ...golden, iron_pickaxe: 0, stone_pickaxe: 1 };
  assert.deepEqual(ironBeforeShield(neither), { ingots: 5, words: "the iron_sword (2) and the iron_pickaxe (3)" });
  assert.equal(shieldPlan(view({ ...neither, iron_ingot: 5 }, { shieldsLeft: [uses(31)] })).plan, null);
  assert.ok(shieldPlan(view({ ...neither, iron_ingot: 6 }, { shieldsLeft: [uses(31)] })).plan);
  // Both there: nothing before the shield.
  assert.deepEqual(ironBeforeShield(Z21G_313), { ingots: 0, words: "" });
});

test("21c the first shield (none at all) keeps 7f's rule unchanged", () => {
  const none = { ...Z21G_259, iron_ingot: 2 };
  assert.equal(shieldPlan(view(none, { offHand: null })).why, "2 iron ingots kept for the iron pickaxe (3)");
  assert.equal(shieldPlan(view({ ...Z21G_313 }, { offHand: null })).why, "1 iron ingot and an iron pickaxe carried");
});
