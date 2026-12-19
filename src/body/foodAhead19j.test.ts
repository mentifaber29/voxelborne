// 19j: the food for the way back into the Nether, named by the work left there (netherOut.ts foodAheadFor, foodAheadNow) in
// the words that send the bot for food: FOOD OUT and the searches' next (outNext), the cage's stop and refusal
// (blazeCage.ts cageFoodNext), the pearl hunt's next (pearlHunt.ts nextOf), the kit's refusal and the PORTAL line
// (netherKit.ts, deathWatch.ts), mc.gatherFood's next words (gatherFood.ts nextWords). z19b-s2's cage 680 blocks from its
// portal and z19d-s5's forest 441 blocks from its own (snapshot of e8efd24d; docs/phases/19j.md). Pure, no server.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { portalLine } from "../brain/deathWatch";
import { cageFoodNext } from "./blazeCage";
import { nextWords } from "./gatherFood";
import { KIT_FOOD, kitRefusal, netherKitCheck } from "./netherKit";
import {
  CAGE_MEALS_PER_ROD,
  HUNT_MEALS_PER_PEARL,
  aheadBackWords,
  aheadWords,
  foodAheadFor,
  foodAheadKnobs,
  foodAheadNow,
  forgetFoodAhead,
  forgetOutLatch,
  kitAheadOf,
  outLine,
  outNext,
  outReadingOf
} from "./netherOut";
import type { Observation } from "./observe";
import { nextOf } from "./pearlHunt";
import { noteNetherArrival } from "./warpedForest";

test("19j the number: the mark at the work, the way to it at a meal each 80 blocks, the work left; z19b-s2's cage and z19d-s5's forest", () => {
  assert.equal(CAGE_MEALS_PER_ROD, 2.5);
  assert.equal(HUNT_MEALS_PER_PEARL, 1.5);
  // z19b-s2 back in the overworld at 112.4 min: the cage's stop 680 blocks from (-999, 63, -2133), 4 rods, no pearl.
  assert.deepEqual(foodAheadFor({ way: 680, rods: 4, pearls: 0 }), { need: 52, way: 680, mark: 14.5, wayMeals: 8.5, work: 28.5, rods: 3, pearls: 14, gate: false });
  // z19b-s2 at 232.7: the cage's refusal 682 blocks off ("only 13 meals: 14.5 are kept"), 4 rods, 4 pearls.
  assert.deepEqual(foodAheadFor({ way: 682, rods: 4, pearls: 4 }), { need: 46, way: 682, mark: 14.5, wayMeals: 8.5, work: 22.5, rods: 3, pearls: 10, gate: false });
  // z19d-s5 at 300.6: the hunt's stop 441 blocks from (-747, 37, 1230), the rods in, 4 pearls.
  assert.deepEqual(foodAheadFor({ way: 441, rods: 7, pearls: 4 }), { need: 32, way: 441, mark: 11.5, wayMeals: 5.5, work: 15, rods: 0, pearls: 10, gate: false });
  // z19d-s5 at 197.0: the first visit went under the mark 200 blocks off, 2 pearls.
  assert.equal(foodAheadFor({ way: 200, rods: 7, pearls: 2 })?.need, 29);
  // Eyes and powder are counted by the reader; 14 pearls or more: the hunt's work is done (12 before pearl1).
  assert.equal(foodAheadFor({ way: 680, rods: 7, pearls: 14 }), null, "nothing left there");
  assert.equal(foodAheadFor({ way: 680, rods: 7, pearls: 15 }), null);
  assert.equal(foodAheadFor({ way: 100, rods: 6, pearls: 15 }), null, "11 meals: the gate's 16 cover it");
  assert.equal(foodAheadFor({ way: 680, rods: 7, pearls: 12 })?.pearls, 2, "pearl1: 12 leave 2 to get");
  assert.equal(foodAheadFor({ way: null, rods: 0, pearls: 0 }), null, "no portal known");
  assert.equal(foodAheadFor({ way: 3000, rods: 0, pearls: 0 })?.need, 64, "at most mc.gatherFood's own 64");
  assert.ok((foodAheadFor({ way: 0, rods: 0, pearls: 0 })?.need ?? 0) > KIT_FOOD, "the whole Nether's work at the portal: 6 + 17.5 + 21");
});

test("19j the words: the overworld's and the Nether's, with the number and its parts", () => {
  const a = foodAheadFor({ way: 680, rods: 4, pearls: 0 })!;
  assert.equal(aheadWords(a), "going back for the 3 rods and 14 pearls still to get (680 blocks from the Nether portal) takes about 52 meals carried in: 14.5 to get back out from there, 8.5 for the way to it, about 28.5 for the rods and pearls; with the gate's 16 the food runs out before them");
  assert.equal(aheadBackWords(a), "with no meals given (it goes on to 64), about 52 at the least before you come back for the 3 rods and 14 pearls still to get (680 blocks from the portal: 14.5 to get back out from there, 8.5 for the way in, about 28.5 for the rods and pearls; with the gate's 16 the food runs out before them)");
  const d = foodAheadFor({ way: 441, rods: 7, pearls: 4 })!;
  assert.equal(aheadWords(d), "going back for the 10 pearls still to get (441 blocks from the Nether portal) takes about 32 meals carried in: 11.5 to get back out from there, 5.5 for the way to it, about 15 for the pearls; with the gate's 16 the food runs out before them");
  assert.match(aheadWords(foodAheadFor({ way: 600, rods: 6, pearls: 14 })!), /^going back for the 1 rod still to get .* about 2\.5 for the rods;/);
  assert.deepEqual(kitAheadOf(a), { need: 52, words: aheadWords(a), gate: false });
  assert.equal(kitAheadOf(null), null);
});

test("19j the Nether's lines: FOOD OUT and the searches' next, the cage's refusal, the hunt's stop; without it the line's words", () => {
  const a = foodAheadFor({ way: 680, rods: 4, pearls: 0 })!;
  const r = { portal: { x: -999, y: 63, z: -2133 }, way: 562, direction: "west" };
  assert.equal(outNext({ ...r, ahead: a }), `out for food now, not at 0: walk to the portal at (-999, 63, -2133), 562 blocks west (mc.goTo it), mc.enterPortal() lets you out, then mc.gatherFood() at the surface ${aheadBackWords(a)}; a lone hoglin or a brown and a red mushroom in sight on the way the body takes itself; then back for the rest`);
  assert.equal(outNext({ ...r, ahead: null }), outNext(r));
  assert.equal(outNext(r), "out for food now, not at 0: walk to the portal at (-999, 63, -2133), 562 blocks west (mc.goTo it), mc.enterPortal() lets you out, then mc.gatherFood() at the surface; a lone hoglin or a brown and a red mushroom in sight on the way the body takes itself; then back for the rest", "the line's words");
  // z19b-s2 at 227.0: the cage refused 682 blocks from its portal with 13 meals.
  const b = foodAheadFor({ way: 682, rods: 4, pearls: 4 })!;
  const cage = { rods: 4, rodsWanted: 7, meals: 13, spawner: { x: -325, y: 74, z: -2224 }, reserve: 14.5 };
  assert.match(cageFoodNext({ ...cage, ahead: b }), /or the overworld's \(mc\.gatherFood\(\) by day\), with no meals given \(it goes on to 64\), about 46 at the least before you come back for the 3 rods and 10 pearls still to get \(682 blocks from the portal: 14\.5 to get back out from there, 8\.5 for the way in, about 22\.5 for the rods and pearls; with the gate's 16 the food runs out before them\); then come back to this cage \(remembered: the blaze cage at -325,74,-2224\) with more than 14\.5: mc\.blazeCage/);
  assert.equal(cageFoodNext({ ...cage, ahead: null }), cageFoodNext(cage));
  assert.match(cageFoodNext(cage), /or the overworld's \(mc\.gatherFood\(\) by day\); then come back to this cage/, "the line's words");
  // z19d-s5 at 286.0: the hunt's stop 441 blocks out, the portal 375 blocks off.
  const d = foodAheadFor({ way: 441, rods: 7, pearls: 4 })!;
  const hunt = { stoppedBecause: "food: 11 meals left, under the mark of 11.5 kept for the way back (441 blocks to the portal) and the surface's 6", pearls: 4, want: 14, meals: 11, back: { to: { x: -747, y: 37, z: 1230 }, what: "portal" as const, reached: false, distance: 375, direction: "south-west" } };
  assert.match(nextOf({ ...hunt, ahead: d }), /and mc\.enterPortal\(\), mc\.gatherFood\(\) at the surface with no meals given \(it goes on to 64\), about 32 at the least before you come back for the 10 pearls still to get \(441 blocks from the portal: 11\.5 to get back out from there, 5\.5 for the way in, about 15 for the pearls; with the gate's 16 the food runs out before them\), then back for the rest of the pearls/);
  assert.equal(nextOf({ ...hunt, ahead: null }), nextOf(hunt));
  assert.match(nextOf({ ...hunt, stoppedBecause: "pearls", out: hunt.stoppedBecause, pearls: 12, rods: 0, ahead: d }), /mc\.gatherFood\(\) at the surface with no meals given \(it goes on to 64\), about 32 at the least before you come back .*, then back for the rods$/);
  assert.doesNotMatch(nextOf({ ...hunt, stoppedBecause: "time", ahead: d }), /at the least/, "said only under the mark");
});

test("19j mc.gatherFood's next words: its target met or the night under the number is no \"go on\"; over it, the line's", () => {
  const a = foodAheadFor({ way: 441, rods: 7, pearls: 4 })!;
  // z19d-s5 asked for 16 some thirty times (219 to 440 min) and went in with 16.
  assert.equal(nextWords("target", 16, 0, 16, undefined, a), `16 meals, the 16 asked for; ${aheadWords(a)}: call mc.gatherFood() again (with no meals given it goes on to 64) before you go down`);
  assert.equal(nextWords("target", 40, 0, 40, undefined, a), "the food is there (40 meals): go on, down to cast the portal or to it", "over the number: as before");
  assert.equal(nextWords("target", 16, 0, 16), "the food is there (16 meals): go on, down to cast the portal or to it", "none known: the line");
  // z19b-s2 went in at night with 16 (175.6 min) after the night's "or go on".
  const night = nextWords("night", 16, 0, 64, undefined, a);
  assert.match(night, /^the Nether's 16 are there, but going back for the 10 pearls still to get \(441 blocks from the Nether portal\) takes about 32 meals carried in: .*; night: no hunt until day; .*; then call mc\.gatherFood\(\) again$/);
  assert.match(nextWords("night", 16, 0, 64), /then call mc\.gatherFood\(\) again or go on$/, "the line");
  assert.match(nextWords("night", 8, 0, 64, undefined, a), /^going back for the 10 pearls .*; night: no hunt until day; .*then call mc\.gatherFood\(\) again$/);
  assert.match(nextWords("time", 12, 0, 16, undefined, a), /^12 of 16 meals; going back for the 10 pearls .*: call mc\.gatherFood\(\) again with no meals given, it goes on outward from here to 64$/);
  assert.equal(nextWords("time", 12, 0, 64, undefined, a), "12 of 64 meals: call mc.gatherFood() again, it goes on outward from here", "a target over the number: the line");
  assert.equal(nextWords("danger: zombie 3 blocks away", 12, 0, 16, undefined, a), nextWords("danger: zombie 3 blocks away", 12, 0, 16));
});

const kitWorn = { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const kitItems = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, iron_sword: 1, iron_pickaxe: 1, shield: 3, oak_boat: 2, cobblestone: 16, coal: 4, iron_ingot: 12 };

test("19j the kit: the refusal's food words name the number; the gate stays 16 (foodAheadKnobs.gate off), with the knob on it wants the number", () => {
  const a = kitAheadOf(foodAheadFor({ way: 680, rods: 4, pearls: 0 }));
  const eight = { worn: kitWorn, items: { ...kitItems, cooked_beef: 8 } };
  const line = netherKitCheck(eight);
  const fix = netherKitCheck(eight, a);
  assert.deepEqual(fix.missing, line.missing, "the same refusal");
  assert.deepEqual(fix.missing, ["only 8 of 16 food (8 of it cooked meat)"]);
  assert.deepEqual(fix.food, line.food);
  assert.equal(fix.make[0], `${line.make[0]}; ${a!.words}`);
  assert.match(kitRefusal(fix), /the gate itself is 16; going back for the 3 rods and 14 pearls still to get \(680 blocks from the Nether portal\) takes about 52 meals carried in/);
  // 16 carried: the way in is open (the owner's 16), the words are the PORTAL line's.
  assert.deepEqual(netherKitCheck({ worn: kitWorn, items: { ...kitItems, cooked_beef: 16 } }, a).missing, []);
  // The raw that covers the gate: the cook's words, and the number after them.
  assert.match(netherKitCheck({ worn: kitWorn, items: { ...kitItems, cooked_beef: 8, beef: 9 } }, a).make[0], /^food, 16 or more: the body cooks the 9 raw .* in a furnace; going back for the 3 rods/);
  // The gate's knob (off by default): on, the way in wants the number.
  assert.equal(foodAheadKnobs.gate, false);
  const gated = netherKitCheck({ worn: kitWorn, items: { ...kitItems, cooked_beef: 16 } }, { ...a!, gate: true });
  assert.deepEqual(gated.missing, ["only 16 of 52 food (16 of it cooked meat)"]);
  assert.equal(gated.food.short, 36);
  assert.deepEqual(netherKitCheck({ worn: kitWorn, items: { ...kitItems, cooked_beef: 52 } }, { ...a!, gate: true }).missing, []);
});

/** An overworld observation by a nether portal 3 blocks off. */
function byPortal(items: Record<string, number>, foodAhead?: ReturnType<typeof foodAheadFor>): Observation {
  return {
    dimension: "overworld",
    position: { x: 0, y: 64, z: 0 },
    armor: { ...kitWorn, offhand: "shield" },
    inventory: items,
    blocks: [{ name: "nether_portal", count: 6, nearest: { x: 2, y: 64, z: 2 }, distance: 3 }],
    ...(foodAhead ? { foodAhead } : {})
  } as unknown as Observation;
}

test("19j the PORTAL line: with the full set and 16 meals the number is said (a word, not a refusal); without it no line", () => {
  const a = foodAheadFor({ way: 680, rods: 4, pearls: 0 })!;
  assert.equal(portalLine(byPortal({ ...kitItems, cooked_beef: 16 })), "", "the line: nothing to say");
  assert.equal(
    portalLine(byPortal({ ...kitItems, cooked_beef: 16 }, a)),
    `NETHER PORTAL 3 blocks away: the full set is there. But ${aheadWords(a)}, and you carry 16: get the rest first, in one go by day (mc.gatherFood(): with no meals given it stops at 64).`
  );
  assert.equal(portalLine(byPortal({ ...kitItems, cooked_beef: 52 }, a)), "", "52 carried");
  const short = portalLine(byPortal({ ...kitItems, shield: 1, cooked_beef: 16 }, a));
  assert.match(short, /^NETHER PORTAL 3 blocks away: the full set is there; the Nether kit also carries .*, and you have 1 shield of the kit's 3\. But going back for the 3 rods/);
  assert.match(portalLine(byPortal({ ...kitItems, cooked_beef: 8 }, a)), /^NETHER PORTAL 3 blocks away, and you have only 8 of 16 food .* the gate itself is 16; going back for the 3 rods and 14 pearls still to get \(680 blocks from the Nether portal\) takes about 52 meals carried in/);
});

/** A bot at `at` in `dimension` with `meals` cooked beef, `rods` blaze rods and `pearls` ender pearls. */
function fakeBot(dimension: string, at: Vec3, meals: number, rods = 0, pearls = 0): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[9] = { name: "iron_sword", count: 1 };
  if (meals > 0) slots[10] = { name: "cooked_beef", count: meals };
  if (rods > 0) slots[11] = { name: "blaze_rod", count: rods };
  if (pearls > 0) slots[12] = { name: "ender_pearl", count: pearls };
  Object.assign(bot, { game: { dimension }, entity: { position: at }, inventory: { slots, items: () => slots.filter(Boolean) }, health: 20, food: 20, entities: {} });
  return bot;
}

test("19j on a bot: the visit's farthest stop under the mark kept past the visit, read in the overworld; a new visit's stop takes its place; the knob off, the line", () => {
  // z19b-s2's first visit: the portal at (-999, 63, -2133), the cage at (-325, 74, -2224), 680 blocks off, 12 meals, 4 rods.
  const portal = new Vec3(-999, 63, -2133);
  const bot = fakeBot("minecraft:the_nether", new Vec3(-325, 74, -2224), 12, 4);
  noteNetherArrival(bot, portal);
  assert.equal(foodAheadNow(bot), null, "nothing read yet");
  const r = outReadingOf(bot);
  assert.equal(r?.way, 680);
  assert.equal(r?.ahead?.need, 52);
  assert.match(outLine(bot), / then mc\.gatherFood\(\) at the surface with no meals given \(it goes on to 64\), about 52 at the least before you come back for the 3 rods and 14 pearls still to get \(680 blocks from the portal: /);
  // The walk back, under the mark 290 blocks off: the cage's 680 kept.
  bot.entity.position = new Vec3(-709, 63, -2140);
  (bot.inventory.slots as Array<{ name: string; count: number } | null>)[10] = { name: "cooked_beef", count: 9 };
  assert.equal(outReadingOf(bot)?.way, 290);
  assert.equal(outReadingOf(bot)?.ahead?.way, 680);
  // Out in the overworld (z19b-s2 at 112.4 min with 8 meals): the same work, read there.
  Object.assign(bot, { game: { dimension: "minecraft:overworld" } });
  bot.entity.position = new Vec3(-7985, 65, -17062);
  (bot.inventory.slots as Array<{ name: string; count: number } | null>)[10] = { name: "cooked_beef", count: 8 };
  assert.equal(outReadingOf(bot), null, "no reading outside the Nether");
  assert.deepEqual(foodAheadNow(bot), foodAheadFor({ way: 680, rods: 4, pearls: 0 }));
  // The rods and the pearls in: nothing left there.
  (bot.inventory.slots as Array<{ name: string; count: number } | null>)[11] = { name: "blaze_rod", count: 7 };
  (bot.inventory.slots as Array<{ name: string; count: number } | null>)[12] = { name: "ender_pearl", count: 14 };
  assert.equal(foodAheadNow(bot), null);
  (bot.inventory.slots as Array<{ name: string; count: number } | null>)[11] = { name: "blaze_rod", count: 4 };
  (bot.inventory.slots as Array<{ name: string; count: number } | null>)[12] = null;
  // The next visit: its own stop, nearer, takes the place.
  Object.assign(bot, { game: { dimension: "minecraft:the_nether" } });
  noteNetherArrival(bot, portal);
  bot.entity.position = new Vec3(-799, 63, -2133);
  (bot.inventory.slots as Array<{ name: string; count: number } | null>)[10] = { name: "cooked_beef", count: 7 };
  assert.equal(outReadingOf(bot)?.ahead?.way, 200);
  // The knob off: no number anywhere, the line's FOOD OUT.
  foodAheadKnobs.words = false;
  try {
    assert.equal(foodAheadNow(bot), null);
    assert.equal(outReadingOf(bot)?.ahead, null);
    assert.doesNotMatch(outLine(bot), /at the least before you come back/);
    assert.match(outLine(bot), /then mc\.gatherFood\(\) at the surface; a lone hoglin/);
  } finally {
    foodAheadKnobs.words = true;
  }
  forgetFoodAhead(bot);
  forgetOutLatch(bot);
  assert.equal(foodAheadNow(bot), null);
});
