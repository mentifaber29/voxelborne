// Round 6a: the full set for the way into the Nether (the owner's rule), as the body and the brain read it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FOOD_MARGIN, FULL_NETHER_SET, GATHER_MEALS, GATHER_STOCK, GOLD_WAY, KIT_BOATS, KIT_BOATS_REQUIRED, KIT_FOOD, KIT_SHIELDS, KIT_SHIELDS_REQUIRED, isMeal, kitRefusal, netherKitCheck, type KitView } from "./netherKit";
import { ironReserveKnobs } from "./ironReserve";

// 14s3: these pin the line's gate (the set, the food, the boat); the reserve's iron at the gate is netherGate14s3.test.ts's.
ironReserveKnobs.gate = false;

const NONE = { head: null, chest: null, legs: null, feet: null };
const WORN = { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const FULL: KitView = {
  worn: WORN,
  items: { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, iron_sword: 1, iron_pickaxe: 1, shield: 3, cooked_beef: 32, oak_boat: 2, cobblestone: 32, coal: 8 }
};

test("the full set (iron chestplate, leggings and boots worn; the golden helmet here worn too), 3 shields and 2 boats: nothing missing, nothing short", () => {
  const full = netherKitCheck(FULL);
  assert.deepEqual({ missing: full.missing, short: full.short, make: full.make }, { missing: [], short: [], make: [] });
  assert.equal(full.food.short, 0);
});

test("r1 R190's way back in (iron boots, one shield, stone tools, no golden helmet, no food, no boat): refused, each part named with what to make (11s: the golden helmet none of it)", () => {
  const r1: KitView = { worn: { ...NONE, feet: "iron_boots" }, items: { iron_boots: 1, shield: 1, stone_sword: 1, stone_pickaxe: 1, wooden_pickaxe: 1 } };
  const check = netherKitCheck(r1);
  assert.deepEqual(check.missing, ["no chestplate", "no leggings", "no food", "no boat"]);
  assert.deepEqual(check.short, ["1 shield of the kit's 3", "no furnace (nor 8 cobblestone for one) and no coal for its fire (Nether wood does not burn)"]);
  const text = kitRefusal(check);
  // 11s, the owner's word (2026-11-27): the set has no golden helmet; without one the refusal says where it comes from.
  assert.match(text, /^not into the Nether without the full set \(an iron \(or better\) chestplate, leggings and boots worn, a stone or better sword, a pickaxe, a shield, 16 food \(meat cooked\) and a boat\): no chestplate, no leggings, no food and no boat\. Make first: iron chestplate from 8 iron ingots, worn;/);
  assert.equal(check.goldCarried, false);
  assert.equal(check.goldHelmet, false);
  assert.match(text, /iron chestplate from 8 iron ingots, worn; iron leggings from 7 iron ingots, worn; food, 16 or more, all of it in one go before you go down \(not a piece at a time between trips to the portal\): mc\.gatherFood\(\)/);
  assert.match(text, /a boat of overworld wood \(5 planks[^)]*\)\. No golden helmet is needed for the way in: the gold you carry goes along, the rest comes from nether_gold_ore in the Nether, the first job there; do not mine for gold for it here\. The Nether kit also carries/);
  assert.doesNotMatch(text, /Make first:[^.]*golden/, "no golden helmet among the things to make");
  assert.match(text, /The Nether kit also carries 3 shields, 2 boats and a cooking fire's makings \(a furnace or 8 cobblestone, and 2 coal or more\); you have 1 shield of the kit's 3 and no furnace \(nor 8 cobblestone for one\) and no coal for its fire \(Nether wood does not burn\)\.$/);
});

test("6a's run went in with the golden helmet and iron boots only: under the owner's four pieces that is refused", () => {
  const run: KitView = { worn: { ...NONE, head: "golden_helmet", feet: "iron_boots" }, items: { golden_helmet: 1, iron_boots: 1, stone_sword: 1, iron_pickaxe: 1, shield: 1, cooked_mutton: 32, oak_boat: 1 } };
  assert.deepEqual(netherKitCheck(run).missing, ["no chestplate", "no leggings"]);
});

test("worn counts, carried does not (7v: but for the golden helmet); less than iron on the body is no piece of the set; diamond and netherite are", () => {
  const carried: KitView = { worn: NONE, items: { ...FULL.items } };
  const check = netherKitCheck(carried);
  // 7v: the golden helmet carried counts (the body puts it on at the portal); the iron pieces carried do not.
  assert.deepEqual(check.missing, ["the iron_chestplate carried, not worn", "the iron_leggings carried, not worn", "the iron_boots carried, not worn"]);
  assert.deepEqual(check.make, ['put it on: mc.equip("iron_chestplate", "torso")', 'put it on: mc.equip("iron_leggings", "legs")', 'put it on: mc.equip("iron_boots", "feet")']);
  assert.equal(check.goldCarried, true);
  const weak = netherKitCheck({ worn: { ...WORN, chest: "leather_chestplate", legs: "chainmail_leggings", feet: "golden_boots" }, items: { ...FULL.items, iron_chestplate: 0, iron_leggings: 0, iron_boots: 0 } });
  assert.deepEqual(weak.missing, ["only a leather_chestplate on the chest", "only a chainmail_leggings on the legs", "only a golden_boots on the feet"]);
  assert.deepEqual(netherKitCheck({ worn: { ...WORN, chest: "diamond_chestplate", legs: "netherite_leggings" }, items: FULL.items }).missing, []);
  // 11s: the iron helmet worn and no golden one: the full set (the golden helmet is the Nether's to make).
  const iron = netherKitCheck({ worn: { ...WORN, head: "iron_helmet" }, items: { ...FULL.items, golden_helmet: 0, iron_helmet: 1 } });
  assert.deepEqual(iron.missing, []);
  assert.equal(iron.goldHelmet, false);
});

test("11s, the owner's word (2026-11-27): the golden helmet is no part of the gate; worn, carried or none, the rest decides", () => {
  const bare = { ...FULL.items, golden_helmet: 0 };
  for (const head of [null, "iron_helmet", "leather_helmet", "golden_helmet"]) {
    const items = head === "golden_helmet" ? FULL.items : { ...bare, ...(head ? { [head]: 1 } : {}) };
    const check = netherKitCheck({ worn: { ...WORN, head }, items });
    assert.deepEqual(check.missing, [], String(head));
    assert.equal(check.goldHelmet, head === "golden_helmet", String(head));
  }
  // Gold carried as ingots, nuggets or raw gold refuses nothing and asks for nothing either.
  const gold = netherKitCheck({ worn: { ...WORN, head: "iron_helmet" }, items: { ...bare, iron_helmet: 1, gold_ingot: 2, gold_nugget: 13, raw_gold: 1 } });
  assert.deepEqual({ missing: gold.missing, short: gold.short, make: gold.make }, { missing: [], short: [], make: [] });
  // The refusal says the golden helmet's way only without one, after what to make.
  const without = netherKitCheck({ worn: { ...WORN, head: "iron_helmet", chest: null }, items: { ...bare, iron_helmet: 1, iron_chestplate: 0 } });
  assert.ok(kitRefusal(without).endsWith("Make first: iron chestplate from 8 iron ingots, worn. " + GOLD_WAY), kitRefusal(without));
  const withGold = netherKitCheck({ worn: { ...WORN, chest: null }, items: { ...FULL.items, iron_chestplate: 0 } });
  assert.doesNotMatch(kitRefusal(withGold), /No golden helmet is needed/);
  assert.doesNotMatch(FULL_NETHER_SET, /gold/);
  assert.match(GOLD_WAY, /^No golden helmet is needed for the way in: the gold you carry goes along, the rest comes from nether_gold_ore in the Nether, the first job there; do not mine for gold for it here\.$/);
});

test("a wooden or golden sword is no sword for it, a stone one is; any pickaxe; rotten flesh, spider eyes and raw meat are no food; 16 meals are (the owner, 2026-11-20; 6o: 16, was 32)", () => {
  const items = (extra: Record<string, number>): KitView => ({ worn: WORN, items: { iron_pickaxe: 1, shield: 1, cooked_beef: 32, oak_boat: 1, ...extra } });
  assert.deepEqual(netherKitCheck(items({ wooden_sword: 1 })).missing, ["only a wooden_sword"]);
  assert.deepEqual(netherKitCheck(items({ golden_sword: 1 })).missing, ["only a golden_sword"]);
  assert.deepEqual(netherKitCheck(items({ stone_sword: 1 })).missing, []);
  assert.deepEqual(netherKitCheck({ worn: WORN, items: { stone_sword: 1, wooden_pickaxe: 1, shield: 1, oak_boat: 1, rotten_flesh: 20, spider_eye: 3, beef: 20, chicken: 9, cod: 5, bread: 3 } }).missing, ["only 3 of 16 food (0 of it cooked meat; 34 raw meat or fish carried)"]);
  assert.deepEqual(netherKitCheck({ worn: WORN, items: { stone_sword: 1, wooden_pickaxe: 1, shield: 1, oak_boat: 1, cooked_beef: 10, bread: 5 } }).missing, ["only 15 of 16 food (10 of it cooked meat)"]);
  assert.deepEqual(netherKitCheck({ worn: WORN, items: { stone_sword: 1, wooden_pickaxe: 1, shield: 1, oak_boat: 1, cooked_beef: 10, bread: 6 } }).missing, [], "16 meals are enough since 6o");
  assert.deepEqual(netherKitCheck({ worn: WORN, items: { stone_sword: 1, shield: 1, oak_boat: 1, bread: 32 } }).missing, ["no pickaxe"]);
  assert.deepEqual(netherKitCheck({ worn: WORN, items: { stone_sword: 1, wooden_pickaxe: 1, oak_boat: 1, bread: 32 } }).missing, ["no shield"]);
});

test("a boat of overworld wood is required (a bamboo raft too); there are no crimson or warped boats; the second is named only", () => {
  const view = (boats: Record<string, number>): KitView => ({ worn: WORN, items: { ...FULL.items, oak_boat: 0, ...boats } });
  assert.deepEqual(netherKitCheck(view({ spruce_boat: 1, birch_chest_boat: 1 })).short, []);
  assert.deepEqual(netherKitCheck(view({ bamboo_raft: 2 })).short, []);
  const none = netherKitCheck(view({ crimson_planks: 10 }));
  assert.deepEqual(none.missing, ["no boat"]);
  const one = netherKitCheck(view({ oak_boat: 1 }));
  assert.deepEqual(one.missing, []);
  assert.deepEqual(one.short, ["1 boat of the kit's 2"]);
});

test("the owner's numbers as single constants: 16 food (meat cooked; 32 before 6o), 1 shield and 1 boat required, 3 shields and 2 boats in the kit", () => {
  assert.deepEqual([KIT_FOOD, KIT_SHIELDS_REQUIRED, KIT_SHIELDS, KIT_BOATS_REQUIRED, KIT_BOATS], [16, 1, 3, 1, 2]);
  const one = netherKitCheck({ ...FULL, items: { ...FULL.items, shield: 1, oak_boat: 1 } });
  assert.deepEqual(one.missing, []);
  assert.deepEqual(one.short, ["1 shield of the kit's 3", "1 boat of the kit's 2"]);
});

test("6l: the food short says how much of it is cooked meat and how much raw is carried, and how long the body's cooking takes", () => {
  const kit = (extra: Record<string, number>): KitView => ({ worn: WORN, items: { stone_sword: 1, iron_pickaxe: 1, shield: 1, oak_boat: 1, ...extra } });
  // z1b, server 5 at 125 to 150 min: the kit whole but the food, 25 raw carried (its meals cut to fit the gate of 16).
  const z1b = netherKitCheck(kit({ cooked_beef: 6, bread: 4, beef: 13, porkchop: 12 }));
  assert.deepEqual(z1b.missing, ["only 10 of 16 food (6 of it cooked meat; 25 raw meat or fish carried)"]);
  assert.equal(z1b.make.length, 1);
  assert.match(z1b.make[0], /^food, 16 or more: the body cooks the 25 raw you carry itself while you wait \(mc\.wait\) or stay in one place, with fuel and a smoker or furnace \(or 8 cobblestone\): about 140 s in a smoker, 270 s in a furnace$/);
  // Raw short of the 16 (6n): the food got in one go with mc.gatherFood, the raw counted.
  assert.match(netherKitCheck(kit({ chicken: 5 })).make[0], /mc\.gatherFood\(\).*; the 5 raw you carry counts, cooked$/);
  assert.deepEqual(netherKitCheck(kit({ chicken: 5 })).missing, ["no food (5 raw meat or fish carried)"]);
  assert.deepEqual(netherKitCheck(kit({ chicken: 5 })).food, { meals: 0, raw: 5, short: 16 });
});

test("6n, the owner's word: food short and not covered by the raw carried sends the bot for all of it in one go, before the descent, with mc.gatherFood and its margin", () => {
  const kit = (extra: Record<string, number>): KitView => ({ worn: WORN, items: { stone_sword: 1, iron_pickaxe: 1, shield: 1, oak_boat: 1, ...extra } });
  // The run with the full gear by minute 52 that sat at about 20 meals for four hours (halved for the gate of 16).
  const ten = netherKitCheck(kit({ cooked_beef: 6, bread: 4 }));
  assert.deepEqual(ten.missing, ["only 10 of 16 food (6 of it cooked meat)"]);
  assert.deepEqual(ten.food, { meals: 10, raw: 0, short: 6 });
  assert.equal(ten.make.length, 1);
  assert.match(ten.make[0], /^food, 16 or more, all of it in one go before you go down \(not a piece at a time between trips to the portal\): mc\.gatherFood\(\) in one program of timeout_seconds 600, by day: it climbs to the surface itself if you are below ground, hunts outward over ground not hunted yet, cooks the meat and stops at 64 meals \(a stock for the whole run: the Nether's rods and pearls in one visit, the stronghold and the End, where no food is got\); the gate itself is 16$/);
  assert.match(kitRefusal(ten), /mc\.gatherFood\(\)/);
  // The gate's 16 and the gathering's 64 are two numbers (6o: 16 and 24, were 32 and 40; the owner, 2026-11-22: 16 and 40, then 64).
  assert.deepEqual([KIT_FOOD, GATHER_STOCK, FOOD_MARGIN, GATHER_MEALS], [16, 56, 8, 64]);
  // The raw carried covers what is short: the body's cooking, as 6l said it.
  assert.match(netherKitCheck(kit({ cooked_beef: 4, beef: 12 })).make[0], /^food, 16 or more: the body cooks the 12 raw you carry itself/);
  // Enough: nothing said, the meals counted as before (cooked, bread, fruit; raw not); 8z: small food by its points
  // (a carrot 0.6, a berry 0.4: 8 cooked beef, 4 carrots and 4 berries are 12 now, were 16).
  assert.deepEqual(netherKitCheck(kit({ cooked_beef: 12, carrot: 5, sweet_berries: 5 })).missing, []);
  assert.deepEqual(netherKitCheck(kit({ cooked_beef: 8, carrot: 4, sweet_berries: 4 })).food, { meals: 12, raw: 0, short: 4 });
  assert.equal(isMeal("beef"), false);
  assert.equal(isMeal("melon_slice"), true);
});

test("the owner's word of 2026-11-22: the cooking fire's makings for the Nether, advised in the kit's short list (a furnace or 8 stone-like blocks, and 2 coal: Nether wood does not burn)", () => {
  const items = (extra: Record<string, number>): KitView => ({ worn: WORN, items: { ...FULL.items, cobblestone: 0, coal: 0, ...extra } });
  assert.deepEqual(netherKitCheck(items({ furnace: 1, coal: 2 })).short, [], "a furnace carried");
  assert.deepEqual(netherKitCheck(items({ smoker: 1, charcoal: 3 })).short, [], "a smoker and charcoal");
  assert.deepEqual(netherKitCheck(items({ blackstone: 8, coal: 2 })).short, [], "8 blackstone make one");
  assert.deepEqual(netherKitCheck(items({ cobblestone: 7, cobbled_deepslate: 1, coal: 5 })).short, [], "cobblestone and deepslate together");
  assert.deepEqual(netherKitCheck(items({ cobblestone: 7, coal: 5 })).short, ["no furnace (nor 8 cobblestone for one)"]);
  assert.deepEqual(netherKitCheck(items({ furnace: 1, coal: 1, crimson_planks: 40 })).short, ["only 1 coal for its fire (Nether wood does not burn)"]);
  const none = netherKitCheck(items({}));
  assert.deepEqual(none.missing, [], "advised, not a gate");
  assert.deepEqual(none.short, ["no furnace (nor 8 cobblestone for one) and no coal for its fire (Nether wood does not burn)"]);
});
