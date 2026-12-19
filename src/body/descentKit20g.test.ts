// 20g (docs/phases/20g.md, descentKit.ts): the End's wood and food checked before the way down to the stronghold. The kits
// are the traces' own at "over the start" (the state record then; a pickaxe's uses by the hotbar record's durability, whole
// when it was not on the hotbar): z20d-s5 (the case) and z19a-s1 (died in the End, 19k's case) are short; the wins z13e-s5,
// z15d-s4, z17h-s9, z18c-s3 and z20c-s3 go down at once; z18d-s5 (a win before 19k's gate) is short of food only.
// 20g2 (docs/phases/20g2.md): these are 20g's numbers, its line now: 300 to dig in (descentKitKnobs.dig off) and the arrows'
// way with one pickaxe only (descentKitKnobs.arrowsDig off); the owner's 400 and the arrows' dig-in are descentKit20g2.test.ts.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { endGateKnobs, type EndKitView } from "./endKit";
import { DESCENT_CUT_MS, DESCENT_DIG_USES_20G as DESCENT_DIG_USES, DESCENT_HOLD, DESCENT_SPARE_USES, DESCENT_WAY_MEALS, descentCutHolds, descentHoldWords, descentKitCheck, descentKitKnobs, descentRestockMark, descentShortWords } from "./descentKit";

const MAX: Record<string, number> = { wooden: 59, stone: 131, iron: 250, diamond: 1561 };

before(() => {
  descentKitKnobs.dig = false;
  descentKitKnobs.arrowsDig = false;
});
after(() => {
  descentKitKnobs.dig = true;
  descentKitKnobs.arrowsDig = true;
});

/** A view of a trace's kit: the pickaxes by the inventory's count, the hotbar's shares first (`dur`), whole after them. */
function kit(inv: Record<string, number>, dur: Record<string, number[]> = {}, food = 20): EndKitView {
  const pickaxes: Array<{ name: string; left: number; uses: number }> = [];
  for (const [name, n] of Object.entries(inv)) {
    if (!name.endsWith("_pickaxe")) continue;
    const shares = dur[name] ?? [];
    for (let i = 0; i < n; i++) {
      const left = shares[i] ?? 1;
      pickaxes.push({ name, left, uses: Math.round(left * MAX[name.split("_")[0]]) });
    }
  }
  const arrows = (inv.arrow ?? 0) + (inv.spectral_arrow ?? 0) + (inv.tipped_arrow ?? 0);
  return { pickaxes, carried: inv, arrows, food };
}

/** z20d-s5 at 419.6 min, over the start's column (12004, 62, 16486): no pickaxe, 1 stick, 24 arrows and a bow, 17 meals. */
const Z20D = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, terracotta: 13, nether_bricks: 2, granite: 20, shield: 2, feather: 28, brown_wool: 3, furnace: 1, arrow: 24, string: 8, blaze_rod: 1, iron_ingot: 1, bone: 10, warped_roots: 3, stick: 1, rotten_flesh: 9, flint: 1, blackstone: 2, wheat_seeds: 2, cooked_beef: 1, soul_sand: 9, gold_ingot: 1, orange_terracotta: 1, crafting_table: 1, gold_nugget: 8, cooked_porkchop: 16, golden_helmet: 1, cobbled_deepslate: 9, stone_sword: 1, water_bucket: 1, bow: 1, chicken: 2, sandstone: 3, rabbit: 5, netherrack: 46, ender_eye: 16 };
/** z19a-s1 at 305.1 (e8efd24d): one stone pickaxe at 57 %, 2 planks and 1 stick, 17 arrows and no bow, 9 meals, 218 blocks. */
const Z19A = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, warped_roots: 10, white_dye: 1, warped_nylium: 5, iron_ingot: 1, jungle_door: 3, oak_planks: 2, coal: 7, crafting_table: 2, feather: 7, flint_and_steel: 1, furnace: 1, nether_brick_fence: 2, jungle_boat: 1, golden_helmet: 1, cooked_porkchop: 9, moss_block: 9, string: 3, arrow: 17, gravel: 16, warped_fungus: 1, diorite: 2, rotten_flesh: 4, soul_soil: 8, gray_wool: 2, soul_sand: 19, ender_eye: 13, leather: 2, water_bucket: 1, netherrack: 40, stone_sword: 1, stick: 1, cobblestone: 146, cobbled_deepslate: 3, stone_pickaxe: 1, shield: 1 };
const Z13E = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, feather: 4, furnace: 1, spruce_door: 3, blaze_powder: 2, coal: 11, spruce_log: 1, golden_helmet: 1, bone: 1, stick: 1, flint_and_steel: 1, spruce_planks: 5, cooked_porkchop: 30, bow: 1, gravel: 16, raw_gold: 19, warped_nylium: 6, arrow: 23, white_wool: 2, oak_planks: 6, warped_wart_block: 5, cooked_beef: 3, oak_boat: 2, warped_fungus: 2, gold_ingot: 1, warped_roots: 9, wooden_pickaxe: 1, ender_eye: 12, polished_blackstone_bricks: 3, cooked_mutton: 3, water_bucket: 1, netherrack: 81, stone_sword: 1, shield: 1 };
const Z15D = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, oak_door: 3, cooked_porkchop: 39, ender_pearl: 1, netherrack: 75, coal: 16, birch_log: 1, oak_log: 1, cooked_beef: 7, gold_nugget: 4, crimson_roots: 3, golden_boots: 1, flint: 2, oak_planks: 3, birch_planks: 1, water_bucket: 1, gravel: 16, blaze_rod: 1, iron_ingot: 2, arrow: 2, bone: 2, blackstone: 1, crafting_table: 1, wooden_pickaxe: 1, warped_roots: 1, furnace: 1, ender_eye: 14, basalt: 4, stone_sword: 1, porkchop: 9, shield: 1 };
const Z17H = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 17, oak_log: 4, water_bucket: 1, oak_door: 3, crafting_table: 1, bone: 2, ender_pearl: 1, gold_nugget: 1, arrow: 6, flint: 2, raw_iron: 2, gravel: 16, golden_helmet: 1, furnace: 1, leaf_litter: 1, spider_eye: 1, soul_soil: 3, stick: 2, iron_ingot: 2, white_wool: 11, feather: 12, chicken: 3, soul_sand: 2, cobblestone: 7, crimson_roots: 1, oak_boat: 2, netherrack: 121, iron_pickaxe: 1, iron_sword: 1, dirt: 2, cooked_beef: 31, ender_eye: 14, shield: 1 };
const Z18C = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, feather: 7, ender_pearl: 2, stone_pickaxe: 5, oak_log: 2, stone_sword: 3, cobbled_deepslate: 1, stick: 3, gravel: 16, birch_door: 3, flint: 1, shield: 2, dark_oak_log: 1, spider_eye: 2, bone: 7, coal: 2, water_bucket: 1, string: 9, golden_helmet: 1, arrow: 34, gold_nugget: 6, cobblestone: 1, furnace: 1, cooked_beef: 10, birch_boat: 1, ender_eye: 13, netherrack: 19, cooked_porkchop: 11, crafting_table: 1, bow: 1 };
const Z18D = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, jungle_planks: 5, iron_pickaxe: 2, warped_roots: 13, wheat_seeds: 1, stick: 3, acacia_door: 3, black_wool: 1, oak_planks: 1, bamboo: 80, water_bucket: 1, blaze_powder: 4, warped_fungus: 1, bow: 2, coal: 16, iron_ingot: 12, gold_nugget: 22, feather: 12, glowstone_dust: 9, golden_helmet: 1, bone_meal: 1, warped_nylium: 4, arrow: 9, soul_sand: 5, shield: 2, leather: 1, ender_eye: 11, iron_sword: 1, cooked_porkchop: 7, melon_slice: 20, cobbled_deepslate: 11, flint_and_steel: 1, cobblestone: 3, oak_boat: 1 };
const Z20C = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 2, birch_door: 3, quartz: 1, gold_nugget: 23, feather: 25, rotten_flesh: 5, white_wool: 3, ender_pearl: 1, torch: 35, bow: 1, stick: 3, nether_brick_fence: 1, arrow: 20, iron_pickaxe: 2, stripped_oak_log: 4, string: 4, shield: 3, soul_sand: 2, bone: 8, golden_helmet: 1, spruce_boat: 2, netherrack: 149, nether_bricks: 1, water_bucket: 1, leather: 1, oak_log: 4, cooked_beef: 1, cooked_porkchop: 17, ender_eye: 13, iron_ingot: 15, iron_sword: 1 };

test("20g z20d-s5's kit at the descent: short of wood (no pickaxe, 1 stick, no wood; 28 arrows of what is carried) and of food (17 of 18)", () => {
  const c = descentKitCheck(kit(Z20D, {}, 15));
  assert.equal(c.short, true);
  assert.equal(c.arrows.way, false);
  assert.equal(c.arrows.made, 28, "24 arrows, 1 flint and 1 stick: 4 more");
  assert.equal(c.wood.short, true);
  assert.equal(c.wood.carried, 0);
  assert.equal(c.wood.makeable, 0, "1 stick makes no pickaxe");
  assert.equal(c.wood.bricks, 192 - 88, "88 of the pillar's blocks, as the gate counted them");
  assert.equal(c.wood.wanted, DESCENT_DIG_USES + 104 + DESCENT_SPARE_USES);
  assert.equal(c.wood.logs, 2, "2 logs: 8 planks, 17 sticks, 8 stone pickaxes");
  assert.equal(c.food.short, true);
  assert.equal(c.food.meals, 17);
  assert.equal(c.food.wanted, 12 + DESCENT_WAY_MEALS);
  assert.equal(c.food.raw, 7);
  const words = descentShortWords(c);
  assert.match(words, /^wood: the pickaxes carried have 0 uses and the sticks and wood carried make 0 more, 535 wanted \(about 300 to dig in, 104 stone bricks for the 192 blocks, a spare 131\); and no way of 32 arrows \(24 carried, 28 with what is carried\): 2 logs make the sticks for the pickaxes; food: 17 of 18 meals \(12 for the End's gate, 6 for the way there\), 7 raw carried$/);
  const hold = descentHoldWords(c, ["no tree in sight within 32 of (12004, 62, 16486)"]);
  assert.ok(hold.startsWith(DESCENT_HOLD));
  assert.match(hold, /Tried here: no tree in sight within 32/);
  assert.match(hold, /2 or more logs of trees/);
  assert.match(hold, /mc\.gatherFood\(\{ meals: 18 \}\)/);
  assert.match(hold, /then mc\.findStronghold\(\) again goes down$/);
});

test("20g z20d-s5's kit with 2 oak logs and a meal more: nothing short", () => {
  assert.equal(descentKitCheck(kit({ ...Z20D, oak_log: 2, cooked_porkchop: 17 })).short, false);
  const one = descentKitCheck(kit({ ...Z20D, oak_log: 1, cooked_porkchop: 17 }));
  assert.equal(one.wood.short, true, "1 log: 9 sticks, 4 stone pickaxes, 524 of 535");
  assert.equal(one.wood.makeable, 4 * 131);
  assert.equal(one.wood.logs, 1, "one log more");
  assert.equal(one.food.short, false);
});

test("20g z19a-s1's kit at the descent (died in the End): short of wood and of food", () => {
  const c = descentKitCheck(kit(Z19A, { stone_pickaxe: [0.57] }));
  assert.equal(c.arrows.way, false, "17 arrows and no bow");
  assert.equal(c.wood.bricks, 0, "218 blocks");
  assert.equal(c.wood.carried, 75);
  assert.equal(c.wood.makeable, 2 * 131, "2 planks and 1 stick: 5 sticks, 2 pickaxes");
  assert.equal(c.wood.wanted, DESCENT_DIG_USES + DESCENT_SPARE_USES);
  assert.equal(c.wood.short, true);
  assert.equal(c.wood.logs, 1);
  assert.equal(c.food.short, true);
  assert.equal(c.food.meals, 9);
});

test("20g the wins' kits at the descent go down at once; z18d-s5 (a win before 19k's gate, 11.6 meals into the End) short of food only", () => {
  for (const [name, view] of [
    ["z13e-s5", kit(Z13E, { wooden_pickaxe: [0.22] })],
    ["z15d-s4", kit(Z15D, { wooden_pickaxe: [0.95] }, 17)],
    ["z17h-s9", kit(Z17H, { iron_pickaxe: [0.29] })],
    ["z18c-s3", kit(Z18C)],
    ["z20c-s3", kit(Z20C, { iron_pickaxe: [0.43] })]
  ] as const) {
    const c = descentKitCheck(view);
    assert.equal(c.short, false, `${name}: ${descentShortWords(c)}`);
  }
  const d = descentKitCheck(kit(Z18D, { iron_pickaxe: [0.45] }, 18));
  assert.equal(d.wood.short, false);
  assert.equal(d.food.short, true);
  assert.equal(d.food.meals, 15);
  assert.equal(d.food.wanted, 18);
});

test("20g the arrows' way: 32 with a bow need no bricks, one pickaxe (19k2) and 4 meals for the gate; made of what is carried counts", () => {
  // 32 arrows and a bow, two iron pickaxes: no bricks, no uses counted (19k2: one pickaxe is enough); 10 meals.
  const arrows = descentKitCheck(kit({ ...Z20D, arrow: 32, iron_pickaxe: 2, cooked_porkchop: 9 }));
  assert.equal(arrows.arrows.way, true);
  assert.equal(arrows.wood.bricks, 0);
  assert.equal(arrows.wood.one, true);
  assert.equal(arrows.wood.wanted, 0);
  assert.equal(arrows.wood.short, false);
  assert.equal(arrows.food.wanted, 4 + DESCENT_WAY_MEALS);
  assert.equal(arrows.food.short, false, "10 meals");
  // The arrows made of what is carried: 24 and 2 flint, 2 feathers, 2 sticks.
  const made = descentKitCheck(kit({ ...Z20D, flint: 2, stick: 2, iron_pickaxe: 2 }));
  assert.equal(made.arrows.way, true);
  assert.equal(made.arrows.made, 32);
  // No bow: 3 string and 3 sticks more make one.
  const noBow = descentKitCheck(kit({ ...Z20D, bow: 0, flint: 2, stick: 5, iron_pickaxe: 2 }));
  assert.equal(noBow.arrows.way, true);
  assert.equal(descentKitCheck(kit({ ...Z20D, bow: 0, flint: 2, stick: 4, iron_pickaxe: 2 })).arrows.way, false, "a stick short of the bow");
  // 19k2: with the arrows and one stone pickaxe (even half worn) no wood; a worn one (under 15 %) is none.
  assert.equal(descentKitCheck(kit({ ...Z20D, arrow: 32, stone_pickaxe: 1 }, { stone_pickaxe: [0.5] })).wood.short, false);
  assert.equal(descentKitCheck(kit({ ...Z20D, arrow: 32, stone_pickaxe: 1 }, { stone_pickaxe: [0.1] })).wood.short, true);
  // With the arrows but no pickaxe and 1 stick (no wood): short of wood for one; 1 log makes it (9 sticks, the deepslate's heads).
  const noPick = descentKitCheck(kit({ ...Z20D, arrow: 32 }));
  assert.equal(noPick.arrows.way, true);
  assert.equal(noPick.wood.short, true);
  assert.equal(noPick.wood.one, true);
  assert.equal(noPick.wood.logs, 1);
  assert.match(descentShortWords(noPick), /^wood: no pickaxe of stone or better carried and none to make of the sticks and wood carried, one wanted beside the way of 32 arrows \(the End's gate\): 1 log makes the sticks for it$/);
  // ... and with 2 sticks more (3), a stone pickaxe of the deepslate carried: no wood.
  assert.equal(descentKitCheck(kit({ ...Z20D, arrow: 32, stick: 3 })).wood.short, false);
  // The gate's knob off (END_GATE_PICKAXE=off, 19k's gate): the arrows' way alone, no pickaxe wanted.
  endGateKnobs.onePickaxe = false;
  try {
    assert.equal(descentKitCheck(kit({ ...Z20D, arrow: 32 })).wood.short, false);
  } finally {
    endGateKnobs.onePickaxe = true;
  }
  // Arrows without a bow do not count (18n).
  assert.equal(descentKitCheck(kit({ ...Z20D, bow: 0, string: 0, arrow: 40 })).arrows.way, false);
});

test("20g the pickaxes enough: no wood wanted; the sticks carried make the rest", () => {
  assert.equal(descentKitCheck(kit({ ...Z20D, diamond_pickaxe: 1, cooked_porkchop: 18 })).short, false);
  // Two iron pickaxes (500) and 192 blocks: digging in and a spare (431).
  assert.equal(descentKitCheck(kit({ ...Z20D, iron_pickaxe: 2, netherrack: 150, cooked_porkchop: 18 })).wood.short, false);
  // One stone pickaxe and 8 sticks (4 pickaxes more of the stone dug): 655 of 535.
  assert.equal(descentKitCheck(kit({ ...Z20D, stone_pickaxe: 1, stick: 8 })).wood.short, false);
  // No crafting table and 3 planks: nothing is made of them.
  const noTable = descentKitCheck(kit({ ...Z20D, crafting_table: 0, oak_planks: 3, stick: 10 }));
  assert.equal(noTable.wood.makeable, 0);
  assert.equal(noTable.wood.short, true);
  // No pickaxe and no stone, iron or diamond for one: a wooden one first of the planks, then stone.
  const wood = descentKitCheck(kit({ crafting_table: 1, oak_planks: 7, cooked_beef: 20 }));
  assert.equal(wood.wood.makeable, 59 + 3 * 131, "3 planks for the head, 4 planks: 8 sticks, 2 for it, 6 for 3 stone ones");
});

test("20g food short only and wood short only", () => {
  const food = descentKitCheck(kit({ ...Z20D, iron_pickaxe: 1, diamond_pickaxe: 1 }));
  assert.equal(food.wood.short, false);
  assert.equal(food.food.short, true);
  assert.doesNotMatch(descentShortWords(food), /wood/);
  const wood = descentKitCheck(kit({ ...Z20D, cooked_porkchop: 30 }));
  assert.equal(wood.food.short, false);
  assert.equal(wood.wood.short, true);
  assert.doesNotMatch(descentShortWords(wood), /food/);
  // Raw meat is not counted (the gate counts cooked meals); mc.gatherFood cooks it first when it makes the meals.
  assert.equal(descentKitCheck(kit({ ...Z20D, iron_pickaxe: 1, diamond_pickaxe: 1, beef: 20 })).food.short, true);
});

test("20g a restock cut before its end (the 14i neighbour: the sea's dive cut by the air reflex) is not begun again with nothing more carried", () => {
  // 14i's kit at its column: 10 meals and 15 raw with no furnace or fuel to be had; the wood not short (an iron pickaxe and a diamond one).
  const at = descentKitCheck(kit({ ...Z20D, cooked_porkchop: 10, cooked_beef: 0, iron_pickaxe: 1, diamond_pickaxe: 1, porkchop: 15 }));
  assert.equal(at.food.short, true);
  const mark = descentRestockMark(at, 0);
  // No mark (the first call, or the last one ended): begun.
  assert.equal(descentCutHolds(undefined, at, 30_000), false);
  // Cut 30 s in, nothing more carried: the next call holds at once.
  assert.equal(descentCutHolds(mark, at, 30_000), true);
  // A meal more, or a pickaxe more: begun again.
  assert.equal(descentCutHolds(mark, descentKitCheck(kit({ ...Z20D, cooked_porkchop: 11, cooked_beef: 0, iron_pickaxe: 1, diamond_pickaxe: 1, porkchop: 14 })), 30_000), false);
  const z20d = descentKitCheck(kit(Z20D));
  assert.equal(descentCutHolds(descentRestockMark(z20d, 0), descentKitCheck(kit({ ...Z20D, oak_log: 1 })), 30_000), false, "a log makes pickaxes: more uses to make");
  assert.equal(descentCutHolds(descentRestockMark(z20d, 0), z20d, 30_000), true);
  // Fewer meals than at the mark (eaten since): still holds.
  assert.equal(descentCutHolds(mark, descentKitCheck(kit({ ...Z20D, cooked_porkchop: 9, cooked_beef: 0, iron_pickaxe: 1, diamond_pickaxe: 1, porkchop: 15 })), 30_000), true);
  // Past DESCENT_CUT_MS: begun again.
  assert.equal(descentCutHolds(mark, at, DESCENT_CUT_MS + 1), false);
  // The words say so; the knob off (DESCENT_KIT_CUT=off): begun again each call.
  assert.match(descentHoldWords(at, ["the restock up top here, begun 30 s ago, was cut before its end (a reflex or a stop), and nothing more is carried since; not begun again from here"]), /Tried here: the restock up top here, begun 30 s ago, was cut before its end/);
  descentKitKnobs.cutHold = false;
  try {
    assert.equal(descentCutHolds(mark, at, 30_000), false);
  } finally {
    descentKitKnobs.cutHold = true;
  }
});
