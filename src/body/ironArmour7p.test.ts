// Round 7p, iron armour from the raw iron carried (docs/phases/7p.md, section 7), without a server: the one iron budget
// (ironBudget.ts), what the cook watcher smelts for it (cook.ts: first, in a furnace only), and the quiet moment's two
// tiers (earlyGear.ts: 7f's first, then the budget's things).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ironBudget, ironOrder, ironToSmelt } from "./ironBudget";
import { rawCarried, smeltedOf, stationPlan } from "./cook";
import { earlyGearPlan, type GearView } from "./earlyGear";
import { ironReserveKnobs } from "./ironBudget";
import { swordKnobs } from "./swordBreak";

// 14s: these pin the line's smelting (the budget's things only); the reserve's ingots (ironBudget.ts IRON_RESERVE) on top are ironReserve14s.test.ts's.
ironReserveKnobs.reserve = false;

// 16i: pinned on the line's order (swordKnobs.first off: the iron pickaxe before a missing sword), the order this round's cases
// were measured with; the sword first with no usable sword is swordBreak16i.test.ts's.
swordKnobs.first = false;

/** z1w-s4 at 19.6 min to its death (27.9): an iron pickaxe, a shield, no armour, 18 raw iron, no bucket (its state records). */
const Z1W_S4 = { iron_pickaxe: 1, shield: 1, raw_iron: 18, oak_log: 5, birch_log: 2, oak_planks: 2, stick: 3, cobbled_deepslate: 116, raw_gold: 6, raw_copper: 5 };

test("7p: the iron budget's order: worn pieces, the pickaxe, the shield, the chestplate and boots, the bucket, the leggings, the helmet", () => {
  assert.deepEqual(
    ironOrder({}).map((u) => [u.item, u.cost]),
    [
      ["iron_pickaxe", 3],
      ["shield", 1],
      ["iron_chestplate", 8],
      ["iron_boots", 4],
      ["bucket", 3],
      ["iron_leggings", 7],
      ["iron_helmet", 5]
    ]
  );
  // What is there is not wanted again; diamond counts as iron. 7v: a golden helmet is no iron one (the Nether's head):
  // the iron helmet is still made, last.
  assert.deepEqual(ironOrder({ iron_pickaxe: 1, shield: 1, diamond_chestplate: 1, water_bucket: 1, golden_helmet: 1 }).map((u) => u.item), ["iron_boots", "iron_leggings", "iron_helmet"]);
  // A worn piece made again comes first.
  assert.equal(ironOrder({}, [{ item: "iron_boots", cost: 4, slot: "feet", renew: true }])[0].renew, true);
});

test("7p: z1w-s4's 18 raw iron: the chestplate, the boots and the bucket wanted (15), the leggings passed over, all smelted first", () => {
  const b = ironBudget(Z1W_S4);
  assert.deepEqual(b.covered.map((u) => u.item), ["iron_chestplate", "iron_boots", "bucket"]);
  assert.equal(b.wanted, 15);
  assert.deepEqual(b.now, [], "no ingots yet: nothing to make now");
  assert.equal(ironToSmelt(Z1W_S4), 15);
  // The server test's kit: 20 raw iron, a stone pickaxe: the iron pickaxe and the shield first.
  const t = { stone_pickaxe: 1, stone_sword: 1, raw_iron: 20, oak_log: 10, oak_planks: 8, cobblestone: 16 };
  assert.deepEqual(ironBudget(t).covered.map((u) => u.item), ["iron_pickaxe", "shield", "iron_chestplate", "iron_boots", "bucket"]);
  assert.equal(ironToSmelt(t), 19);
  // Ingots as they come out of the furnace (the rest still in it counts as raw iron: earlyGear.ts's view.smelting):
  // made in the order, up to the first the ingots do not cover yet.
  const half = { ...t, raw_iron: 10, iron_ingot: 9 };
  assert.deepEqual(ironBudget(half).now.map((u) => u.item), ["iron_pickaxe", "shield"], "the chestplate waits for its 8");
  // With none left to smelt the chestplate cannot be had: passed over for the boots.
  assert.deepEqual(ironBudget({ ...half, raw_iron: 0 }).now.map((u) => u.item), ["iron_pickaxe", "shield", "iron_boots"]);
  assert.deepEqual(ironBudget({ ...half, iron_pickaxe: 1, shield: 1, iron_ingot: 12 }).now.map((u) => u.item), ["iron_chestplate", "iron_boots"]);
  // All of the kit there and an iron sword: nothing smelted. 12x: without an iron sword, its 2 (the last thing).
  const kit = { raw_iron: 30, iron_pickaxe: 1, shield: 1, iron_chestplate: 1, iron_boots: 1, bucket: 1, iron_leggings: 1, iron_helmet: 1 };
  assert.equal(ironToSmelt({ ...kit, iron_sword: 1 }), 0);
  assert.equal(ironToSmelt({ ...kit, stone_sword: 1 }), 2);
});

test("7p: the cook watcher smelts the budget's raw iron first, in a furnace only; beside the model's own smelt food only", () => {
  // 11s: then the raw gold the first golden helmet wants (5 of z1w-s4's 6), the food after.
  assert.deepEqual(rawCarried({ ...Z1W_S4, beef: 5 }), [
    { name: "raw_iron", count: 15 },
    { name: "raw_gold", count: 5 },
    { name: "beef", count: 5 }
  ]);
  assert.deepEqual(rawCarried({ ...Z1W_S4, beef: 5, golden_helmet: 1 }), [
    { name: "raw_iron", count: 15 },
    { name: "beef", count: 5 }
  ]);
  assert.deepEqual(rawCarried({ ...Z1W_S4, beef: 5 }, { ores: false }), [{ name: "beef", count: 5 }]);
  assert.equal(smeltedOf("raw_iron"), "iron_ingot");
  assert.equal(smeltedOf("beef"), "cooked_beef");
  // A smoker near, carried or made: for food; for the ore a furnace (made of 8 cobblestone here).
  const inv = { cobblestone: 16, oak_log: 8, smoker: 1, raw_iron: 15 };
  assert.deepEqual(stationPlan(inv, { smoker: true, furnace: false, table: true }, 15), { how: "near", kind: "smoker" });
  assert.deepEqual(stationPlan(inv, { smoker: true, furnace: false, table: true }, 15, true), { how: "craft", table: "near", stone: "cobblestone" });
  assert.deepEqual(stationPlan({ cobblestone: 16, oak_log: 8 }, { smoker: false, furnace: true, table: false }, 15, true), { how: "near", kind: "furnace" });
});

const BARE = { head: null, torso: null, legs: null, feet: null };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, ...more });

test("7p: the quiet moment's tiers: 7f's first alone, then the budget's things of the ingots (each piece put on)", () => {
  // Leather to make and a spare pickaxe to make: the leather alone (7f's moment as it was).
  const leather = earlyGearPlan(view({ stone_pickaxe: 1, cobblestone: 64, leather: 9, oak_planks: 10, crafting_table: 1 }, { pickaxes: [{ name: "stone_pickaxe", left: 1 }] }));
  assert.deepEqual(leather.plan?.leather.map((p) => p.item), ["leather_chestplate"]);
  assert.equal(leather.plan?.pickaxe ?? null, null);
  assert.deepEqual(leather.plan?.iron ?? [], []);
  // 12 ingots with the pickaxe and the shield there: the chestplate and the boots made and put on.
  // 19g: the kit's crafting table carried (without it, it is the moment's one thing: tableKit.ts).
  const twelve = earlyGearPlan(view({ iron_pickaxe: 1, iron_ingot: 12, oak_planks: 10, stick: 2, crafting_table: 1 }, { offHand: "shield", tableNear: true, pickaxes: [{ name: "iron_pickaxe", left: 1 }] }));
  assert.ok(twelve.plan, twelve.why);
  assert.deepEqual(twelve.plan.iron?.map((m) => [m.item, m.slot]), [
    ["iron_chestplate", "torso"],
    ["iron_boots", "feet"]
  ]);
  assert.equal(twelve.plan.bucket ?? null, null, "the bucket after them: 0 left");
  assert.match(twelve.why, /the iron budget \(12 iron ingots\): an iron_chestplate \(8\) made and put on, an iron_boots \(4\) made and put on/);
  // 3 ingots, a stone pickaxe, no shield: the iron pickaxe (sticks of the planks).
  const three = earlyGearPlan(view({ stone_pickaxe: 1, iron_ingot: 3, oak_planks: 10, crafting_table: 1 }, { tableNear: true, pickaxes: [{ name: "stone_pickaxe", left: 1 }] }));
  assert.deepEqual(three.plan?.iron?.map((m) => [m.item, m.sticks]), [["iron_pickaxe", true]]);
  // 4 ingots, a stone pickaxe, no shield: the shield first (7f's tier), the pickaxe the next moment.
  const four = earlyGearPlan(view({ stone_pickaxe: 1, iron_ingot: 4, oak_planks: 10, crafting_table: 1 }, { tableNear: true, pickaxes: [{ name: "stone_pickaxe", left: 1 }] }));
  assert.ok(four.plan?.shield);
  assert.deepEqual(four.plan?.iron ?? [], []);
  // A bucket wanted before the leggings, after the chestplate and boots: with 3 ingots and the rest there, the bucket.
  const bucket = earlyGearPlan(view({ iron_pickaxe: 1, iron_ingot: 3, iron_chestplate: 0 }, { offHand: "shield", tableNear: true, worn: { ...BARE, torso: "iron_chestplate", feet: "iron_boots" }, pickaxes: [{ name: "iron_pickaxe", left: 1 }] }));
  assert.equal(bucket.plan?.bucket?.make, true);
});
