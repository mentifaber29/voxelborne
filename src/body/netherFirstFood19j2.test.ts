// 19j2: the Nether's food gate 40 on the first way in of the End run (netherFirstFood.ts, the owner's word of 2026-12-04), the
// words that carry it (netherKit.ts netherKitCheck and kitRefusal, deathWatch.ts the PORTAL line, gatherFood.ts nextWords) and
// the observation's FOOD AHEAD line under the number (render.ts foodAheadLine): 19j's number, else the first way in's gate.
// Pure, no server (docs/phases/19j2.md).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { portalLine } from "../brain/deathWatch";
import { foodAheadLine, foodAheadLineKnobs } from "../brain/render";
import { setEndRun } from "./bowLock";
import { nextWords } from "./gatherFood";
import { FULL_NETHER_SET, GATHER_CALL, KIT_FOOD, gatherCall, kitRefusal, kitViewOf, netherKitCheck } from "./netherKit";
import { NETHER_FIRST_FOOD, firstNetherFoodKnobs, firstWayWords, netherEnteredOf, netherFoodGate, netherFoodGateOf, setNetherEntered } from "./netherFirstFood";
import { aheadWords, foodAheadFor } from "./netherOut";
import type { Observation } from "./observe";

const kitWorn = { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const kitItems = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, iron_sword: 1, iron_pickaxe: 1, shield: 3, oak_boat: 2, cobblestone: 16, coal: 4, iron_ingot: 12 };

test("19j2 the gate's meals: 40 on the End run's first way in with the knob on; 16 on a later one, outside the End run, with the knob off", () => {
  assert.equal(NETHER_FIRST_FOOD, 40);
  assert.equal(KIT_FOOD, 16);
  assert.equal(firstNetherFoodKnobs.gate, true, "on by default (the owner's word)");
  assert.equal(netherFoodGate({ on: true, endRun: true, entered: false }), 40);
  assert.equal(netherFoodGate({ on: true, endRun: true, entered: true }), 16, "a later way in");
  assert.equal(netherFoodGate({ on: true, endRun: false, entered: false }), 16, "not the End run");
  assert.equal(netherFoodGate({ on: false, endRun: true, entered: false }), 16, "the knob off: the line");
});

test("19j2 the kit at 40: 39 refused, 40 in; the refusal's words name the 40; at 16 the line's words byte for byte", () => {
  const at = (meals: number, gate?: number) => netherKitCheck({ worn: kitWorn, items: { ...kitItems, cooked_beef: meals } }, null, gate);
  const r39 = at(39, 40);
  assert.deepEqual(r39.missing, ["only 39 of 40 food (39 of it cooked meat)"]);
  assert.equal(r39.food.short, 1);
  assert.equal(r39.foodGate, 40);
  assert.deepEqual(at(40, 40).missing, []);
  assert.deepEqual(at(16, 40).missing, ["only 16 of 40 food (16 of it cooked meat)"]);
  assert.deepEqual(at(16).missing, [], "16 on a later way in");
  assert.equal(at(16).foodGate, undefined);
  const text = kitRefusal(at(22, 40));
  assert.match(text, /^not into the Nether without the full set \(an iron \(or better\) chestplate, leggings and boots worn, a stone or better sword, a pickaxe, a shield, 40 food \(meat cooked; on the first way in of a run for the dragon, 16 on the later ones\) and a boat\): only 22 of 40 food \(22 of it cooked meat\)\. Make first: food, 40 or more, all of it in one go before you go down \(not a piece at a time between trips to the portal\): mc\.gatherFood\(\) in one program/);
  assert.match(text, /stops at 64 meals \(a stock for the whole run: .*\); the gate itself is 40 on the first way into the Nether in a run for the dragon \(16 on the later ones\)\. No golden helmet is needed/);
  // The line's words at 16: unchanged.
  assert.equal(gatherCall(), GATHER_CALL);
  assert.match(GATHER_CALL, /the gate itself is 16$/);
  assert.equal(FULL_NETHER_SET, "an iron (or better) chestplate, leggings and boots worn, a stone or better sword, a pickaxe, a shield, 16 food (meat cooked) and a boat");
  assert.match(kitRefusal(at(8)), /a shield, 16 food \(meat cooked\) and a boat\): only 8 of 16 food .* the gate itself is 16\. No golden helmet/);
  // The raw that covers the 40: the cook's words.
  assert.match(netherKitCheck({ worn: kitWorn, items: { ...kitItems, cooked_beef: 30, beef: 12 } }, null, 40).make[0], /^food, 40 or more: the body cooks the 12 raw you carry itself/);
});

/** A bot with `meals` cooked beef and the kit, in `dimension`, its dimension turned by the "game" event as mineflayer does. */
function fakeBot(dimension: string, meals: number): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[5] = { name: "iron_helmet", count: 1 };
  slots[6] = { name: "iron_chestplate", count: 1 };
  slots[7] = { name: "iron_leggings", count: 1 };
  slots[8] = { name: "iron_boots", count: 1 };
  let i = 9;
  for (const [name, count] of Object.entries({ iron_sword: 1, iron_pickaxe: 1, shield: 3, oak_boat: 2, cobblestone: 16, coal: 4, iron_ingot: 12, cooked_beef: meals })) if (count > 0) slots[i++] = { name, count };
  Object.assign(bot, { game: { dimension }, inventory: { slots } });
  return bot;
}

const turn = (bot: Bot & EventEmitter, dimension: string): void => {
  (bot as unknown as { game: { dimension: string } }).game.dimension = dimension;
  bot.emit("game");
};

test("19j2 on a bot: 40 in the End run until the dimension turns to the Nether; 16 after, back in the overworld too; outside the End run 16", () => {
  const bot = fakeBot("overworld", 39);
  assert.equal(netherFoodGateOf(bot), 16, "no End run");
  setEndRun(bot, true);
  assert.equal(netherFoodGateOf(bot), 40);
  assert.deepEqual(netherKitCheck(kitViewOf(bot), null, netherFoodGateOf(bot)).missing, ["only 39 of 40 food (39 of it cooked meat)"], "mc.enterPortal's check: refused");
  turn(bot, "the_nether");
  assert.equal(netherEnteredOf(bot), true);
  turn(bot, "overworld");
  assert.equal(netherFoodGateOf(bot), 16, "the later way in");
  assert.deepEqual(netherKitCheck(kitViewOf(bot), null, netherFoodGateOf(bot)).missing, []);
  // A bot read first in the Nether (a start there): been in.
  const there = fakeBot("the_nether", 20);
  setEndRun(there, true);
  assert.equal(netherFoodGateOf(there), 16);
  // The knob off: the line.
  const off = fakeBot("overworld", 20);
  setEndRun(off, true);
  firstNetherFoodKnobs.gate = false;
  try {
    assert.equal(netherFoodGateOf(off), 16);
  } finally {
    firstNetherFoodKnobs.gate = true;
  }
  assert.equal(netherFoodGateOf(off), 40);
  setNetherEntered(off, true);
  assert.equal(netherFoodGateOf(off), 16);
});

test("19j2 mc.gatherFood's next words under the first way in's 40: no 'go on' (z19a-s1: 'the food is there (17.4 meals): go on'); at 16 the line's", () => {
  assert.equal(nextWords("target", 17.4, 0, 16), "the food is there (17.4 meals): go on, down to cast the portal or to it", "the line");
  assert.equal(nextWords("target", 17.4, 0, 16, undefined, null, 40), `17.4 meals, the 16 asked for; ${firstWayWords(40)}: call mc.gatherFood() again (with no meals given it goes on to 64) before you go down`);
  assert.equal(firstWayWords(40), "the first way into the Nether in this run takes 40 meals (the body's gate: mc.enterPortal refuses under it; 16 on the later ways in)");
  assert.equal(nextWords("target", 40, 0, 40, undefined, null, 40), "the food is there (40 meals): go on, down to cast the portal or to it");
  assert.equal(nextWords("target", 8, 0, 8, undefined, null, 16), "the food is there (8 meals): go on, down to cast the portal or to it", "under the 16 as on the line");
  const night = nextWords("night", 20, 0, 64, undefined, null, 40);
  assert.match(night, /^the first way into the Nether in this run takes 40 meals .*; night: no hunt until day; .*; then call mc\.gatherFood\(\) again$/);
  assert.match(nextWords("night", 20, 0, 64), /^the Nether's 16 are there; night: .* again or go on$/, "the line");
  assert.match(nextWords("night", 41, 0, 64, undefined, null, 40), /^the Nether's 40 are there; night: .* again or go on$/);
  assert.equal(nextWords("time", 20, 0, 64, undefined, null, 40), nextWords("time", 20, 0, 64), "its time: as before");
});

/** An overworld observation: the kit worn, `items`, no portal near. */
function obs(items: Record<string, number>, extra: Partial<Observation> = {}): Observation {
  return { dimension: "overworld", position: { x: 0, y: 64, z: 0 }, armor: { ...kitWorn, offhand: "shield" }, inventory: items, blocks: [], ...extra } as unknown as Observation;
}

test("19j2 the FOOD AHEAD line: 19j's number under it in the overworld (z19b-s2 at 112.4 min), none at or over it, none in the Nether", () => {
  const a = foodAheadFor({ way: 680, rods: 4, pearls: 0 })!;
  // night1 (render.ts inGearAtNight): the kit worn with its shield is full gear: no "by day".
  assert.equal(
    foodAheadLine(obs({ ...kitItems, cooked_beef: 8 }, { foodAhead: a })),
    `FOOD AHEAD: 8 meals carried; ${aheadWords(a)}. Get the rest first, in one go, before you go back to the portal (in full gear the night is no reason to wait for the day: mc.gatherFood() hunts on at night then; with no meals given it stops at 64).`
  );
  assert.match(foodAheadLine(obs({ cooked_beef: 17 }, { foodAhead: a })), /^FOOD AHEAD: 17 meals carried; going back for the 3 rods and 14 pearls still to get \(680 blocks from the Nether portal\) takes about 52 meals carried in: /, "with the kit short too");
  assert.equal(foodAheadLine(obs({ ...kitItems, cooked_beef: 52 }, { foodAhead: a })), "", "52 carried");
  assert.equal(foodAheadLine(obs({ ...kitItems, cooked_beef: 8 }, { foodAhead: a, dimension: "the_nether" } as Partial<Observation>)), "", "the Nether: FOOD OUT says it");
  assert.equal(foodAheadLine(obs({ ...kitItems, cooked_beef: 8 })), "", "no number: no line");
  foodAheadLineKnobs.line = false;
  try {
    assert.equal(foodAheadLine(obs({ ...kitItems, cooked_beef: 8 }, { foodAhead: a })), "", "the knob off: the line");
  } finally {
    foodAheadLineKnobs.line = true;
  }
});

test("19j2 the FOOD AHEAD line before the first way in: with all of the set but the food under 40; none with more missing, with the raw that covers it, at 40, at the line's 16", () => {
  // night1 (render.ts inGearAtNight): the kit worn with its shield is full gear: no "by day".
  assert.equal(
    foodAheadLine(obs({ ...kitItems, cooked_beef: 22 }, { netherFoodGate: 40 })),
    `FOOD AHEAD: 22 meals carried, and all of the Nether set but the food: ${firstWayWords(40)}. Get them first, in one go, before you go down to cast the portal or to it (in full gear the night is no reason to wait for the day: mc.gatherFood() hunts on at night then; with no meals given it stops at 64).`
  );
  assert.match(foodAheadLine(obs({ ...kitItems, iron_ingot: 0, cooked_beef: 22, beef: 3 }, { netherFoodGate: 40 })), /^FOOD AHEAD: 22 meals carried and 3 raw, and all of the Nether set but the food/, "the iron reserve short aside");
  assert.equal(foodAheadLine(obs({ ...kitItems, cooked_beef: 40 }, { netherFoodGate: 40 })), "");
  // 19j3 names the 40 with a piece missing too (foodAheadLineKnobs.early, netherFirstFood19j3.test.ts); 19j2's line had none.
  foodAheadLineKnobs.early = false;
  try {
    assert.equal(foodAheadLine(obs({ ...kitItems, shield: 0, cooked_beef: 22 }, { netherFoodGate: 40, armor: { ...kitWorn, offhand: null } } as Partial<Observation>)), "", "no shield: the gear first");
  } finally {
    foodAheadLineKnobs.early = true;
  }
  assert.equal(foodAheadLine(obs({ ...kitItems, cooked_beef: 22, beef: 18 }, { netherFoodGate: 40 })), "", "the raw covers it: the COOKING line says it");
  assert.equal(foodAheadLine(obs({ ...kitItems, cooked_beef: 10 })), "", "the gate's 16 (no netherFoodGate): no line, as on the line");
});

test("19j2 the PORTAL line on the first way in: the refusal names the 40", () => {
  const byPortal = (meals: number, gate?: number): Observation =>
    obs({ ...kitItems, cooked_beef: meals }, { blocks: [{ name: "nether_portal", count: 6, nearest: { x: 2, y: 64, z: 2 }, distance: 3 }], ...(gate ? { netherFoodGate: gate } : {}) } as Partial<Observation>);
  assert.equal(portalLine(byPortal(22)), "", "the line: the full set with 16 or more");
  assert.match(portalLine(byPortal(22, 40)), /^NETHER PORTAL 3 blocks away, and you have only 22 of 40 food \(22 of it cooked meat\): the body does not go into the Nether without the full set .* Make first, here in the overworld: food, 40 or more, .* the gate itself is 40 on the first way into the Nether in a run for the dragon \(16 on the later ones\)\./);
  assert.equal(portalLine(byPortal(40, 40)), "");
});
