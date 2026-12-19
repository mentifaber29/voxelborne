// Round 16b (docs/phases/16b.md): the owner's word of 2026-12-01 ("Raise the reserve by 2 ingots", so that a new sword can be
// made). ironReserve.ts IRON_RESERVE 10 (the line's 8 with ironReserveKnobs.sword off), the
// gate's and the strip mine's words naming the sword, and the quiet moments' iron sword (ironBudget.ts ironOrder) no longer
// kept from the 2 ingots by an iron pickaxe they do not make. The pure halves on the traces of z15g-s9 (line 20e3637f, server
// 9, 233.1 min) and z15b-s2 (server 2, 221.5 min): each went into the Nether with the reserve, and when its second iron sword
// broke (230.4, 216.4 min) it carried 0 and 1 ingots.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { armingPlan } from "./armUp";
import { swordPlan } from "./betterSword";
import { PLACE_MIN, holdCap, placeMinFor } from "./cook";
import { earlyGearPlan, sparePickaxePlan, type GearView } from "./earlyGear";
import { IRON_RESERVE, IRON_RESERVE_LINE, iron1Knobs, ironBudget, ironOrder, ironReserveFor, ironReserveKnobs, ironReserveOf, ironToSmelt, ironWantFloor } from "./ironBudget";
import { kitRefusal, netherKitCheck } from "./netherKit";
import { withIronFloor } from "./stripMine";
import { swordKnobs } from "./swordBreak";

function arm<T>(sword: boolean, run: () => T): T {
  const was = { ...ironReserveKnobs };
  Object.assign(ironReserveKnobs, { reserve: true, mine: true, gate: true, sword });
  try {
    return run();
  } finally {
    Object.assign(ironReserveKnobs, was);
  }
}
const line = <T>(run: () => T): T => arm(false, run);
const fix = <T>(run: () => T): T => arm(true, run);
// iron1: pinned on 16b's floor and gate (iron1Knobs.more and noGate off); the 4 more and no iron at the gate are iron1.test.ts's.
iron1Knobs.more = false;
iron1Knobs.noGate = false;

// 16i: pinned on the line's order (swordKnobs.first off: the iron pickaxe before a missing sword), the order this round's cases
// were measured with; the sword first with no usable sword is swordBreak16i.test.ts's.
swordKnobs.first = false;

/** A bot for armUp.ts armingPlan: the 36 slots from 9 (countInventory skips 0 to 8), no table near. */
function fakeBot(inv: Record<string, number>): Bot {
  const slots = [...Array(9).fill(null), ...Object.entries(inv).map(([name, count]) => ({ name, count }))];
  return { inventory: { slots }, registry: { blocksByName: { crafting_table: { id: 1 } } }, findBlock: () => null } as unknown as Bot;
}

const NETHER_WORN = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" } as const;
const HOME_WORN = { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" } as const;

function view(carried: Record<string, number>, more: Partial<GearView> = {}): GearView {
  return { worn: { ...NETHER_WORN }, offHand: "shield", carried, tableNear: false, free: 6, wornLeft: {}, pickaxes: [], smelting: 0, dimension: "the_nether", inPortal: false, ...more } as GearView;
}
/** Everything carried and worn, as the budget and kitNeeds read it. */
function allOf(v: GearView): Record<string, number> {
  const all = { ...v.carried };
  for (const w of Object.values(v.worn)) if (w) all[w] = (all[w] ?? 0) + 1;
  if (v.offHand) all[v.offHand] = (all[v.offHand] ?? 0) + 1;
  return all;
}

// ---- the traces' kits (the state records: what is worn and the off hand taken out of the carried counts) ----

/** z15g-s9 at 230.47 min, on the blaze spawner's floor at (-1616, 70, -516), its second iron sword just broken; 1 shield, a wooden pickaxe. */
const Z15G_BREAK: Record<string, number> = {
  crimson_planks: 1, crimson_roots: 1, ender_pearl: 4, coal: 6, flint: 2, bone: 1, warped_wart_block: 1, birch_planks: 1, spruce_boat: 2, stick: 1,
  white_wool: 2, oak_door: 3, warped_fungus: 1, gold_ingot: 4, furnace: 18, ender_eye: 10, feather: 11, gravel: 16, warped_roots: 11, flint_and_steel: 1,
  crimson_fungus: 3, water_bucket: 1, warped_nylium: 12, iron_helmet: 1, cooked_beef: 8, nether_brick_fence: 1, netherrack: 136, nether_wart_block: 1,
  wooden_pickaxe: 1, cooked_mutton: 21, crafting_table: 1, blaze_rod: 3
};
/** z15b-s2 at 216.43 min, at its blaze spawner (974, 67, -1889), its second iron sword just broken; 3 shields, a stone pickaxe, 1 ingot. */
const Z15B_BREAK: Record<string, number> = {
  iron_ingot: 1, ender_pearl: 16, water_bucket: 1, oak_planks: 1, flint: 9, quartz: 1, gold_nugget: 4, spruce_boat: 2, stick: 2, white_wool: 2, cooked_beef: 12,
  cooked_porkchop: 15, soul_soil: 1, arrow: 8, spruce_log: 3, coal: 16, oak_door: 3, feather: 9, iron_helmet: 1, warped_roots: 1, shield: 2, crafting_table: 1,
  blaze_rod: 6, netherrack: 89, stone_pickaxe: 1, cooked_mutton: 16, nether_brick_fence: 1
};

test("16b the knob's default: the reserve 10, the 2 more for a new sword; the line's 8 with the knob off; the words", () => {
  assert.equal(ironReserveKnobs.sword, true);
  assert.equal(IRON_RESERVE, 10);
  assert.equal(IRON_RESERVE_LINE, 8);
  assert.equal(fix(ironReserveOf), 10);
  assert.equal(line(ironReserveOf), 8);
  assert.equal(fix(ironReserveFor), "new pickaxes and a sword");
  assert.equal(line(ironReserveFor), "new pickaxes");
  // The reserve's knob off: none, either way.
  assert.equal(arm(true, () => ((ironReserveKnobs.reserve = false), ironReserveOf())), 0);
});

test("16b the gate: z15g-s9's 8 ingots at its way in (108.4 min) pass the line, the fix asks for 10 and names the sword", () => {
  // z15g-s9's last overworld kit (the state at 108.37, the iron set worn with the golden helmet carried; worn counted in the items).
  const items: Record<string, number> = {
    golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, oak_planks: 1, cooked_mutton: 32, spruce_boat: 2, flint: 2, cooked_beef: 10, oak_log: 8,
    birch_log: 5, iron_ingot: 8, white_wool: 2, oak_door: 3, shield: 3, coal: 8, gold_ingot: 3, furnace: 18, feather: 11, gravel: 16, raw_gold: 6, flint_and_steel: 1,
    water_bucket: 1, iron_helmet: 1, cooked_chicken: 9, spruce_log: 4, crafting_table: 2, iron_sword: 1, cobblestone: 26, iron_pickaxe: 1, sweet_berries: 34, cobbled_deepslate: 46
  };
  const kit = { worn: { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, items };
  assert.deepEqual(line(() => netherKitCheck(kit).missing), []);
  const check = fix(() => netherKitCheck(kit));
  assert.deepEqual(check.missing, ["only 8 of 10 iron ingots for new pickaxes and a sword"]);
  assert.deepEqual(check.make, ['10 iron ingots for new pickaxes and a sword: mine it, mc.stripMine({ want: { iron: 2 } }), then smelt it, mc.smelt("raw_iron", 2)']);
  assert.deepEqual(check.iron, { carried: 8, short: 2 });
  assert.match(kitRefusal(check), /: only 8 of 10 iron ingots for new pickaxes and a sword\. Make first: 10 iron ingots for new pickaxes and a sword: mine it/);
  // Raw iron for the 2: the smelt's words; none at all: "no iron ingots for new pickaxes and a sword".
  assert.deepEqual(fix(() => netherKitCheck({ ...kit, items: { ...items, raw_iron: 2 } }).make), ['10 iron ingots for new pickaxes and a sword: smelt the raw iron carried, mc.smelt("raw_iron", 2)']);
  assert.deepEqual(fix(() => netherKitCheck({ ...kit, items: { ...items, iron_ingot: 0 } }).missing), ["no iron ingots for new pickaxes and a sword"]);
  // 10 in: passes. z15b-s2 went in with 11 (121.4 min): passes either way.
  assert.deepEqual(fix(() => netherKitCheck({ ...kit, items: { ...items, iron_ingot: 10 } }).missing), []);
  assert.deepEqual(fix(() => netherKitCheck({ ...kit, items: { ...items, iron_ingot: 11 } }).missing), []);
});

test("16b the strip mine's floor and the cook watcher's smelt: 2 more each", () => {
  // z15g-s9's first mc.stripMine (14.0 min, "iron: 24 asked; on till 44 raw iron"): no iron, no armour, no shield.
  const first: Record<string, number> = { oak_log: 9, stick: 5, wooden_pickaxe: 1, oak_planks: 1, cobblestone: 94, coal: 10, stone_pickaxe: 1, crafting_table: 1, stone_sword: 1, furnace: 1 };
  assert.equal(line(() => ironWantFloor(first)), 44);
  assert.equal(fix(() => ironWantFloor(first)), 46);
  assert.deepEqual(fix(() => withIronFloor({ iron: 24 }, first)), { iron: 46 });
  // z15g-s9 at 79.33 (the overworld, before its second way in): 2 ingots and 6 raw iron, the kit whole. The line's cook
  // watcher put 6 raw iron in ("took out 6 iron_ingot", 80.5 min); the fix wants 8, all 6 there.
  const before: Record<string, number> = {
    iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, iron_pickaxe: 1, iron_sword: 1, water_bucket: 1, flint_and_steel: 1, golden_helmet: 1,
    stone_pickaxe: 2, iron_ingot: 2, raw_iron: 6, coal: 13, cobblestone: 73
  };
  assert.equal(line(() => ironToSmelt(before)), 6);
  assert.equal(fix(() => ironToSmelt(before)), 6);
  assert.equal(fix(() => ironToSmelt({ ...before, raw_iron: 9 })), 8);
  assert.equal(line(() => ironToSmelt({ ...before, raw_iron: 9 })), 6);
});

test("16b the cook watcher's last load: one between programs holds 9 (holdCap), the reserve's tenth is a load of its own", () => {
  assert.equal(holdCap("furnace"), 9);
  // The 14s drill's kit (z14c-s3 at 112.9) after the first load: 9 ingots, 6 raw iron, the budget's things all there.
  const after: Record<string, number> = {
    iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 4, iron_pickaxe: 1, stone_pickaxe: 1, iron_sword: 1, water_bucket: 1,
    flint_and_steel: 1, golden_helmet: 1, iron_ingot: 9, raw_iron: 6, coal: 14, cobblestone: 56
  };
  assert.equal(fix(() => ironToSmelt(after)), 1);
  assert.equal(line(() => placeMinFor(after)), PLACE_MIN, "the line: no furnace for the one raw iron");
  assert.equal(fix(() => placeMinFor(after)), 1);
  assert.equal(fix(() => placeMinFor({ ...after, iron_ingot: 8 })), 2);
  // More short than a load's minimum, or no raw iron for it, or nothing short: PLACE_MIN as before.
  assert.equal(fix(() => placeMinFor({ ...after, iron_ingot: 7 })), PLACE_MIN);
  assert.equal(fix(() => placeMinFor({ ...after, raw_iron: 0 })), PLACE_MIN);
  assert.equal(fix(() => placeMinFor({ ...after, iron_ingot: 10 })), PLACE_MIN);
  // 12x's own case first (the sword's 2 raw iron, no ingot): 2.
  assert.equal(fix(() => placeMinFor({ ...after, iron_sword: 0, iron_ingot: 0, raw_iron: 2 })), 2);
});

test("16b the spare pickaxe holds all 10 back: z15b-s2's spare iron pickaxe of the 3 beyond the line's 8 (126.4 min) is of stone", () => {
  // z15b-s2 at 126.23 in the Nether: 11 ingots, the iron pickaxe at 69 %, the kit whole (3 shields, a bucket, a flint and steel).
  const carried: Record<string, number> = {
    iron_helmet: 1, shield: 2, iron_ingot: 11, netherrack: 66, oak_planks: 1, flint: 9, stick: 1, gold_nugget: 26, cooked_mutton: 20, oak_log: 1, spruce_log: 6,
    crafting_table: 1, coal: 16, oak_door: 3, spruce_boat: 2, spruce_planks: 4, water_bucket: 1, bucket: 1, flint_and_steel: 1, iron_pickaxe: 1, furnace: 1,
    iron_sword: 1, cobblestone: 93, cooked_beef: 12, cooked_porkchop: 15
  };
  const v = view(carried, { worn: { ...HOME_WORN }, pickaxes: [{ name: "iron_pickaxe", left: 0.69 }] });
  assert.equal(line(() => sparePickaxePlan(v, allOf(v))).plan?.item, "iron_pickaxe", "the run: 11 to 8");
  assert.equal(fix(() => sparePickaxePlan(v, allOf(v))).plan?.item, "stone_pickaxe", "the 11 kept");
  // z15g-s9 at 91.8 in the overworld: the same, 11 ingots, the iron pickaxe at 28 %.
  const g = view({ ...carried, iron_pickaxe: 1 }, { worn: { ...HOME_WORN }, dimension: "overworld", pickaxes: [{ name: "iron_pickaxe", left: 0.28 }, { name: "stone_pickaxe", left: 0.03 }] });
  assert.equal(line(() => sparePickaxePlan(g, allOf(g))).plan?.item, "iron_pickaxe");
  assert.equal(fix(() => sparePickaxePlan(g, allOf(g))).plan?.item, "stone_pickaxe");
});

test("16b the break with a blaze at hand (arm_up, iron first): the runs' 0 and 1 ingots make a wooden sword, 2 more an iron one", () => {
  assert.equal(armingPlan(fakeBot(Z15G_BREAK))?.sword, "wooden_sword", "z15g-s9 at 230.48: the run's");
  assert.equal(armingPlan(fakeBot({ ...Z15G_BREAK, iron_ingot: 2 }))?.sword, "iron_sword");
  assert.equal(armingPlan(fakeBot(Z15B_BREAK))?.sword, "wooden_sword", "z15b-s2 at 216.53: the run's");
  assert.equal(armingPlan(fakeBot({ ...Z15B_BREAK, iron_ingot: 3 }))?.sword, "iron_sword");
});

test("16b the quiet moment after the break: the line makes no iron sword of 2 ingots beside a wooden pickaxe, the fix does", () => {
  const two = view({ ...Z15G_BREAK, iron_ingot: 2 }, { pickaxes: [{ name: "wooden_pickaxe", left: 0.8 }] });
  const all = allOf(two);
  // The line: 12x's sword waits for the iron pickaxe the 2 do not make; 7a's better sword for the kit's 3 shields and pickaxe.
  assert.deepEqual(line(() => ironOrder(all)).map((u) => u.item), ["iron_pickaxe"]);
  assert.deepEqual(line(() => earlyGearPlan(two).plan?.iron ?? []), []);
  assert.equal(swordPlan({ inventory: all, tableNear: false, free: 6 }).plan, null);
  // The fix: the pickaxe passed over (2 of its 3), the sword of the 2 (the stick carried, the table carried).
  assert.deepEqual(fix(() => ironOrder(all)).map((u) => u.item), ["iron_pickaxe", "iron_sword"]);
  const made = fix(() => earlyGearPlan(two));
  assert.deepEqual(made.plan?.iron, [{ item: "iron_sword", cost: 2, sticks: false }]);
  assert.match(made.why, /the iron budget \(2 iron ingots\): an iron_sword \(2\) made/);
  // The run's own 0 and 1: nothing either way.
  for (const n of [0, 1]) assert.deepEqual(fix(() => earlyGearPlan(view({ ...Z15G_BREAK, iron_ingot: n }, { pickaxes: [{ name: "wooden_pickaxe", left: 0.8 }] })).plan?.iron ?? []), []);
});

test("16b never the pickaxes' share: the iron pickaxe first when the iron covers it, the sword of what is left", () => {
  const with_ = (n: number): GearView => view({ ...Z15B_BREAK, iron_ingot: n }, { pickaxes: [{ name: "stone_pickaxe", left: 0.6 }] });
  const made = (n: number): string[] => (fix(() => earlyGearPlan(with_(n)).plan?.iron ?? []) as Array<{ item: string }>).map((m) => m.item);
  assert.deepEqual(made(2), ["iron_sword"], "2: no pickaxe of them");
  assert.deepEqual(made(3), ["iron_pickaxe"], "3: the pickaxe's");
  assert.deepEqual(made(4), ["iron_pickaxe"], "4: the pickaxe's 3, 1 left");
  assert.deepEqual(made(5), ["iron_pickaxe", "iron_sword"]);
  // The line: the pickaxe in this moment, the sword in the next (with the pickaxe carried), 5 and more alike.
  assert.deepEqual((line(() => earlyGearPlan(with_(5)).plan?.iron ?? []) as Array<{ item: string }>).map((m) => m.item), ["iron_pickaxe"]);
  // With an iron pickaxe carried, the gate's 10 at the first break: the sword alone, 8 left for the pickaxes.
  const first = view({ ...Z15B_BREAK, stone_pickaxe: 0, iron_pickaxe: 1, iron_ingot: 10 }, { pickaxes: [{ name: "iron_pickaxe", left: 0.6 }] });
  const b = fix(() => ironBudget(allOf(first)));
  assert.deepEqual(b.now.map((u) => u.item), ["iron_sword"]);
  assert.equal(10 - b.spent, IRON_RESERVE_LINE);
  // Renewals before it as ever: a worn iron piece to make again keeps the sword out of the order.
  assert.deepEqual(fix(() => ironOrder(allOf(first), [{ item: "iron_boots", cost: 4, slot: "feet", renew: true }])).map((u) => u.item), ["iron_boots"]);
  // Anything else missing too (no shield, say): the sword waits as on the line.
  assert.ok(!fix(() => ironOrder({ ...allOf(with_(5)), shield: 0 })).some((u) => u.item === "iron_sword"));
});

// ---- the replay of the reserve's ingots through each run (the trace's events, the reserve's own rules on the 10) ----

/** An event that spent ingots: who, and how many (a spare pickaxe made only while the spare rule's hold-back leaves 3). */
type Spend = { at: number; what: string; ingots: number; spare?: true };
/** z15g-s9 from 81.1 min (11 ingots in the overworld, after its smelts): the spare iron pickaxe (early_gear, 91.9), the walks'
 * iron pickaxes in the Nether (pickaxe_first, 114.0 and 134.1), the model's iron sword (168.6, the first at 2 %). */
const Z15G_SPENDS: Spend[] = [
  { at: 91.9, what: "spare iron pickaxe", ingots: 3, spare: true },
  { at: 114.0, what: "iron pickaxe (none carried)", ingots: 3 },
  { at: 134.1, what: "iron pickaxe (none carried)", ingots: 3 },
  { at: 168.6, what: "the model's iron sword", ingots: 2 }
];
/** z15b-s2 from 121.4 min (11 ingots at its way in): the spare iron pickaxe (126.4), the model's iron sword (167.8), an iron
 * pickaxe (none to use, 176.7), the model's 2 shields (189.2). */
const Z15B_SPENDS: Spend[] = [
  { at: 126.4, what: "spare iron pickaxe", ingots: 3, spare: true },
  { at: 167.8, what: "the model's iron sword", ingots: 2 },
  { at: 176.7, what: "iron pickaxe (no pickaxe to use)", ingots: 3 },
  { at: 189.2, what: "the model's 2 shields", ingots: 2 }
];
function replay(start: number, spends: Spend[], reserve: number): number {
  let n = start;
  for (const s of spends) {
    if (s.spare && n - reserve < s.ingots) continue;
    if (n >= s.ingots) n -= s.ingots;
  }
  return n;
}

test("16b the replay: at the second sword's break the line had 0 (z15g-s9) and 1 (z15b-s2); with the 10 held, 3 and 4", () => {
  assert.equal(replay(11, Z15G_SPENDS, IRON_RESERVE_LINE), 0, "z15g-s9 at 230.4, as the trace");
  assert.equal(replay(11, Z15B_SPENDS, IRON_RESERVE_LINE), 1, "z15b-s2 at 216.4, as the trace");
  const g = replay(11, Z15G_SPENDS, IRON_RESERVE);
  const b = replay(11, Z15B_SPENDS, IRON_RESERVE);
  assert.deepEqual([g, b], [3, 4]);
  // What the body makes at the break of them: arm_up (a blaze at hand in both runs) an iron sword at once.
  assert.equal(armingPlan(fakeBot({ ...Z15G_BREAK, iron_ingot: g }))?.sword, "iron_sword");
  assert.equal(armingPlan(fakeBot({ ...Z15B_BREAK, iron_ingot: b }))?.sword, "iron_sword");
});
