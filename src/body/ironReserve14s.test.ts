// Round 14s (docs/phases/14s.md), part 1: the owner's iron reserve (ironBudget.ts IRON_RESERVE, ironReserveKnobs.reserve).
// z14c-s3 (line d64ef2a1, server 3, 259.6 min, "shot by Skeleton" at y -12, no pickaxe, no weapon) carried 15 raw iron and
// 16 coal from 96.8 min to its death and no ingot after 99: in the Nether every pickaxe after 131.5 min was of wood and
// the 12 logs went to 1 plank; back at y -55 that plank made no stick. The pure halves on the trace's inventories: the
// reserve smelted before the Nether, spent there on the pickaxes (iron before wood, 9f's order), held back from a spare
// while a pickaxe has its uses, and the replay of the trip's pickaxes with it (the wood left at the way out, and what that
// wood makes at the arrival).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { armingPlan } from "./armUp";
import { earlyGearPlan, sparePickaxePlan, type GearView } from "./earlyGear";
import { IRON_RESERVE_LINE as IRON_RESERVE, ironBudget, ironReserveKnobs, ironToSmelt } from "./ironBudget";
import { pickaxeNowPlan } from "./pickaxePlan";
import { woodReserve } from "./woodReserve";

// 16b: pinned on the line's 8 (IRON_RESERVE_LINE, ironReserveKnobs.sword off), the reserve this round's case was measured with;
// the 10 (the owner's word of 2026-12-01: 2 more for a new sword) is ironReserve16b.test.ts's.
ironReserveKnobs.sword = false;

function withReserve<T>(on: boolean, run: () => T): T {
  const was = ironReserveKnobs.reserve;
  ironReserveKnobs.reserve = on;
  try {
    return run();
  } finally {
    ironReserveKnobs.reserve = was;
  }
}

/** Worn in the Nether (the trace's equipment): the golden helmet over the iron set, a shield in the off hand. */
const WORN_NETHER = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const WORN_HOME = { ...WORN_NETHER, head: "iron_helmet" };

/** z14c-s3 at 112.9 min, by its portal at y -55 before the way in (the trace's state, what is worn counted in). */
const BEFORE_NETHER: Record<string, number> = {
  iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, golden_helmet: 1, shield: 4, iron_pickaxe: 1, stone_pickaxe: 1, iron_sword: 1,
  water_bucket: 1, flint_and_steel: 1, raw_iron: 15, raw_gold: 3, coal: 16, cobblestone: 122, cobbled_deepslate: 10, oak_log: 9, birch_log: 2,
  spruce_log: 1, oak_planks: 6, stick: 3, crafting_table: 1, oak_boat: 3, cooked_porkchop: 28, cooked_mutton: 22
};

test("14s the knob's default: the reserve on, 8 ingots (the owner's word after the review: 6 raised to 8)", () => {
  assert.equal(ironReserveKnobs.reserve, true);
  assert.equal(IRON_RESERVE, 8);
});

test("14s before the Nether (112.9 min): the budget wants nothing, the line smelts none of the 15 raw iron, the reserve 8", () => {
  assert.deepEqual(ironBudget(BEFORE_NETHER).covered, [], "the set, the shields, the bucket, the pickaxe and the sword all there");
  assert.equal(withReserve(false, () => ironToSmelt(BEFORE_NETHER)), 0);
  assert.equal(withReserve(true, () => ironToSmelt(BEFORE_NETHER)), IRON_RESERVE);
  // Once smelted, no more (the rest stays raw: the reserve is IRON_RESERVE ingots, not all the iron).
  assert.equal(withReserve(true, () => ironToSmelt({ ...BEFORE_NETHER, raw_iron: 15 - IRON_RESERVE, iron_ingot: IRON_RESERVE })), 0);
  // The budget's own things first (a lost shield's ingot), then the reserve.
  assert.equal(withReserve(true, () => ironToSmelt({ ...BEFORE_NETHER, shield: 0 })), 1 + IRON_RESERVE);
  // Fewer raw than that: what there is.
  assert.equal(withReserve(true, () => ironToSmelt({ ...BEFORE_NETHER, raw_iron: 4 })), 4);
});

/** The Nether view at 131.6 min: both pickaxes broken, the trace's inventory (the fix with the reserve's 6 ingots). */
function netherView(over: Partial<GearView> & { carried?: Record<string, number> } = {}): GearView {
  const carried: Record<string, number> = {
    arrow: 12, birch_log: 2, blaze_rod: 7, bone: 4, bow: 1, coal: 16, cooked_beef: 6, cooked_mutton: 15, cooked_porkchop: 28, crafting_table: 1, feather: 8,
    flint_and_steel: 1, iron_helmet: 1, iron_sword: 1, netherrack: 82, oak_boat: 3, oak_log: 9, oak_planks: 6, raw_gold: 3, raw_iron: 15, shield: 3,
    spruce_door: 3, spruce_log: 1, stick: 3, water_bucket: 1, white_wool: 1
  };
  return { worn: WORN_NETHER, offHand: "shield", carried, tableNear: false, free: 5, wornLeft: {}, pickaxes: [], smelting: 0, dimension: "the_nether", inPortal: false, ...over } as GearView;
}

test("14s in the Nether at 131.6 min, no pickaxe left: the line makes one of wood, the reserve one of iron (and no wooden one beside it)", () => {
  const line = netherView();
  assert.equal(pickaxeNowPlan(line.carried).plan?.item, "wooden_pickaxe", "pickaxeFirst's, the line");
  const lineGear = withReserve(false, () => earlyGearPlan(line).plan);
  assert.equal(lineGear?.pickaxe?.item, "wooden_pickaxe", "the spare rule's, the line");
  assert.equal(lineGear?.iron?.length ?? 0, 0);
  const fix = netherView({ carried: { ...line.carried, raw_iron: 9, iron_ingot: 6 } });
  assert.equal(pickaxeNowPlan(fix.carried).plan?.item, "iron_pickaxe", "pickaxeFirst's: iron before wood");
  const gear = withReserve(true, () => earlyGearPlan(fix).plan);
  assert.deepEqual(gear?.iron?.map((m) => m.item), ["iron_pickaxe"], "the budget's: no iron pickaxe carried");
  assert.equal(gear?.pickaxe, null, "no wooden one beside the iron one");
});

test("14s the reserve's iron pickaxe worn down (about 141.5 min): the second of the reserve, not a wooden one", () => {
  const view = netherView({ carried: { ...netherView().carried, oak_log: 8, raw_iron: 9, iron_ingot: 3, iron_pickaxe: 1 }, pickaxes: [{ name: "iron_pickaxe", left: 0.14 }] });
  const all = { ...view.carried, golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 4 };
  const spare = withReserve(true, () => sparePickaxePlan(view, all));
  assert.equal(spare.plan?.item, "iron_pickaxe", spare.why);
  // With one that has its uses (50 %), the reserve is held: no iron spare (none of stone either here), nothing made.
  const held = withReserve(true, () => sparePickaxePlan({ ...view, pickaxes: [{ name: "iron_pickaxe", left: 0.5 }] }, all));
  assert.equal(held.plan, null, held.why);
});

test("14s the overworld's spare while a pickaxe has its uses (105 min: the iron one at 38 %): of stone, the reserve kept; the line's rule would take the ingots", () => {
  const carried = { ...BEFORE_NETHER, iron_pickaxe: 0, stone_pickaxe: 0, iron_helmet: 0, iron_chestplate: 0, iron_leggings: 0, iron_boots: 0, shield: 3, raw_iron: 9, iron_ingot: 6, cobblestone: 244 };
  const view: GearView = { worn: WORN_HOME, offHand: "shield", carried, tableNear: false, free: 5, wornLeft: {}, pickaxes: [{ name: "iron_pickaxe", left: 0.38 }], smelting: 0, dimension: "overworld", inPortal: false } as GearView;
  const all = { ...carried, iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 4, iron_pickaxe: 1 };
  assert.equal(withReserve(true, () => sparePickaxePlan(view, all)).plan?.item, "stone_pickaxe");
  assert.equal(withReserve(false, () => sparePickaxePlan(view, all)).plan?.item, "iron_pickaxe");
});

// ---- the replay of the trip's pickaxes (the trace's makings, 131.6 to 191.3 min) ----

/** Every pickaxe the line made in the Nether, its time and the wood it took (planks: its head's 3, a stick craft's 2). */
const LINE_PICKAXES: ReadonlyArray<{ at: number; planks: number }> = [
  { at: 131.6, planks: 3 }, // 3 oak planks carried, the 3 sticks carried
  { at: 134.7, planks: 5 }, // a log cut, 4 sticks made
  { at: 136.8, planks: 3 },
  { at: 139.7, planks: 5 },
  { at: 142.2, planks: 3 },
  { at: 149.0, planks: 5 },
  { at: 156.2, planks: 3 },
  { at: 158.7, planks: 3 },
  { at: 183.2, planks: 3 }, // early_gear, birch
  { at: 185.3, planks: 3 },
  { at: 191.3, planks: 3 } // mixed planks, the 2 sticks carried
];
const WOODEN_USES = 59;
const IRON_USES = 250;

/** The trip again with `ingots` of the reserve: each making in turn of iron while 3 ingots last (its sticks 1 plank), the
 * digging of the wooden ones it stands for covered by the iron's uses; the planks saved. Pure. */
function replay(ingots: number): { iron: number; wooden: number; planksSaved: number; lastIronAt: number | null } {
  let left = ingots;
  let iron = 0;
  let uses = 0;
  let saved = 0;
  let wooden = 0;
  let lastIronAt: number | null = null;
  for (const p of LINE_PICKAXES) {
    if (uses >= WOODEN_USES) {
      uses -= WOODEN_USES; // this making's digging done by the iron pickaxe still in hand
      saved += p.planks;
      continue;
    }
    if (left >= 3) {
      left -= 3;
      iron += 1;
      uses += IRON_USES - WOODEN_USES;
      saved += p.planks - 1; // its 2 sticks: half a stick craft
      lastIronAt = p.at;
      continue;
    }
    wooden += 1;
  }
  return { iron, wooden, planksSaved: saved, lastIronAt };
}

test("14s the replay: the line's 11 wooden pickaxes; with the reserve 2 of iron carry the digging of 8, and 28 planks are left over", () => {
  assert.deepEqual(replay(0), { iron: 0, wooden: 11, planksSaved: 0, lastIronAt: null });
  const fix = replay(IRON_RESERVE);
  assert.equal(fix.iron, 2);
  assert.equal(fix.wooden, 3, "183.2, 185.3, 191.3 as the line");
  assert.ok(fix.planksSaved >= 28, String(fix.planksSaved));
});

/** z14c-s3 at 206.9 min, at y -39 over its portal: the wooden pickaxe broken; the line's 1 plank. */
const ARRIVAL: Record<string, number> = { birch_planks: 1, crafting_table: 1, cobbled_deepslate: 3, cobblestone: 2, coal: 16, raw_iron: 15, netherrack: 54, blaze_rod: 7, ender_pearl: 8 };

/** A bot for armUp.ts armingPlan: the 36 slots from 9 (countInventory skips 0 to 8), no table near. */
function fakeBot(inv: Record<string, number>): Bot {
  const slots = [...Array(9).fill(null), ...Object.entries(inv).map(([name, count]) => ({ name, count }))];
  return { inventory: { slots }, registry: { blocksByName: { crafting_table: { id: 1 } } }, findBlock: () => null } as unknown as Bot;
}

test("14s at the arrival (206.9 min): the line's 1 plank makes nothing; with the reserve's saved wood a stone pickaxe, a stone sword, and the overworld's iron again", () => {
  assert.equal(pickaxeNowPlan(ARRIVAL).plan, null);
  assert.equal(armingPlan(fakeBot(ARRIVAL)), null, "the line: no sword, the flights");
  // The fix: the reserve's 6 raw iron smelted before the trip, the planks saved (as 7 oak logs: 28).
  const saved = replay(IRON_RESERVE).planksSaved;
  const fix = { ...ARRIVAL, raw_iron: 9, oak_log: Math.floor(saved / 4) };
  assert.ok(woodReserve(fix).planks >= 29);
  const pick = pickaxeNowPlan(fix).plan;
  assert.deepEqual([pick?.item, pick?.of], ["stone_pickaxe", "3 cobbled_deepslate"]);
  assert.equal(armingPlan(fakeBot(fix))?.sword, "stone_sword");
  // In the overworld the cook watcher smelts for the iron pickaxe and the reserve (the sword comes next, of the ingots).
  const all = { ...fix, iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, water_bucket: 1, flint_and_steel: 1, stone_pickaxe: 1, stone_sword: 1 };
  assert.deepEqual(ironBudget(all).covered.map((u) => u.item), ["iron_pickaxe"]);
  assert.equal(withReserve(true, () => ironToSmelt(all)), 9);
  assert.equal(withReserve(false, () => ironToSmelt(all)), 3);
});
