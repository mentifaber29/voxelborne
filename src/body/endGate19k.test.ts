// Round 19k (docs/phases/19k.md): the End's gate at the end portal (endKit.ts endGateCheck), the owner's word of 2026-12-04:
// one of arrows (32 with a bow to shoot them, the owner's number of the same day), 3 stacks of blocks or enough pickaxes (2 stone,
// 1 iron or 1 diamond); food (4 meals with the arrows' way, else 12: his numbers of 2026-11-29); a sword; a water bucket. z19a-s1 (e8efd24d) stepped in at 335.3 min with 18
// arrows and no bow, 157 of the pillar's blocks, one stone pickaxe and 4 meals; the pickaxe broke, crystals stood, it died there.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { setEndRun } from "./bowLock";
import {
  END_BLOCKS_NO_ARROWS,
  END_GATE_ARROWS,
  END_GATE_MEALS,
  END_GATE_MEALS_ARROWS,
  endBlocksShortKnobs,
  endGateCheck,
  endGateKnobs,
  endGateOf,
  endGateRefusal,
  type EndKitView
} from "./endKit";

/** z19a-s1's inventory as mc.enterPortal began (335.33 min, the trace's state line; the armour and the shield worn). */
const Z19A_IN: Record<string, number> = {
  iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, warped_roots: 10, white_dye: 1, warped_nylium: 5, iron_ingot: 1, jungle_door: 3, gravel: 16,
  stick: 34, feather: 9, flint_and_steel: 1, furnace: 1, nether_brick_fence: 2, jungle_boat: 1, golden_helmet: 1, chicken: 1, moss_block: 9, string: 6, arrow: 18,
  ender_pearl: 1, warped_fungus: 1, rotten_flesh: 5, soul_soil: 8, water_bucket: 1, soul_sand: 19, torch: 23, leather: 2, ender_eye: 1, iron_door: 24, stone_sword: 1,
  cooked_porkchop: 4, stone_pickaxe: 1, stone_bricks: 2, oak_door: 4, cobblestone: 128, shield: 1
};
/** Its one pickaxe: a stone one with 83 of 131 uses left. */
const Z19A_PICKAXES = [{ name: "stone_pickaxe", left: 83 / 131, uses: 83 }];
const z19a: EndKitView = { pickaxes: Z19A_PICKAXES, carried: Z19A_IN, arrows: 18, food: 20 };

/** A kit that passes all but the part a test takes out: a sword, a water bucket, 12 meals, none of the three ways. */
const BASE: Record<string, number> = { stone_sword: 1, water_bucket: 1, cooked_beef: 12, cobblestone: 64, stick: 8 };
const stone = { name: "stone_pickaxe", left: 1, uses: 131 };
/** 19k2 (20g): one stone pickaxe by default, which the gate wants beside any way (endGateKnobs.onePickaxe); a test of no pickaxe gives []. */
const view = (carried: Record<string, number>, pickaxes: EndKitView["pickaxes"] = [stone], arrows = carried.arrow ?? 0): EndKitView => ({ pickaxes, carried, arrows, food: 20 });

test("19k z19a-s1's kit at the end portal (335.3 min): refused; no bow, so its 18 arrows make no way; 157 blocks and 1 stone pickaxe make none; 4 of 12 meals", () => {
  const check = endGateCheck(z19a);
  assert.deepEqual(check.ways, { arrows: false, blocks: false, pickaxes: false });
  assert.equal(check.meals, 4);
  assert.equal(check.mealsWanted, END_GATE_MEALS, "no arrows' way: the 12");
  assert.equal(check.missing.length, 2, check.missing.join(" | "));
  assert.match(check.missing[0], /^none of the 3 ways to the crystals: 32 arrows with a bow or a crossbow \(18 arrows and no bow\), 192 blocks for the towers \(157 carried\) or the pickaxes \(2 of stone or 1 of iron or diamond: 1 stone_pickaxe\)$/);
  assert.equal(check.missing[1], "only 4 of 12 meals");
  const words = endGateRefusal(check);
  assert.match(words, /^not into the End without its kit \(a dragon run: /);
  // How a survival player gets each: a bow and the arrows to 32 (and then the 4 meals do), the stronghold's stone bricks, a pickaxe of what is carried.
  assert.match(words, /one of the 3: a bow \(3 string and 3 sticks at a crafting table\) and 14 arrows more \(1 flint, 1 stick and 1 feather make 4\) for the 18 arrows carried, 32 in all; with them 4 meals are enough; or /);
  assert.match(words, /35 blocks more: the stronghold's stone bricks, mc\.collect\("stone_bricks", 35\)/);
  assert.match(words, /one more pickaxe of stone or better: 3 cobblestone \(or 3 iron ingots\) and 2 sticks at a crafting table \(4 planks make one; now: a stone_pickaxe of 3 cobblestone, but no crafting table near, none carried, and no wood left for one\)/);
  assert.match(words, /food, 12 meals or more \(4 with 32 arrows and a bow\): at the surface mc\.gatherFood\(\)/);
  assert.match(words, /raw meat carried \(1\) counts once cooked/);
  assert.doesNotMatch(words, /no sword|no water bucket/, "its stone sword and water bucket were there");
});

test("19k z19a-s1's kit with a bow: its 18 arrows are short of the owner's 32, still refused; with 14 more the arrows' way, and its 4 meals are enough", () => {
  const short = endGateCheck({ ...z19a, carried: { ...Z19A_IN, bow: 1 } });
  assert.equal(short.ways.arrows, false);
  assert.equal(short.mealsWanted, END_GATE_MEALS);
  assert.deepEqual(short.missing.map((m) => m.replace(/:.*$/, "")), ["none of the 3 ways to the crystals", "only 4 of 12 meals"]);
  assert.match(short.missing[0], /\(18 arrows\),/);
  assert.match(endGateRefusal(short), /one of the 3: 14 arrows more \(1 flint, 1 stick and 1 feather make 4\) for the 18 arrows carried, 32 in all; with them 4 meals are enough; or /);
  const check = endGateCheck({ ...z19a, carried: { ...Z19A_IN, bow: 1, arrow: 32 }, arrows: 32 });
  assert.equal(check.ways.arrows, true);
  assert.equal(check.mealsWanted, END_GATE_MEALS_ARROWS);
  assert.deepEqual(check.missing, []);
});

test("19k z19a-s1's kit with the stone bricks the kit mines at the portal (18n: 192 blocks): the blocks' way, but 4 of 12 meals refuse it", () => {
  const check = endGateCheck({ ...z19a, carried: { ...Z19A_IN, stone_bricks: 37 } });
  assert.deepEqual(check.ways, { arrows: false, blocks: true, pickaxes: false });
  assert.deepEqual(check.missing, ["only 4 of 12 meals"]);
});

test("19k the first way alone: arrows with a bow or a crossbow to shoot them, END_GATE_ARROWS or more", () => {
  assert.equal(END_GATE_ARROWS, 32, "the owner, 2026-12-04 (asked: any arrow, 32 or 64)");
  const fed = { ...BASE, cooked_beef: 4 };
  assert.deepEqual(endGateCheck(view({ ...fed, bow: 1, arrow: 32 })).missing, [], "a bow and 32 arrows, 4 meals");
  assert.deepEqual(endGateCheck(view({ ...fed, crossbow: 1, arrow: 64 })).missing, [], "a crossbow");
  assert.deepEqual(endGateCheck(view({ ...fed, bow: 1, spectral_arrow: 32 }, [stone], 32)).missing, [], "spectral arrows count as arrows (arrowsCarried)");
  const few = endGateCheck(view({ ...fed, bow: 1, arrow: 31 }));
  assert.equal(few.ways.arrows, false, "31 with a bow make no way");
  assert.equal(few.mealsWanted, END_GATE_MEALS, "and the meals are the 12");
  assert.match(endGateRefusal(few), /one of the 3: 1 arrow more \(1 flint, 1 stick and 1 feather make 4\) for the 31 arrows carried, 32 in all; with them 4 meals are enough; or /);
  const noBow = endGateCheck(view({ ...BASE, arrow: 64 }));
  assert.equal(noBow.ways.arrows, false, "18n: arrows with no bow count as none");
  assert.match(noBow.missing[0], /\(64 arrows and no bow\)/);
  const noArrow = endGateCheck(view({ ...BASE, bow: 1 }));
  assert.equal(noArrow.ways.arrows, false, "a bow with no arrow");
  assert.match(endGateRefusal(noArrow), /one of the 3: 32 arrows \(1 flint, 1 stick and 1 feather make 4\); or /);
});

test("19k the second way alone: 192 of the pillar's blocks (pillar.ts PILLAR_BLOCKS), any kinds together", () => {
  assert.equal(END_BLOCKS_NO_ARROWS, 192);
  const mixed = { ...BASE, cobblestone: 100, end_stone: 40, stone_bricks: 30, netherrack: 22 };
  assert.deepEqual(endGateCheck(view(mixed)).missing, []);
  // tower1b: fewer than 16 short count as the 192 (endBlocksShortKnobs, tower1.test.ts); 19k's line with the knob off.
  endBlocksShortKnobs.from16 = false;
  try {
    const short = endGateCheck(view({ ...mixed, netherrack: 21 }));
    assert.equal(short.ways.blocks, false);
    assert.match(endGateRefusal(short), /1 block more: the stronghold's stone bricks, mc\.collect\("stone_bricks", 1\)/);
  } finally {
    endBlocksShortKnobs.from16 = true;
  }
  // What is no pillar block (moss, gravel, sand: pillar.ts leaves them out) counts nothing.
  assert.equal(endGateCheck(view({ ...BASE, cobblestone: 0, moss_block: 192, gravel: 64 })).ways.blocks, false);
});

test("19k the third way alone: 2 pickaxes of stone, or 1 of iron, diamond or netherite, none worn; copper counted as stone", () => {
  const way = (pickaxes: EndKitView["pickaxes"]): boolean => endGateCheck(view(BASE, pickaxes)).ways.pickaxes;
  assert.equal(way([stone, stone]), true, "2 stone");
  assert.equal(way([{ name: "iron_pickaxe", left: 0.5 }]), true, "1 iron");
  assert.equal(way([{ name: "diamond_pickaxe", left: 1 }]), true, "1 diamond");
  assert.equal(way([{ name: "netherite_pickaxe", left: 1 }]), true, "1 netherite");
  assert.equal(way([stone]), false, "1 stone");
  assert.equal(way([stone, { name: "stone_pickaxe", left: 0.1, uses: 13 }]), false, "a worn one (under WORN_TOOL) is none");
  assert.equal(way([{ name: "iron_pickaxe", left: 0.1 }]), false, "a worn iron one neither");
  assert.equal(way([{ name: "wooden_pickaxe", left: 1 }, { name: "golden_pickaxe", left: 1 }, stone]), false, "wooden and golden ones count nothing");
  assert.equal(way([{ name: "copper_pickaxe", left: 1 }, stone]), true, "copper as stone (an open point for the owner)");
  assert.equal(way([{ name: "copper_pickaxe", left: 1 }]), false);
  assert.deepEqual(endGateCheck(view(BASE, [stone, stone])).missing, [], "2 stone pickaxes, a sword, a water bucket, 12 meals: in");
  // No pickaxe at all: the words ask for two of stone, made of what is carried.
  assert.match(endGateRefusal(endGateCheck(view({ ...BASE, crafting_table: 1 }, []))), /2 pickaxes of stone \(or 1 of iron\): a stone_pickaxe of 3 cobblestone \(the crafting table carried set down and taken back\)/);
});

test("19k the food: 4 meals with the arrows' way, 12 with blocks or pickaxes only; by points (core/meals countMeals), raw meat not", () => {
  const arrows = { stone_sword: 1, water_bucket: 1, bow: 1, arrow: 32 };
  assert.deepEqual(endGateCheck(view({ ...arrows, cooked_beef: 4 })).missing, []);
  const three = endGateCheck(view({ ...arrows, cooked_beef: 3, sweet_berries: 2 }));
  assert.deepEqual(three.missing, ["only 3.8 of 4 meals"], "3 beef and 2 berries (0.4 each)");
  assert.match(endGateRefusal(three), /food, 4 meals or more \(with 32 arrows and a bow; 12 without\)/);
  const blocks = { stone_sword: 1, water_bucket: 1, cobblestone: 192 };
  assert.deepEqual(endGateCheck(view({ ...blocks, bread: 12 })).missing, []);
  assert.deepEqual(endGateCheck(view({ ...blocks, bread: 11, beef: 20 })).missing, ["only 11 of 12 meals"], "raw beef is no meal");
  assert.deepEqual(endGateCheck(view({ ...blocks, rotten_flesh: 30 })).missing, ["no food"]);
  // Arrows and blocks both: the arrows' 4.
  assert.deepEqual(endGateCheck(view({ ...blocks, bow: 1, arrow: 32, bread: 4 })).missing, []);
  assert.deepEqual(endGateCheck(view({ ...blocks, bow: 1, arrow: 31, bread: 4 })).missing, ["only 4 of 12 meals"], "31 arrows: the blocks' way and its 12");
});

test("19k the sword (any) and the water bucket (an empty one is none)", () => {
  const kit = { water_bucket: 1, cooked_beef: 12, cobblestone: 192 };
  const noSword = endGateCheck(view(kit));
  assert.deepEqual(noSword.missing, ["no sword"]);
  assert.match(endGateRefusal(noSword), /Get first: a sword \(a stone one: 2 cobblestone and 1 stick at a crafting table\)\.$/);
  assert.deepEqual(endGateCheck(view({ ...kit, wooden_sword: 1 })).missing, [], "any sword");
  const dry = { stone_sword: 1, cooked_beef: 12, cobblestone: 192, iron_ingot: 2 };
  const noBucket = endGateCheck(view(dry));
  assert.deepEqual(noBucket.missing, ["no water bucket"]);
  assert.match(endGateRefusal(noBucket), /a water bucket: a bucket of 3 iron ingots at a crafting table \(2 carried\), filled at a water source with mc\.useOn\("bucket", source\)\.$/);
  const empty = endGateCheck(view({ ...dry, bucket: 1 }));
  assert.deepEqual(empty.missing, ["no water bucket (an empty bucket carried)"]);
  assert.match(endGateRefusal(empty), /the bucket filled at a water source: mc\.useOn\("bucket", source\)\.$/);
  assert.match(endGateRefusal(endGateCheck(view({ cobblestone: 192 }))), /: no food, no sword and no water bucket\. /, "all three named at once");
});

/** A bot's inventory as endKitViewOf reads it: the 46 slots (the armour 5 to 8, the 36 from 9, the off hand 45). */
function fakeBot(items: Array<[string, number, number?]>): Bot {
  const slots: Array<{ name: string; count: number; maxDurability?: number; durabilityUsed?: number } | null> = new Array(46).fill(null);
  items.forEach(([name, count, used], i) => {
    slots[9 + i] = { name, count, ...(name.endsWith("_pickaxe") ? { maxDurability: 131, durabilityUsed: used ?? 0 } : {}) };
  });
  return { inventory: { slots, inventoryStart: 9, inventoryEnd: 45, items: () => slots.filter(Boolean) }, food: 20 } as unknown as Bot;
}

test("19k the gate at the portal (endGateOf): the End run only, the knob END_GATE (endGateKnobs.on) off lets it in", () => {
  const bot = fakeBot([["stone_pickaxe", 1, 48], ["arrow", 18], ["cobblestone", 64], ["cobblestone", 64], ["stone_bricks", 2], ["cooked_porkchop", 4], ["stone_sword", 1], ["water_bucket", 1]]);
  assert.equal(endGateOf(bot), null, "no End run: no gate");
  setEndRun(bot, true);
  const was = endGateKnobs.on;
  try {
    endGateKnobs.on = true;
    const gate = endGateOf(bot);
    assert.ok(gate, "refused");
    assert.match(gate.missing[0], /\(18 arrows and no bow\), 192 blocks for the towers \(130 carried\) .*: 1 stone_pickaxe\)$/);
    endGateKnobs.on = false;
    assert.equal(endGateOf(bot), null, "the line: nothing refused");
    endGateKnobs.on = true;
    const kitted = fakeBot([["stone_pickaxe", 1], ["stone_pickaxe", 1], ["cooked_beef", 12], ["stone_sword", 1], ["water_bucket", 1]]);
    setEndRun(kitted, true);
    assert.equal(endGateOf(kitted), null, "2 stone pickaxes, 12 meals, a sword, a water bucket: in");
  } finally {
    endGateKnobs.on = was;
  }
});
