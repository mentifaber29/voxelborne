// Round 8z (docs/phases/8z.md): the food by its points. The owner, 2026-11-23 (translated): "Berries can count as
// food: often the bot has only 17 food points, where it does not heal, and a small meal would be perfect for that,
// because it does not waste the points of a big one ... Food search in the overworld is ALWAYS at the surface. Yes,
// when he hardly has any food left he should go searching, not only at 0."
// On the line 6ba6aac: 14 sweet berries counted 14 meals (z6a-s1 at 6.4 min: "18 meals", the call stopped at its
// target), 17 of them stopped mc.gatherFood({ meals: 16 }) at once (45.5 min), 20 passed the Nether gate's 16; the
// eating already took the item with the least waste (berries at 17, the steak at 10), and no line said the food ran low.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { lowFoodLine, renderObservation } from "../brain/render";
import { fakeObservation } from "../brain/testing/fakeBody";
import { FOOD_RESERVE, MEALS, MEAL_FOOD_POINTS, MEAL_POINTS, countMeals, mealValue } from "../core/meals";
import { chooseFood } from "./food";
import { forageMeals, groundFoodValue, judgeGather, type GatherState } from "./gatherFood";
import { KIT_FOOD, netherKitCheck, type KitView } from "./netherKit";
import { ironReserveKnobs } from "./ironReserve";

// 14s3: these pin the line's gate (the set, the food, the boat); the reserve's iron at the gate is netherGate14s3.test.ts's.
ironReserveKnobs.gate = false;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mcData = require("minecraft-data")("1.21.11") as { foodsByName: Record<string, { foodPoints: number }> };

test("8z: the food points of the meals are vanilla's (minecraft-data 1.21.11), one for every item the meals name", () => {
  for (const [name, points] of Object.entries(MEAL_FOOD_POINTS)) {
    assert.ok(MEALS.test(name), `${name} is a meal`);
    assert.equal(points, mcData.foodsByName[name]?.foodPoints, name);
  }
  for (const name of Object.keys(mcData.foodsByName)) if (MEALS.test(name)) assert.ok(name in MEAL_FOOD_POINTS, `${name}'s points in the table`);
});

test("8z: a meal is 5 food points (a cooked cod or rabbit, bread, a baked potato): what gives 5 or more counts one, as on the line; small food by its share", () => {
  assert.equal(MEAL_POINTS, 5);
  for (const name of ["cooked_beef", "cooked_porkchop", "cooked_mutton", "cooked_chicken", "cooked_rabbit", "cooked_cod", "cooked_salmon", "bread", "baked_potato", "golden_carrot", "pumpkin_pie", "mushroom_stew", "beetroot_soup", "rabbit_stew"]) {
    assert.equal(mealValue(name), 1, name);
  }
  assert.deepEqual(["apple", "golden_apple", "carrot", "melon_slice", "sweet_berries", "glow_berries", "cookie", "beetroot", "dried_kelp"].map((n) => mealValue(n)), [0.8, 0.8, 0.6, 0.4, 0.4, 0.4, 0.4, 0.2, 0.2]);
  for (const name of ["beef", "chicken", "potato", "rotten_flesh", "spider_eye", "cobblestone"]) assert.equal(mealValue(name), 0, name);
  // The z6a-s1 inventories: 14 berries were "18 meals" with the 4 before them; 17 stopped the call for 16.
  assert.equal(countMeals({ sweet_berries: 14 }), 5.6, "the line: 14");
  assert.equal(countMeals({ sweet_berries: 18 }), 7.2, "the line: 18");
  assert.equal(countMeals({ sweet_berries: 17 }), 6.8, "the line: 17");
  // What counted one before counts one now (the gate's 16 cooked meat is 16).
  assert.equal(countMeals({ cooked_beef: 10, bread: 5 }), 15);
  assert.equal(countMeals({ cooked_beef: 16, beef: 20, rotten_flesh: 9 }), 16);
  assert.equal(countMeals({ apple: 5, carrot: 5, dried_kelp: 10 }), 9);
  assert.equal(countMeals({}), 0);
});

const gate = (over: Partial<GatherState> = {}): GatherState => ({ dimension: "overworld", timeOfDay: 2000, now: 0, deadline: 540_000, meals: 0, cookable: 0, raw: 0, target: 16, cookMs: 0, underground: false, unsafe: null, health: 20, ...over });

test("8z: mc.gatherFood's target by points: z6a-s1's 17 berries (45.5 min) are 6.8 of 16, the hunt goes on (the line: stopped at its target at once)", () => {
  assert.deepEqual(judgeGather(gate({ meals: countMeals({ sweet_berries: 17 }) })), { what: "food" });
  assert.deepEqual(judgeGather(gate({ meals: countMeals({ sweet_berries: 17 }), underground: true })), { what: "surface" }, "below ground: up first");
  assert.deepEqual(judgeGather(gate({ meals: countMeals({ sweet_berries: 40 }) })), { what: "stop", why: "target" }, "40 berries are 16 meals");
  assert.deepEqual(judgeGather(gate({ meals: countMeals({ cooked_beef: 16 }) })), { what: "stop", why: "target" });
});

test("8z: what the call weighs a plant or a pickup by is the same points (a ripe bush's 2 or 3 berries 1 meal, not 2.5 against a cow's 2)", () => {
  assert.equal(forageMeals("sweet_berry_bush", 3, false), 1);
  assert.equal(forageMeals("sweet_berry_bush", 2, false), 0.6);
  assert.equal(forageMeals("sweet_berry_bush", 1, false), 0);
  assert.equal(forageMeals("melon", undefined, false), 2);
  assert.equal(forageMeals("carrots", 7, false), 1.5);
  assert.equal(forageMeals("potatoes", 7, false), 2.5, "baked: 5 points each");
  assert.equal(forageMeals("beetroots", 3, false), 0.2);
  assert.equal(forageMeals("hay_block", undefined, true), 3, "9 wheat, 3 bread");
  assert.equal(groundFoodValue("apple", false), 0.8);
  assert.equal(groundFoodValue("sweet_berries", false), 0.4);
  assert.equal(groundFoodValue("cooked_beef", false), 1);
  assert.equal(groundFoodValue("beef", false), 1, "raw meat: a meal once cooked");
});

const WORN: KitView["worn"] = { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const kit = (items: Record<string, number>): KitView => ({ worn: WORN, items: { stone_sword: 1, stone_pickaxe: 1, shield: 1, oak_boat: 1, ...items } });

test("8z: the Nether gate counts the same points: 20 berries are 8 of 16 (the line let them in); 16 cooked meat as before", () => {
  const berries = netherKitCheck(kit({ sweet_berries: 20 }));
  assert.deepEqual(berries.missing, [`only 8 of ${KIT_FOOD} food (0 of it cooked meat)`]);
  assert.deepEqual(berries.food, { meals: 8, raw: 0, short: 8 });
  assert.deepEqual(netherKitCheck(kit({ cooked_beef: 16 })).missing, []);
  // A share short reads plainly (no float tail).
  assert.deepEqual(netherKitCheck(kit({ cooked_beef: 15, sweet_berries: 1 })).food, { meals: 15.4, raw: 0, short: 0.6 });
  assert.deepEqual(netherKitCheck(kit({ cooked_beef: 12, beef: 4, apple: 1 })).food, { meals: 12.8, raw: 4, short: 3.2 });
});

const fakeBot = (food: number, items: Array<[string, number]>): Bot => ({ food, inventory: { slots: [...new Array(9).fill(null), ...items.map(([name, count]) => ({ name, count }))] }, registry: mcData } as unknown as Bot);

test("8z: the meal by the gap (chooseFood, as on the line): at 17 the berries (2 to 19, where the body heals), at 10 the steak; a carrot fills 3 exactly", () => {
  assert.equal(chooseFood(fakeBot(17, [["cooked_beef", 4], ["sweet_berries", 4]])), "sweet_berries");
  assert.equal(chooseFood(fakeBot(19, [["cooked_beef", 4], ["sweet_berries", 4]])), "sweet_berries");
  assert.equal(chooseFood(fakeBot(10, [["cooked_beef", 4], ["sweet_berries", 4]])), "cooked_beef", "a big gap: the big meal");
  assert.equal(chooseFood(fakeBot(17, [["cooked_beef", 4], ["sweet_berries", 4], ["carrot", 2]])), "carrot");
  assert.equal(chooseFood(fakeBot(17, [["cooked_beef", 4]])), "cooked_beef", "nothing small: the meal there is (the body heals only from 18)");
  // 8i's poisoned choice stays: the most saturation, whatever it overshoots.
  assert.equal(chooseFood(fakeBot(17, [["cooked_beef", 4], ["sweet_berries", 4]]), false, "saturation"), "cooked_beef");
});

test(`8z: the FOOD LOW line under the reserve of ${FOOD_RESERVE} meals, in the overworld once a pickaxe is made (the first food after the wooden tools: advice, not a gate)`, () => {
  assert.equal(FOOD_RESERVE, 6);
  const line = lowFoodLine(fakeObservation({ inventory: { stone_pickaxe: 1, sweet_berries: 14 } }));
  assert.equal(line, "FOOD LOW: 5.6 meals carried (a meal is 5 food points: a cooked meat or bread; a berry 0.4), under the reserve of 6 (healing from 4 to 20 eats some 5). Get food before it runs out, not at 0: mc.gatherFood() hunts at the surface by day (from below ground it climbs up first; timeout_seconds 600).");
  assert.match(lowFoodLine(fakeObservation({ inventory: { wooden_pickaxe: 1 } })), /^FOOD LOW: no food carried \(/);
  assert.match(lowFoodLine(fakeObservation({ inventory: { wooden_pickaxe: 1, cooked_beef: 2, chicken: 3 } })), /^FOOD LOW: 2 meals carried and 3 raw the body cooks \(a meal/);
  assert.equal(lowFoodLine(fakeObservation({ inventory: { stone_pickaxe: 1, cooked_beef: 6 } })), "", "the reserve carried");
  assert.equal(lowFoodLine(fakeObservation({ inventory: { stone_pickaxe: 1, cooked_beef: 3, beef: 3 } })), "", "with the raw the body cooks");
  assert.equal(lowFoodLine(fakeObservation({ inventory: { oak_log: 4 } })), "", "before the wooden pickaxe: the wood and the tools first");
  assert.equal(lowFoodLine(fakeObservation({ dimension: "the_nether", inventory: { stone_pickaxe: 1 } })), "", "the overworld's search only");
  // In the observation, after the NO FOOD line's place; not both.
  assert.match(renderObservation(fakeObservation({ inventory: { stone_pickaxe: 1, sweet_berries: 14 } })), /\nFOOD LOW: 5\.6 meals carried/);
  const starving = renderObservation(fakeObservation({ health: 5, food: 16, inventory: { stone_pickaxe: 1 } }));
  assert.match(starving, /NO FOOD, health 5\/20/);
  assert.doesNotMatch(starving, /FOOD LOW/);
});
