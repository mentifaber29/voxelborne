import assert from "node:assert/strict";
import { test } from "node:test";
import { bestCarried, earlyGearPlan, gearAgainAfter, leatherPlan, pointsOf, shieldPlan, wearPlan, type GearView } from "./earlyGear";
import { armourOf, cautionFor } from "./caution";
import { shieldWoodKnobs } from "./shieldWood";
import { armourPoints } from "./endermen";
import { tableKitKnobs } from "./tableKit";

const BARE = { head: null, torso: null, legs: null, feet: null };

/** z1o-s1 at 14.4 min (the trace's state record), 70 s before its death: bare, a stone sword, 9 leather, a table carried. */
const Z1O_S1: Record<string, number> = {
  oak_log: 4,
  oak_planks: 10,
  stick: 1,
  cooked_beef: 8,
  coal: 16,
  chicken: 1,
  rabbit_hide: 1,
  rabbit_foot: 1,
  rabbit: 1,
  gray_wool: 1,
  oak_sapling: 1,
  wooden_pickaxe: 1,
  cooked_porkchop: 26,
  wooden_axe: 1,
  beef: 8,
  flint: 1,
  gravel: 4,
  stone_pickaxe: 1,
  smoker: 1,
  cobblestone: 66,
  stone_sword: 1,
  mutton: 4,
  white_wool: 2,
  crafting_table: 1,
  leather: 9
};

/** z1n-s5 at 10.0 min, 50 s before its death: bare, 4 leather, 26 spruce planks, a table carried. */
const Z1N_S5: Record<string, number> = {
  spruce_log: 2,
  spruce_planks: 26,
  cooked_rabbit: 1,
  cooked_beef: 4,
  raw_copper: 9,
  diorite: 5,
  stick: 7,
  dirt: 8,
  leather: 4,
  wooden_axe: 1,
  coal: 6,
  gravel: 2,
  cobblestone: 175,
  crafting_table: 1,
  andesite: 1,
  mossy_cobblestone: 13,
  stone_pickaxe: 1,
  stone_sword: 1,
  smoker: 1
};

const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, ...more });

test("7f: z1o-s1's 9 leather make the tunic (3 points, over a cap and boots' 2), the table carried", () => {
  const { plan, why } = earlyGearPlan(view(Z1O_S1, { free: 11 }));
  assert.ok(plan, why);
  assert.deepEqual(plan.leather.map((p) => p.item), ["leather_chestplate"]);
  assert.equal(plan.shield, null);
  assert.deepEqual(plan.wear, []);
  assert.match(why, /nothing worn on the torso, 9 leather carried: a leather_chestplate \(8\) made and worn/);
  // The cap and the boots would be 2 points of the same 9.
  assert.ok(pointsOf("leather_chestplate", "torso") > pointsOf("leather_helmet", "head") + pointsOf("leather_boots", "feet"));
});

test("7f: z1n-s5's 4 leather make the boots", () => {
  assert.deepEqual(leatherPlan(view(Z1N_S5)).pieces.map((p) => p.item), ["leather_boots"]);
});

test("7f: the leather order: tunic, leggings, cap, boots, whatever the leather covers; slots worn or with a piece carried skipped", () => {
  const made = (leather: number, more: Partial<GearView> = {}, carried: Record<string, number> = {}): string[] =>
    leatherPlan(view({ leather, crafting_table: 1, ...carried }, more)).pieces.map((p) => p.item);
  assert.deepEqual(made(24), ["leather_chestplate", "leather_leggings", "leather_helmet", "leather_boots"]);
  assert.deepEqual(made(15), ["leather_chestplate", "leather_leggings"]);
  assert.deepEqual(made(13), ["leather_chestplate", "leather_helmet"]);
  assert.deepEqual(made(12), ["leather_chestplate", "leather_boots"]);
  assert.deepEqual(made(7), ["leather_leggings"]);
  assert.deepEqual(made(5), ["leather_helmet"]);
  assert.deepEqual(made(3), []);
  // An iron chestplate worn: the leggings first; one carried (worn by wearPlan): the same.
  assert.deepEqual(made(9, { worn: { ...BARE, torso: "iron_chestplate" } }), ["leather_leggings"]);
  assert.deepEqual(made(9, {}, { iron_chestplate: 1 }), ["leather_leggings"]);
  // A golden helmet worn, an elytra worn: their slots are not empty.
  assert.deepEqual(made(9, { worn: { head: "golden_helmet", torso: "elytra", legs: null, feet: null } }), ["leather_leggings"]);
  // No table near, none carried, no wood: nothing; a table near: made.
  assert.deepEqual(leatherPlan(view({ leather: 9 })).pieces, []);
  assert.deepEqual(leatherPlan(view({ leather: 9 }, { tableNear: true })).pieces.map((p) => p.item), ["leather_chestplate"]);
  assert.deepEqual(leatherPlan(view({ leather: 9, oak_log: 1 })).pieces.map((p) => p.item), ["leather_chestplate"]);
  // Room: no free slot, nothing (the leather not used up); 8 leather used up by the tunic: its slot is the tunic's.
  assert.deepEqual(leatherPlan(view({ leather: 9, crafting_table: 1 }, { free: 0 })).pieces, []);
  assert.deepEqual(leatherPlan(view({ leather: 8, crafting_table: 1 }, { free: 0 })).pieces.map((p) => p.item), ["leather_chestplate"]);
  // A table to be made takes a slot after: one free slot is not enough then.
  assert.deepEqual(leatherPlan(view({ leather: 9, oak_planks: 8 }, { free: 1 })).pieces, []);
  assert.deepEqual(leatherPlan(view({ leather: 9, oak_planks: 8 }, { free: 2 })).pieces.map((p) => p.item), ["leather_chestplate"]);
});

test("7f: the iron's order: the first shield from 4 ingots without an iron pickaxe (its 3 kept), from 1 with one", () => {
  const wood = { oak_planks: 10, crafting_table: 1 };
  assert.equal(shieldPlan(view({ ...wood, iron_ingot: 3 })).plan, null);
  assert.match(shieldPlan(view({ ...wood, iron_ingot: 3 })).why, /3 iron ingots kept for the iron pickaxe/);
  assert.equal(shieldPlan(view({ ...wood, iron_ingot: 4 })).plan?.kind, "oak");
  assert.match(shieldPlan(view({ ...wood, iron_ingot: 4 })).why, /4 iron ingots carried \(3 left for the iron pickaxe\)/);
  assert.equal(shieldPlan(view({ ...wood, iron_ingot: 1, iron_pickaxe: 1 })).plan?.kind, "oak");
  assert.equal(shieldPlan(view({ ...wood, iron_ingot: 1, diamond_pickaxe: 1 })).plan?.kind, "oak");
  assert.equal(shieldPlan(view({ ...wood, iron_ingot: 2, stone_pickaxe: 1 })).plan, null);
  assert.equal(shieldPlan(view({ ...wood, iron_pickaxe: 1 })).plan, null);
  // A shield carried or in the off hand: none made (later shields are the kit's).
  assert.equal(shieldPlan(view({ ...wood, iron_ingot: 9, shield: 1 })).plan, null);
  assert.equal(shieldPlan(view({ ...wood, iron_ingot: 9 }, { offHand: "shield" })).plan, null);
});

test("7f: the shield's planks: 6 of one kind, made of its logs if need be; a table to hand; room", () => {
  // 3 oak and 4 spruce planks: of no one kind; a spruce log makes it up (4 more spruce).
  const mixed = shieldPlan(view({ iron_ingot: 4, oak_planks: 3, spruce_planks: 4, spruce_log: 1, crafting_table: 1 }));
  assert.deepEqual(mixed.plan?.planksFrom, { log: "spruce_log", planks: "spruce_planks", count: 4 });
  // 18j (shieldWood.ts shieldWoodKnobs.mixed): the line asked for one kind; the fix takes 6 of the 7 mixed planks (the fewest kinds first).
  shieldWoodKnobs.mixed = false;
  assert.equal(shieldPlan(view({ iron_ingot: 4, oak_planks: 3, spruce_planks: 4, crafting_table: 1 })).plan, null);
  shieldWoodKnobs.mixed = true;
  assert.deepEqual(shieldPlan(view({ iron_ingot: 4, oak_planks: 3, spruce_planks: 4, crafting_table: 1 })).plan?.mixed, [["oak", 3], ["spruce", 3]]);
  // Logs only: two of them (8 planks), the table made of what is left (2 planks: not enough) or of a third log.
  assert.equal(shieldPlan(view({ iron_ingot: 4, birch_log: 2 })).plan, null);
  assert.deepEqual(shieldPlan(view({ iron_ingot: 4, birch_log: 3 })).plan?.planksFrom, { log: "birch_log", planks: "birch_planks", count: 8 });
  // Crimson planks make one too (no boat, but a shield).
  assert.equal(shieldPlan(view({ iron_ingot: 4, crimson_planks: 6 }, { tableNear: true })).plan?.kind, "crimson");
  // Room: none free, the ingots and planks not used up: nothing; the last 6 planks used up: their slot for it.
  assert.equal(shieldPlan(view({ iron_ingot: 4, oak_planks: 10, crafting_table: 1 }, { free: 0 })).plan, null);
  assert.equal(shieldPlan(view({ iron_ingot: 4, oak_planks: 6, crafting_table: 1 }, { free: 0 })).plan?.kind, "oak");
});

test("7f: what is carried goes on: empty slots, a better piece over a worse, never over gold or what is no armour; the shield into an empty off hand", () => {
  const steps = (carried: Record<string, number>, more: Partial<GearView> = {}): string[] => wearPlan(view(carried, more)).map((w) => `${w.slot}:${w.item}`);
  assert.deepEqual(steps({ iron_chestplate: 1, leather_helmet: 1, shield: 1 }), ["head:leather_helmet", "torso:iron_chestplate", "off-hand:shield"]);
  // Over leather, iron; over iron, nothing of iron's points; over gold, nothing; over an elytra, nothing.
  assert.deepEqual(steps({ iron_chestplate: 1 }, { worn: { ...BARE, torso: "leather_chestplate" } }), ["torso:iron_chestplate"]);
  assert.deepEqual(steps({ golden_chestplate: 1 }, { worn: { ...BARE, torso: "chainmail_chestplate" } }), []);
  assert.deepEqual(steps({ iron_boots: 1 }, { worn: { ...BARE, feet: "golden_boots" } }), []);
  assert.deepEqual(steps({ diamond_chestplate: 1 }, { worn: { ...BARE, torso: "elytra" } }), []);
  assert.deepEqual(steps({ iron_helmet: 1 }, { worn: { ...BARE, head: "carved_pumpkin" } }), []);
  // The off hand holding something else: left.
  assert.deepEqual(steps({ shield: 1 }, { offHand: "totem_of_undying" }), []);
  // 7v: by points and the material, iron before gold (the golden helmet's place is the world's rule: headStep, ironHelmet7v.test.ts).
  assert.equal(bestCarried({ iron_helmet: 1, golden_helmet: 1 }, "head"), "iron_helmet");
  assert.equal(bestCarried({ diamond_helmet: 1, golden_helmet: 1 }, "head"), "diamond_helmet");
  // Copper reads as its points (2, 4, 3, 1), over leather.
  assert.equal(bestCarried({ leather_helmet: 1, copper_helmet: 1 }, "head"), "copper_helmet");
  assert.deepEqual(steps({ leather_helmet: 1 }, { worn: { ...BARE, head: "copper_helmet" } }), []);
  assert.equal(bestCarried({ netherite_chestplate: 1, diamond_chestplate: 1 }, "torso"), "netherite_chestplate");
  assert.equal(bestCarried({ turtle_helmet: 1, leather_helmet: 1 }, "head"), "turtle_helmet");
});

test("7f: the whole plan: wear first, the shield, then leather; nothing to do, nothing", () => {
  const { plan, why } = earlyGearPlan(view({ ...Z1O_S1, iron_ingot: 4, iron_boots: 1 }, { free: 9 }));
  assert.ok(plan);
  assert.deepEqual(plan.wear.map((w) => w.item), ["iron_boots"]);
  assert.equal(plan.shield?.kind, "oak");
  assert.deepEqual(plan.leather.map((p) => p.item), ["leather_chestplate"]);
  assert.match(why, /an iron_boots carried put on; no shield, 4 iron ingots carried .*; nothing worn on the torso/);
  // 19g (tableKit.ts): the kit's crafting table carried; without it, it is the moment's one thing (of 4 of the planks).
  assert.equal(earlyGearPlan(view({ stone_sword: 1, oak_planks: 10, crafting_table: 1 })).plan, null);
  // 19g4 (tableKit.ts hold, the owner's word): the moment makes none; 19g's make with the knob off.
  const hold = tableKitKnobs.hold;
  try {
    tableKitKnobs.hold = false;
    const table = earlyGearPlan(view({ stone_sword: 1, oak_planks: 10 }));
    assert.deepEqual(table.plan?.table, { cut: null });
    assert.equal(table.why, "no crafting table carried, 10 planks: a crafting table made of 4 planks (the kit's table)");
    tableKitKnobs.hold = true;
    assert.equal(earlyGearPlan(view({ stone_sword: 1, oak_planks: 10 })).plan, null, "19g4: the wood kept as it is");
  } finally {
    tableKitKnobs.hold = hold;
  }
});

test("7f: the caution reads leather as little: a full set (7) is still none; with a shield the tunic makes part (8); a shield alone none", () => {
  const leather = ["leather_helmet", "leather_chestplate", "leather_leggings", "leather_boots"];
  assert.equal(armourPoints(leather), 7);
  assert.equal(armourOf({ weapon: "stone_sword", armour: 7, shield: false }), "none");
  assert.equal(armourOf({ weapon: "stone_sword", armour: armourPoints([null, "leather_chestplate", null, null]), shield: true }), "part");
  assert.equal(armourOf({ weapon: "stone_sword", armour: 0, shield: true }), "none");
  // So the 6x rule (a bare bot's shooters lead a group) holds for leather alone, below ground too.
  assert.equal(cautionFor({ night: false, gear: { weapon: "stone_sword", armour: 7, shield: false } }).bareShooters, true);
  assert.equal(cautionFor({ night: false, gear: { weapon: "stone_sword", armour: 3, shield: true } }).bareShooters, false);
});

test("7f: the wait after failures (as an arming's)", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(gearAgainAfter), [0, 30000, 60000, 120000, 240000, 240000]);
});
