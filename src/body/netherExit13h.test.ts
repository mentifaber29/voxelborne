// 13h, the owner's word ("Portal refused"): mc.enterPortal out of the Nether refused while the Nether's step is open
// (rods under 7 or pearls under 14, 12 before pearl1; the stage counter's counting) and the kit and food are fine; out with the step done, or
// with what the Nether cannot give back used up. The reading of the kit and the step, the refusal, its exceptions, its words.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { EXIT_FOOD_RESERVE, EXIT_HELD_MS, exitHeld, exitReadingOf, exitRefusalOf, exitRefusalText, exitRefused, goToPortalRefusal, shutPortalsWhileHeld, stepOpen, usedUp, type ExitReading, type KnownPlace } from "./netherExit";
import type { KitView } from "./netherKit";
import { noteWarped } from "./warpedForest";

const WORN: KitView["worn"] = { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };

/** The run's kit in the Nether (z11z-s3's at its exit: 0 rods, 6 pearls, the kit and food fine), with `items` over it. */
function view(items: Record<string, number> = {}, worn: Partial<KitView["worn"]> = {}): KitView {
  return {
    worn: { ...WORN, ...worn },
    items: { iron_sword: 1, iron_pickaxe: 1, shield: 3, cooked_beef: 20, cobblestone: 32, ender_pearl: 6, ...items }
  };
}

const reading = (items: Record<string, number> = {}, worn: Partial<KitView["worn"]> = {}, forestKnown = false): ExitReading =>
  exitReadingOf(view(items, worn), "the_nether", forestKnown);

/** The same reading without some items (count 0 drops them). */
function without(names: string[], over: Record<string, number> = {}): ExitReading {
  const v = view(over);
  for (const n of names) delete v.items[n];
  return exitReadingOf(v, "the_nether", false);
}

test("13h the reading: rods and pearls as the stage counter counts them, the meals, the armour, the gear", () => {
  const r = reading();
  assert.equal(r.rods, 0);
  assert.equal(r.pearls, 6);
  assert.equal(r.meals, 20);
  assert.equal(r.armourWorn, true);
  assert.equal(r.shields, 3);
  assert.equal(r.pickaxes, 1);
  assert.equal(r.swordTier, 3);
  // Powder and eyes count back: 2 powder a rod, an eye half a rod and one pearl.
  assert.equal(reading({ blaze_rod: 5, blaze_powder: 2, ender_eye: 2 }).rods, 7);
  assert.equal(reading({ ender_pearl: 9, ender_eye: 3 }).pearls, 12);
  // The head is none of it (the golden helmet is made in the Nether, 11s; already in the forest, none).
  assert.equal(reading({}, { head: null }).armourWorn, true);
  assert.equal(reading({}, { chest: null }).armourWorn, false);
  assert.equal(reading({}, { legs: "chainmail_leggings" }).armourWorn, false);
  assert.equal(reading({}, { feet: "diamond_boots" }).armourWorn, true);
  assert.equal(reading({}, { chest: "netherite_chestplate" }).armourWorn, true);
});

test("13h the step: open with rods under 7 or pearls under 14 (pearl1; 12 before), done with both", () => {
  assert.equal(stepOpen({ rods: 7, pearls: 14 }), false);
  assert.equal(stepOpen({ rods: 6.5, pearls: 14 }), true);
  assert.equal(stepOpen({ rods: 7, pearls: 13 }), true);
  assert.equal(stepOpen({ rods: 7, pearls: 12 }), true, "pearl1: 12 are short");
  assert.equal(stepOpen({ rods: 0, pearls: 6 }), true, "z11z-s3's exit");
  assert.equal(stepOpen({ rods: 9, pearls: 16 }), false);
});

test("13h the kit and food fine: nothing used up with the run's kit, a shield, a pickaxe or a sword that can be made here", () => {
  assert.equal(usedUp(reading()), null);
  assert.equal(usedUp(reading({ cooked_beef: 7 })), null, "above the reserve");
  // A shield: none left, but iron for one (an ingot, a block, 9 nuggets, raw iron with fuel).
  for (const iron of [{ iron_ingot: 1 }, { iron_block: 1 }, { iron_nugget: 9 }, { raw_iron: 1, coal: 1 }] as Array<Record<string, number>>) {
    assert.equal(usedUp(without(["shield"], iron)), null, JSON.stringify(iron));
  }
  // A pickaxe: of carried wood (stems count 4 planks each), or stone and sticks; or of a known forest's stems.
  assert.equal(usedUp(without(["iron_pickaxe"], { warped_stem: 2 })), null, "2 stems: 8 planks, 3 for the head and the sticks of the rest");
  assert.equal(usedUp(without(["iron_pickaxe"], { stick: 2 })), null, "the cobblestone carried and 2 sticks");
  assert.equal(usedUp(without(["iron_pickaxe"], { crimson_planks: 3, stick: 2 })), null);
  assert.equal(usedUp(exitReadingOf({ worn: WORN, items: { iron_sword: 1, shield: 1, cooked_beef: 20 } }, "the_nether", true)), null, "a forest known: its stems");
  // A sword: a stone one of cobblestone or blackstone and a stick.
  assert.equal(usedUp(without(["iron_sword"], { stick: 1 })), null);
  assert.equal(usedUp(without(["iron_sword", "cobblestone"], { blackstone: 2, warped_planks: 2 })), null, "sticks of planks");
});

test("13h what the Nether cannot give back: the food at or under the reserve, the armour, a shield without iron, a pickaxe or a sword with nothing to make it", () => {
  assert.match(usedUp(reading({ cooked_beef: EXIT_FOOD_RESERVE })) ?? "", /^6 meals, at or under the reserve of 6$/);
  assert.match(usedUp(reading({ cooked_beef: 3 })) ?? "", /^3 meals/);
  assert.match(usedUp(reading({}, { legs: null })) ?? "", /iron chestplate, leggings or boots no longer worn/);
  assert.match(usedUp(without(["shield"])) ?? "", /^no shield and no iron for one$/);
  assert.match(usedUp(without(["shield"], { raw_iron: 2 })) ?? "", /no shield/, "raw iron and no fuel");
  assert.match(usedUp(without(["shield"], { iron_nugget: 8 })) ?? "", /no shield/);
  assert.match(usedUp(without(["iron_pickaxe", "cobblestone"])) ?? "", /^no pickaxe and nothing to make one$/);
  // The wood counted as the wood reserve counts it (woodReserve.ts): a mushroom stem is no wood; a stripped stem is 4 planks.
  assert.match(usedUp(without(["iron_pickaxe", "cobblestone"], { mushroom_stem: 4 })) ?? "", /^no pickaxe/);
  assert.equal(usedUp(without(["iron_pickaxe", "cobblestone"], { stripped_warped_stem: 2 })), null);
  assert.match(usedUp(without(["iron_pickaxe"], { stick: 1 })) ?? "", /no pickaxe/, "3 cobblestone but 1 stick and no wood");
  assert.match(usedUp(without(["iron_sword", "cobblestone"])) ?? "", /no stone or better sword/);
  assert.match(usedUp(without(["iron_sword"], { wooden_sword: 1 })) ?? "", /no stone or better sword/, "a wooden one is not enough, and no stick");
});

test("13h the refusal: in the Nether, the step open and the kit and food fine; never in the overworld or the End", () => {
  assert.equal(exitRefused(reading()), true, "z11z-s3's exit: 0 rods, 6 pearls, the kit fine");
  assert.equal(exitRefused(reading({ blaze_rod: 7 })), true, "the pearls short");
  assert.equal(exitRefused(reading({ blaze_rod: 7, ender_pearl: 14 })), false, "the step done: out as usual");
  assert.equal(exitRefused(reading({ blaze_rod: 6, blaze_powder: 2, ender_pearl: 14 })), false, "powder counts back");
  assert.equal(exitRefused(reading({ cooked_beef: 6 })), false, "the food used up");
  assert.equal(exitRefused(without(["shield"])), false, "no shield and no iron");
  assert.equal(exitRefused(without(["iron_pickaxe", "cobblestone"])), false, "no pickaxe and nothing to make one");
  assert.equal(exitRefused(reading({}, { chest: null })), false, "the armour gone");
  assert.equal(exitRefused(exitReadingOf(view(), "overworld", false)), false);
  assert.equal(exitRefused(exitReadingOf(view(), "the_end", false)), false);
});

const FORTRESS: KnownPlace = { at: { x: 393, y: 57, z: -1078 }, distance: 201.4, direction: "east" };
const FOREST: KnownPlace = { at: { x: -40, y: 70, z: 12 }, distance: 88, direction: "west" };

test("13h the refusal's words: what is open, where the known places are, the way round or the fight, the owner's rule once", () => {
  const text = exitRefusalText(reading(), { fortress: FORTRESS, forest: FOREST });
  assert.match(text, /^Not out of the Nether: its work is open \(blaze rods 0 of 7, ender pearls 6 of 14\) and the kit and food are fine \(20 meals\); the owner's rule: danger is no reason to leave the Nether/);
  assert.equal(text.split("danger is no reason to leave the Nether").length - 1, 1, "said once");
  assert.match(text, /the rods: the fortress seen at \(393, 57, -1078\), 201 blocks east of here: return await mc\.findFortress\(\{ maxSeconds: 560 \}\) walks back to it, then mc\.blazeCage\(\{ rods: 7 \}\)/);
  assert.match(text, /the pearls: the warped forest seen at \(-40, 70, 12\), 88 blocks west of here: return await mc\.pearlHunt\(\)/);
  assert.match(text, /a hoglin: mc\.attack it alone, the shield up until its blow, the sword at once after/);
  assert.match(text, /a way round it/);
  assert.doesNotMatch(text, /Make first/, "nothing to make");
  assert.match(text, /The way out stays open for the work done \(7 rods and 14 pearls\)/);
  // Only what is open; nothing known: the searches.
  const pearls = exitRefusalText(reading({ blaze_rod: 7 }), { fortress: null, forest: null });
  assert.match(pearls, /its work is open \(ender pearls 6 of 14\)/);
  assert.doesNotMatch(pearls, /the rods:/);
  assert.match(pearls, /the pearls: return await mc\.pearlHunt\(\) in a program of timeout_seconds 600 \(it searches for a warped forest itself\)/);
  const rods = exitRefusalText(reading({ ender_pearl: 14 }), { fortress: null, forest: null });
  assert.match(rods, /its work is open \(blaze rods 0 of 7\)/);
  assert.match(rods, /the rods: return await mc\.findFortress\(\{ maxSeconds: 560 \}\) in a program of timeout_seconds 600, again while its stoppedBecause is "time", then mc\.blazeCage/);
  assert.doesNotMatch(rods, /the pearls:/);
  // What can be made here is named.
  const make = exitRefusalText(without(["shield", "iron_pickaxe"], { iron_ingot: 1, warped_stem: 2 }), { fortress: null, forest: FOREST });
  assert.match(make, /Make first, here: a shield \(6 planks of the stems and 1 iron ingot\); a pickaxe of what you carry\./);
});

const PORTAL_ID = 294;

/** A bot with what the refusal reads: the dimension, the slots, the position; in the End run unless `endRun` is false. */
function fakeBot(items: Array<[string, number]>, dimension = "the_nether", endRun = true): Bot {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[5] = { name: "golden_helmet", count: 1 };
  slots[6] = { name: "iron_chestplate", count: 1 };
  slots[7] = { name: "iron_leggings", count: 1 };
  slots[8] = { name: "iron_boots", count: 1 };
  slots[45] = { name: "shield", count: 1 };
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count }));
  Object.assign(bot, {
    game: { dimension: `minecraft:${dimension}` },
    entity: { position: new Vec3(0, 64, 0) },
    inventory: { slots, items: () => slots.filter(Boolean) },
    health: 20,
    food: 20,
    entities: {},
    username: "Fake",
    registry: { blocksByName: { nether_portal: { id: PORTAL_ID } } },
    // A portal's cells at x 3 and 4, y 64 to 66, z 0 (the plane north to south of the bot's feet at (0, 64, 0)).
    blockAt: (p: Vec3) => ({ name: p.z === 0 && (p.x === 3 || p.x === 4) && p.y >= 64 && p.y <= 66 ? "nether_portal" : "air" })
  });
  setEndRun(bot, endRun);
  return bot;
}

test("13h mc.enterPortal's refusal on a bot: in the End run the step open refuses, each time; the food short, the step done, the overworld or another task let it go", () => {
  const kit: Array<[string, number]> = [["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16], ["ender_pearl", 6]];
  const bot = fakeBot(kit);
  const first = exitRefusalOf(bot);
  assert.match(first ?? "", /^Not out of the Nether: its work is open \(blaze rods 0 of 7, ender pearls 6 of 14\)/);
  assert.equal(exitRefusalOf(bot), first, "not once a visit: each time");
  noteWarped(bot, { x: 100, y: 70, z: 0 }, "warped_nylium");
  assert.match(exitRefusalOf(bot) ?? "", /the warped forest seen at \(100, 70, 0\), 100 blocks \w+ of here/);
  assert.equal(exitRefusalOf(fakeBot([["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 5], ["ender_pearl", 6]])), null, "few meals: out");
  assert.equal(exitRefusalOf(fakeBot([...kit, ["blaze_rod", 7], ["ender_pearl", 8]])), null, "7 rods and 14 pearls: out");
  assert.equal(exitRefusalOf(fakeBot([...kit, ["blaze_rod", 7], ["ender_eye", 8]])), null, "eyes count as pearls (and half a rod)");
  assert.equal(exitRefusalOf(fakeBot(kit, "overworld")), null, "into the Nether: the kit check's, not this");
  assert.equal(exitRefusalOf(fakeBot(kit, "the_nether", false)), null, "not the End run (a goal without the dragon: \"bring 6 blaze rods back\"): out as before");
});

test("13h the walks: a portal's cells avoided while the way out is refused (every copy of the movements), open again once it is not", () => {
  const kit: Array<[string, number]> = [["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16]];
  const bot = fakeBot(kit);
  const movements = { blocksToAvoid: new Set<number>([7]) };
  shutPortalsWhileHeld(bot, movements);
  const copy = Object.assign({}, movements);
  assert.equal(movements.blocksToAvoid.has(PORTAL_ID), true, "the step open, the kit fine: no walk through it");
  assert.equal(copy.blocksToAvoid.has(PORTAL_ID), true, "a copy (archery, fights, flights) shares the set");
  assert.equal(movements.blocksToAvoid.has(7), true, "the set's own blocks as before");
  assert.equal(movements.blocksToAvoid.has(8), false);
  for (const [why, other] of [
    ["the step done", fakeBot([...kit, ["blaze_rod", 7], ["ender_pearl", 14]])],
    ["the food used up", fakeBot([["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 4]])],
    ["the overworld", fakeBot(kit, "overworld")],
    ["not the End run", fakeBot(kit, "the_nether", false)]
  ] as const) {
    const m = { blocksToAvoid: new Set<number>() };
    shutPortalsWhileHeld(other, m);
    assert.equal(m.blocksToAvoid.has(PORTAL_ID), false, why);
  }
});

test("13h the hold read at most every EXIT_HELD_MS for the walks, at once by mc.enterPortal's refusal", () => {
  const bot = fakeBot([["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16]]);
  const t = Date.now();
  assert.equal(exitHeld(bot, t), true);
  // The step done in the meantime (the 7th rod and the 14th pearl picked up): the walks' reading kept a moment.
  const slots = bot.inventory.slots as Array<{ name: string; count: number } | null>;
  slots[20] = { name: "blaze_rod", count: 7 };
  slots[21] = { name: "ender_pearl", count: 14 };
  assert.equal(exitHeld(bot, t + EXIT_HELD_MS - 1), true, "kept");
  assert.equal(exitHeld(bot, t + EXIT_HELD_MS + 1), false, "read again");
  slots[21] = null;
  assert.equal(exitHeld(bot, t + EXIT_HELD_MS + 2), false, "kept");
  assert.ok(exitRefusalOf(bot), "mc.enterPortal reads it at once");
  assert.equal(exitHeld(bot), true, "and the walks with it");
  slots[21] = { name: "ender_pearl", count: 14 };
  assert.equal(exitRefusalOf(bot), null);
  assert.equal(exitHeld(bot), false, "the walk of mc.enterPortal into the portal right after: open");
});

test("13h mc.goTo into a portal's cell (range under 1) while held: the refusal's words; next to it, or not held: none", () => {
  const kit: Array<[string, number]> = [["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16]];
  const bot = fakeBot(kit);
  assert.match(goToPortalRefusal(bot, { x: 3.5, y: 64, z: 0.5 }, 0) ?? "", /^Not out of the Nether: its work is open \(blaze rods 0 of 7, ender pearls 0 of 14\)/);
  assert.ok(goToPortalRefusal(bot, { x: 4, y: 65, z: 0 }, 0.5), "the head's cell, a range under 1");
  assert.equal(goToPortalRefusal(bot, { x: 3.5, y: 64, z: 0.5 }, 1), null, "range 1: the walk ends beside it (the cells avoided)");
  assert.equal(goToPortalRefusal(bot, { x: 2.5, y: 64, z: 0.5 }, 0), null, "beside the portal");
  assert.equal(goToPortalRefusal(bot, { x: 3, z: 0 }, 0), null, "no height: no cell");
  assert.equal(goToPortalRefusal(fakeBot([...kit, ["blaze_rod", 7], ["ender_pearl", 14]]), { x: 3.5, y: 64, z: 0.5 }, 0), null, "the step done");
  assert.equal(goToPortalRefusal(fakeBot(kit, "the_nether", false), { x: 3.5, y: 64, z: 0.5 }, 0), null, "not the End run");
});
