// Round 12x, the iron sword in the iron budget (docs/phases/12x.md), without a server. z11t-s4 (the line f73954b) had the
// full iron set from 88 min, a stone sword the whole run (163 min), and raw iron from 133 min (36 at the portal), never
// smelted: the budget wanted nothing more and betterSword.ts makes a sword of ingots alone. Since 12x the iron sword is the
// budget's last thing, wanted only once nothing before it is missing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ironBudget, ironOrder, ironToSmelt } from "./ironBudget";
import { PLACE_MIN, judgeCook, placeMinFor, rawCarried, type CookWatchState } from "./cook";
import { earlyGearPlan, type GearView } from "./earlyGear";
import { netherKitCheck } from "./netherKit";
import { fullKit } from "./plainCrowd";
import { ironReserveKnobs } from "./ironBudget";
import { swordKnobs } from "./swordBreak";

// 14s: these pin the line's smelting (the budget's things only); the reserve's ingots (ironBudget.ts IRON_RESERVE) on top are ironReserve14s.test.ts's.
ironReserveKnobs.reserve = false;

// 16i: pinned on the line's order (swordKnobs.first off: the iron pickaxe before a missing sword), the order this round's cases
// were measured with; the sword first with no usable sword is swordBreak16i.test.ts's.
swordKnobs.first = false;

/** z11t-s4 at 133.3 min (its state record; worn pieces counted among the items as the budget reads them). */
const Z11T_133 = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, golden_helmet: 1, shield: 1, stone_sword: 1, iron_pickaxe: 1, stone_pickaxe: 2, water_bucket: 1, flint_and_steel: 1, raw_iron: 6, coal: 15, cobblestone: 264, oak_log: 9, stick: 2, crafting_table: 1, cooked_mutton: 7 };
/** At the portal, 161 min: 36 raw iron, 3 shields. */
const Z11T_161 = { ...Z11T_133, raw_iron: 36, shield: 3, oak_boat: 2, cobbled_deepslate: 107 };

const WORN = { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" } as const;
function carriedOf(all: Record<string, number>): Record<string, number> {
  const c = { ...all };
  for (const piece of Object.values(WORN)) c[piece] = (c[piece] ?? 1) - 1;
  c.shield = (c.shield ?? 1) - 1;
  return c;
}
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...WORN }, offHand: "shield", carried, tableNear: true, free: 6, wornLeft: {}, pickaxes: [{ name: "iron_pickaxe", left: 0.5 }, { name: "stone_pickaxe", left: 0.9 }, { name: "stone_pickaxe", left: 0.9 }], dimension: "overworld", ...more });

test("12x: z11t-s4 at 133 and 161 min: the iron sword the budget's one thing, its 2 raw iron smelted first", () => {
  assert.deepEqual(ironOrder(Z11T_133).map((u) => [u.item, u.cost, u.slot]), [["iron_sword", 2, undefined]]);
  assert.equal(ironToSmelt(Z11T_133), 2);
  assert.deepEqual(rawCarried({ ...Z11T_133, beef: 3 })[0], { name: "raw_iron", count: 2 });
  assert.equal(ironToSmelt(Z11T_161), 2, "the portal's 36: still only the sword's 2");
  // The ingots out of the furnace: made now.
  assert.deepEqual(ironBudget({ ...Z11T_133, raw_iron: 4, iron_ingot: 2 }).now.map((u) => u.item), ["iron_sword"]);
  // Before: the line's budget wanted nothing here (no ingots, so betterSword.ts had none to spare).
  assert.equal(ironToSmelt({ ...Z11T_133, iron_sword: 1 }), 0);
});

test("12x: the sword only once nothing before it is missing; diamond counts; the order before it as before", () => {
  // The order up to the helmet unchanged, no sword in it while anything before it is missing.
  assert.deepEqual(ironOrder({}).map((u) => u.item), ["iron_pickaxe", "shield", "iron_chestplate", "iron_boots", "bucket", "iron_leggings", "iron_helmet"]);
  assert.ok(!ironOrder({ ...Z11T_133, iron_helmet: 0 }).some((u) => u.item === "iron_sword"), "the helmet first");
  // Not passed over to: early iron (6 raw, a stone pickaxe) covers the iron pickaxe and the shield; the 2 left wait for
  // the chestplate, none goes to a sword.
  const early = ironBudget({ stone_pickaxe: 1, stone_sword: 1, raw_iron: 6 });
  assert.deepEqual(early.covered.map((u) => u.item), ["iron_pickaxe", "shield"]);
  assert.equal(ironToSmelt({ stone_pickaxe: 1, stone_sword: 1, raw_iron: 6 }), 4);
  // A worn piece to make again comes first, the sword after it.
  assert.deepEqual(ironOrder(Z11T_133, [{ item: "iron_boots", cost: 4, slot: "feet", renew: true }]).map((u) => u.item), ["iron_boots"]);
  // An iron sword or better carried: none.
  for (const sword of ["iron_sword", "diamond_sword", "netherite_sword"]) assert.deepEqual(ironOrder({ ...Z11T_133, [sword]: 1 }), [], sword);
  // No sword at all: the iron one too.
  assert.deepEqual(ironOrder({ ...Z11T_133, stone_sword: 0 }).map((u) => u.item), ["iron_sword"]);
});

test("12x: the quiet moment makes it of the 2 ingots (a stick carried; else sticks first), carried, not worn", () => {
  const two = earlyGearPlan(view(carriedOf({ ...Z11T_133, raw_iron: 4, iron_ingot: 2 })));
  assert.ok(two.plan, two.why);
  assert.deepEqual(two.plan.iron, [{ item: "iron_sword", cost: 2, sticks: false }]);
  assert.match(two.why, /the iron budget \(2 iron ingots, 4 raw iron\): an iron_sword \(2\) made/);
  // No stick: sticks first, of the planks of a log.
  const noStick = earlyGearPlan(view(carriedOf({ ...Z11T_133, raw_iron: 4, iron_ingot: 2, stick: 0 })));
  assert.deepEqual(noStick.plan?.iron?.map((m) => [m.item, m.sticks, m.planksFrom?.planks]), [["iron_sword", true, "oak_planks"]]);
  // No wood for a stick at all: not now.
  const noWood = earlyGearPlan(view(carriedOf({ ...Z11T_133, raw_iron: 4, iron_ingot: 2, stick: 0, oak_log: 0 })));
  assert.deepEqual(noWood.plan?.iron ?? [], []);
  // 1 ingot: waits for the second.
  assert.deepEqual(earlyGearPlan(view(carriedOf({ ...Z11T_133, raw_iron: 5, iron_ingot: 1 }))).plan?.iron ?? [], []);
});

test("12x: the Nether's gate as before (a stone sword passes); with the sword the full kit", () => {
  const kitView = { worn: { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, items: { ...Z11T_161, golden_helmet: 1, iron_helmet: 1, cooked_chicken: 10, melon_slice: 24 } };
  assert.deepEqual(netherKitCheck(kitView).missing, []);
  assert.equal(fullKit({ weapon: "stone_sword", armour: 15, shield: true }), false);
  assert.equal(fullKit({ weapon: "iron_sword", armour: 15, shield: true }), true);
});

const watch = (over: Partial<CookWatchState>): CookWatchState => ({ mode: "on", dimension: "overworld", busy: false, calls: [], free: true, fighting: false, caged: false, wet: false, riding: false, now: 1_000_000, quietUntil: 0, cutQuietUntil: 0, load: null, loadDistance: Infinity, raw: 0, stationNear: false, canStart: true, stayed: true, towardLeft: false, unsafe: () => null, ...over });

test("12x: the cook watcher sets a furnace up for the sword's 2 raw iron (PLACE_MIN is 3), only when the sword is all the budget wants", () => {
  assert.equal(PLACE_MIN, 3);
  assert.equal(placeMinFor(Z11T_133), 2);
  assert.equal(placeMinFor(Z11T_161), 2);
  // The ingots there already, an iron sword carried, early iron, the helmet still wanted: PLACE_MIN as before.
  assert.equal(placeMinFor({ ...Z11T_133, iron_ingot: 2 }), PLACE_MIN);
  assert.equal(placeMinFor({ ...Z11T_133, iron_sword: 1 }), PLACE_MIN);
  assert.equal(placeMinFor({ stone_pickaxe: 1, stone_sword: 1, raw_iron: 6 }), PLACE_MIN);
  assert.equal(placeMinFor({ ...Z11T_133, iron_helmet: 0, raw_iron: 2 }), PLACE_MIN);
  // The watcher's judgement: 2 raw (the sword's), no station near, one to be had: started with the sword's minimum only.
  assert.equal(judgeCook(watch({ raw: 2 })), null, "the line: too few to place one for");
  assert.equal(judgeCook(watch({ raw: 2, placeMin: 2 }))?.what, "start");
  assert.equal(judgeCook(watch({ raw: 1, placeMin: 2 })), null);
});
