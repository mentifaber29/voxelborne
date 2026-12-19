// Round 16i (docs/phases/16i.md): the owner's word of 2026-12-01 on 16b's open points. The pure decisions: the quiet moments'
// iron sword before the iron pickaxe with no usable sword (ironBudget.ts ironOrder, swordKnobs.first), the weapon after a break
// (combat.ts fightWeapon's pickaxe with no sword carried nor to be made, swordKnobs.nextBest; the owner's "Only in the fight
// under way": chooseWeapon, a new fight's, stays the line's), the break read off the hand, the step back's want, the fight's answer
// at a break and the quiet moment's sword beside an axe (the owner's "Yes, make a sword"). The kits: z15g-s9 at 230.47 and
// z15b-s2 at 216.43 (16b's records).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { chooseWeapon, fightWeapon } from "./combat";
import { gearHaveOf } from "./dayUp";
import { earlyGearPlan, type GearView } from "./earlyGear";
import { ironBudget, ironOrder } from "./ironBudget";
import { PICKAXES_BY_DAMAGE, REARM_CLEAR, atBreak, axeSwordWant, backOffWanted, bestPickaxe, carriesSword, handItemBroke, swordKnobs, usableSword } from "./swordBreak";

function arm<T>(on: boolean, run: () => T): T {
  const was = { ...swordKnobs };
  Object.assign(swordKnobs, { first: on, rearm: on, nextBest: on, axeSword: on });
  try {
    return run();
  } finally {
    Object.assign(swordKnobs, was);
  }
}
const line = <T>(run: () => T): T => arm(false, run);
const fix = <T>(run: () => T): T => arm(true, run);

/** A bot for chooseWeapon and armUp.ts armingPlan: the 36 slots from 9, a crafting table near or none. */
function fakeBot(inv: Record<string, number>, tableNear = false): Bot {
  const slots = [...Array(9).fill(null), ...Object.entries(inv).map(([name, count]) => ({ name, count }))];
  return {
    inventory: { slots, items: () => slots.filter(Boolean) },
    registry: { blocksByName: { crafting_table: { id: 1 } } },
    findBlock: () => (tableNear ? {} : null)
  } as unknown as Bot;
}

const NETHER_WORN = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" } as const;
function view(carried: Record<string, number>, more: Partial<GearView> = {}): GearView {
  return { worn: { ...NETHER_WORN }, offHand: "shield", carried, tableNear: false, free: 6, wornLeft: {}, pickaxes: [], smelting: 0, dimension: "the_nether", inPortal: false, ...more } as GearView;
}
function allOf(v: GearView): Record<string, number> {
  const all = { ...v.carried };
  for (const w of Object.values(v.worn)) if (w) all[w] = (all[w] ?? 0) + 1;
  if (v.offHand) all[v.offHand] = (all[v.offHand] ?? 0) + 1;
  return all;
}

/** z15g-s9 at 230.47 min, its second iron sword just broken (16b's record): 1 shield, a wooden pickaxe, 2 planks and a stick. */
const Z15G_BREAK: Record<string, number> = {
  crimson_planks: 1, crimson_roots: 1, ender_pearl: 4, coal: 6, flint: 2, bone: 1, warped_wart_block: 1, birch_planks: 1, spruce_boat: 2, stick: 1,
  white_wool: 2, oak_door: 3, warped_fungus: 1, gold_ingot: 4, furnace: 18, ender_eye: 10, feather: 11, gravel: 16, warped_roots: 11, flint_and_steel: 1,
  crimson_fungus: 3, water_bucket: 1, warped_nylium: 12, iron_helmet: 1, cooked_beef: 8, nether_brick_fence: 1, netherrack: 136, nether_wart_block: 1,
  wooden_pickaxe: 1, cooked_mutton: 21, crafting_table: 1, blaze_rod: 3
};
/** z15b-s2 at 216.43 min, its second iron sword just broken: 3 shields, a stone pickaxe, 1 ingot. */
const Z15B_BREAK: Record<string, number> = {
  iron_ingot: 1, ender_pearl: 16, water_bucket: 1, oak_planks: 1, flint: 9, quartz: 1, gold_nugget: 4, spruce_boat: 2, stick: 2, white_wool: 2, cooked_beef: 12,
  cooked_porkchop: 15, soul_soil: 1, arrow: 8, spruce_log: 3, coal: 16, oak_door: 3, feather: 9, iron_helmet: 1, warped_roots: 1, shield: 2, crafting_table: 1,
  blaze_rod: 6, netherrack: 89, stone_pickaxe: 1, cooked_mutton: 16, nether_brick_fence: 1
};

test("16i the knobs' default: all on", () => {
  assert.deepEqual(swordKnobs, { first: true, rearm: true, nextBest: true, axeSword: true });
});

test("16i Sword first: with no usable sword the iron sword before the iron pickaxe (16b's 3 and 4 ingots at the breaks)", () => {
  const items = (all: Record<string, number>): string[] => ironOrder(all).map((u) => u.item);
  // z15g-s9's break with the 16b replay's 3 ingots (a wooden pickaxe, 1 shield: the kit's other things there).
  const g = allOf(view({ ...Z15G_BREAK, iron_ingot: 3 }));
  // The line (16b): the pickaxe first, 16b's sword after it (only the pickaxe missing before it).
  assert.deepEqual(line(() => items(g)), ["iron_pickaxe", "iron_sword"]);
  assert.deepEqual(fix(() => items(g)), ["iron_sword", "iron_pickaxe"]);
  // What the 3 make now: the line the pickaxe (no sword), the fix the sword (1 left: the pickaxe waits for 2 more).
  assert.deepEqual(line(() => ironBudget(g).now.map((u) => u.item)), ["iron_pickaxe"]);
  assert.deepEqual(fix(() => ironBudget(g).now.map((u) => u.item)), ["iron_sword"]);
  // z15b-s2's with 4 (a stone pickaxe: the digging goes on with it).
  const b = allOf(view({ ...Z15B_BREAK, iron_ingot: 4 }));
  assert.deepEqual(line(() => ironBudget(b).now.map((u) => u.item)), ["iron_pickaxe"]);
  assert.deepEqual(fix(() => ironBudget(b).now.map((u) => u.item)), ["iron_sword"]);
  // 5: both either way, the order turned.
  const five = allOf(view({ ...Z15B_BREAK, iron_ingot: 5 }));
  assert.deepEqual(line(() => ironBudget(five).now.map((u) => u.item)), ["iron_pickaxe", "iron_sword"]);
  assert.deepEqual(fix(() => ironBudget(five).now.map((u) => u.item)), ["iron_sword", "iron_pickaxe"]);
  // 2: the sword on both trees (16b's own case).
  const two = allOf(view({ ...Z15G_BREAK, iron_ingot: 2 }));
  assert.deepEqual(fix(() => ironBudget(two).now.map((u) => u.item)), ["iron_sword"]);
});

test("16i the quiet moment makes it: z15g-s9's 3 ingots beside the wooden pickaxe, the table and the stick carried", () => {
  const v = view({ ...Z15G_BREAK, iron_ingot: 3 }, { pickaxes: [{ name: "wooden_pickaxe", left: 0.8 }] });
  assert.deepEqual((line(() => earlyGearPlan(v).plan?.iron ?? []) as Array<{ item: string }>).map((m) => m.item), ["iron_pickaxe"]);
  const made = fix(() => earlyGearPlan(v));
  assert.deepEqual(made.plan?.iron, [{ item: "iron_sword", cost: 2, sticks: false }]);
  assert.match(made.why, /the iron budget \(3 iron ingots\): an iron_sword \(2\) made/);
});

test("16i a usable sword keeps 12x's and 16b's place for the iron sword; a wooden or golden one does not", () => {
  const b = allOf(view({ ...Z15B_BREAK, iron_ingot: 4 }));
  for (const sword of ["stone_sword", "copper_sword"]) {
    assert.deepEqual(fix(() => ironOrder({ ...b, [sword]: 1 }).map((u) => u.item)), ["iron_pickaxe", "iron_sword"], sword);
  }
  for (const sword of ["iron_sword", "diamond_sword", "netherite_sword"]) assert.ok(!fix(() => ironOrder({ ...b, [sword]: 1 })).some((u) => u.item === "iron_sword"), sword);
  for (const sword of ["wooden_sword", "golden_sword"]) assert.deepEqual(fix(() => ironOrder({ ...b, [sword]: 1 }).map((u) => u.item)).slice(0, 2), ["iron_sword", "iron_pickaxe"], sword);
  assert.equal(usableSword({ stone_sword: 1 }), true);
  assert.equal(usableSword({ stone_sword: 0, wooden_sword: 1, golden_sword: 1 }), false);
  // A worn piece to make again comes first as ever; the sword next.
  assert.deepEqual(fix(() => ironOrder(b, [{ item: "iron_boots", cost: 4, slot: "feet", renew: true }]).map((u) => u.item)).slice(0, 3), ["iron_boots", "iron_sword", "iron_pickaxe"]);
  // Once in hand the sword is not wanted again.
  assert.deepEqual(fix(() => ironOrder({ ...b, iron_sword: 1 }).map((u) => u.item)), ["iron_pickaxe"]);
});

test("16i the next best weapon in the fight under way: swords, then axes by their damage (the line's), then a pickaxe only with no sword to be made", () => {
  // The line already: a sword before an axe, the axes by tier (their damage 10, 9, 9, 9, 9, 7, 7).
  assert.equal(line(() => chooseWeapon(fakeBot({ stone_sword: 1, iron_axe: 1 }))), "stone_sword");
  assert.equal(line(() => chooseWeapon(fakeBot({ wooden_axe: 1, iron_axe: 1, iron_pickaxe: 1 }))), "iron_axe");
  // z15g-s9's break with no makings left (the planks, the stick and the table gone): the line bare, the fix's fight its pickaxe.
  const bare = { ...Z15G_BREAK, crimson_planks: 0, birch_planks: 0, stick: 0, crafting_table: 0 };
  assert.equal(line(() => fightWeapon(fakeBot(bare))), null);
  assert.equal(fix(() => fightWeapon(fakeBot(bare))), "wooden_pickaxe");
  assert.equal(fix(() => fightWeapon(fakeBot({ ...bare, iron_pickaxe: 1 }))), "iron_pickaxe", "the best pickaxe by its damage");
  assert.equal(fix(() => fightWeapon(fakeBot({ ...bare, stone_axe: 1 }))), "stone_axe", "an axe before any pickaxe");
  // The run's own kit makes a wooden sword (2 planks, a stick, the table carried): no pickaxe then (the rearm makes the sword).
  assert.equal(fix(() => fightWeapon(fakeBot(Z15G_BREAK))), null);
  // Stone of blackstone, a table near: a sword to be made.
  assert.equal(fix(() => fightWeapon(fakeBot({ ...bare, blackstone: 2, stick: 1 }, true))), null);
  // Blackstone and a stick, no table nor planks for one: none to be made, the pickaxe.
  assert.equal(fix(() => fightWeapon(fakeBot({ ...bare, blackstone: 2, stick: 1 }))), "wooden_pickaxe");
  // "Only in the fight under way": a new fight's weapon (chooseWeapon, the tick's `armed`) is never the pickaxe, on either tree.
  assert.equal(fix(() => chooseWeapon(fakeBot(bare))), null);
  assert.equal(fix(() => chooseWeapon(fakeBot({ ...bare, iron_pickaxe: 1 }))), null);
  assert.equal(PICKAXES_BY_DAMAGE[0], "netherite_pickaxe");
  assert.equal(bestPickaxe(["golden_pickaxe", "stone_pickaxe"]), "stone_pickaxe");
  assert.equal(bestPickaxe(["netherrack"]), null);
});

test("16i dayUp's gear reads a sword or an axe (the line's): the pickaxe of a fight under way is none", () => {
  const bare = { ...Z15G_BREAK, crimson_planks: 0, birch_planks: 0, stick: 0, crafting_table: 0 };
  const bot = fakeBot(bare) as unknown as Bot & { inventory: { slots: unknown[] } };
  assert.equal(fix(() => gearHaveOf(bot).weapon), false);
  assert.equal(fix(() => gearHaveOf(fakeBot({ ...bare, iron_axe: 1 })).weapon), true);
});

test("16i the break read off the hand: an item with uses gone from the held slot, the event 47 just before or its last use spent", () => {
  const sword = { name: "iron_sword", maxDurability: 250, durabilityUsed: 249 };
  assert.equal(handItemBroke(sword, null, 100), true);
  assert.equal(handItemBroke({ ...sword, durabilityUsed: 120 }, null, 100), true, "the event just before");
  assert.equal(handItemBroke({ ...sword, durabilityUsed: 120 }, null, 60_000), false, "moved away, not broken");
  assert.equal(handItemBroke(sword, { name: "iron_sword" }, 100), false, "the same item in the slot");
  assert.equal(handItemBroke(sword, { name: "netherrack" }, 60_000), false, "its last use left, swapped for another item: no event, no break");
  assert.equal(handItemBroke(sword, { name: "netherrack" }, 100), true, "the event: broken");
  assert.equal(handItemBroke({ name: "netherrack", maxDurability: 0 }, null, 100), false, "nothing with uses");
  assert.equal(handItemBroke(null, null, 100), false);
});

test("16i the step back before the craft: a mob within REARM_CLEAR; the fight's answer at a break", () => {
  assert.equal(REARM_CLEAR, 6);
  assert.equal(backOffWanted([2.5]), true, "16b's stay: the blaze 2.5 off");
  assert.equal(backOffWanted([4.5]), true, "16b's break: the second blaze 4.5 off");
  assert.equal(backOffWanted([1.4]), true, "z15b-s2 at 216.53: a blaze 1.4 off");
  assert.equal(backOffWanted([6.5, 8]), false);
  assert.equal(backOffWanted([]), false);
  // "Yes, make a sword": no sword left and one to be made: the rearm, an axe in hand meanwhile or not.
  assert.equal(atBreak({ sword: false, weapon: "stone_axe", swordPossible: true }), "rearm");
  assert.equal(atBreak({ sword: false, weapon: null, swordPossible: true }), "rearm");
  assert.equal(atBreak({ sword: true, weapon: "stone_sword", swordPossible: true }), "swap", "a spare sword carried");
  assert.equal(atBreak({ sword: false, weapon: "stone_axe", swordPossible: false }), "swap");
  assert.equal(atBreak({ sword: false, weapon: "wooden_pickaxe", swordPossible: false }), "swap");
  assert.equal(atBreak({ sword: false, weapon: null, swordPossible: false }), "bare");
});

test("16i Yes, make a sword: the quiet moment makes a sword beside an axe when one can be made", () => {
  assert.equal(axeSwordWant(["stone_axe", "stick", "birch_planks"], true), true);
  assert.equal(axeSwordWant(["stone_axe"], false), false, "nothing to make it of");
  assert.equal(axeSwordWant(["stone_axe", "wooden_sword"], true), false, "a sword carried");
  assert.equal(axeSwordWant(["wooden_pickaxe", "stick"], true), false, "no axe: arm_up's when a mob comes, as on the line");
  assert.equal(carriesSword(["golden_sword"]), true);
  assert.equal(carriesSword(["stone_axe"]), false);
});
