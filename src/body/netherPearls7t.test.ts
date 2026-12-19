// 7t: the pearl hunt's pure rules (when it stops, the sword, the next stand in the forest, what it says next), the
// warped forests seen (one point a forest, the floor kept), and the reminder at the portal out of the Nether (said
// once with the rods and under 12 pearls, never when the bot must get out).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { findScenario } from "../eval/scenarios";
import { withNetherRedraws, NoNetherStart } from "../eval/setup";
import { ANGRY_AT_HAND, LEFT_AFTER_MS, ROVE_DANGER, ROVE_DY, ROVE_ENDERMAN_FROM, ROVE_FAR, ROVE_NEAR, ROVE_VISITED, PEARL_MEALS_FLOOR, PEARL_STOP_HEALTH, SWORD_LOW, chooseStand, huntStop, loneFarEnderman, nextOf, rankStands, stillLeft, stoneSwordStuff, swordLowOf, type SeenEnderman, type StandCandidate } from "./pearlHunt";
import { nearKnobs } from "./nearEnderman";
import { OUT_HEALTH, OUT_MEALS, PEARLS_WANTED, RODS_WANTED, SAME_FOREST, addSighting, mustGoOut, noteNetherArrival, pearlReminder, reminderText, type ReminderState, type WarpedSighting } from "./warpedForest";

const stop = (over: Partial<Parameters<typeof huntStop>[0]> = {}): string | null =>
  huntStop({ pearls: 3, want: 14, meals: 12, health: 20, canEat: true, unarmed: null, swordLow: null, ...over });

test("the hunt stops at the pearls, a gear short, the meals kept for the way back, low health with nothing to eat", () => {
  assert.equal(stop(), null);
  assert.equal(stop({ pearls: 14 }), "pearls");
  assert.equal(stop({ pearls: 15, want: 14 }), "pearls");
  assert.match(stop({ unarmed: "no stone or better sword" }) ?? "", /^gear: no stone or better sword/);
  assert.match(stop({ swordLow: "the iron_sword has 5 uses left" }) ?? "", /^gear: the iron_sword/);
  assert.match(stop({ meals: PEARL_MEALS_FLOOR - 1 }) ?? "", /^food: 3 meals left/);
  assert.equal(stop({ meals: PEARL_MEALS_FLOOR }), null, "the floor itself is kept, not a stop");
  assert.equal(stop({ health: PEARL_STOP_HEALTH, canEat: true }), null, "hurt but with food: it eats and goes on");
  assert.match(stop({ health: PEARL_STOP_HEALTH, canEat: false }) ?? "", /^health: 10 and nothing to eat/);
  // The pearls first: with all of them the way back is due whatever else is short.
  assert.equal(stop({ pearls: 14, meals: 0, unarmed: "x" }), "pearls");
});

test("a sword worn down with no other, and the stuff for a stone one", () => {
  assert.equal(swordLowOf([]), null, "no sword at all is unarmedFor's");
  assert.equal(swordLowOf([{ name: "iron_sword", usesLeft: SWORD_LOW }]), null);
  assert.equal(swordLowOf([{ name: "iron_sword", usesLeft: 7 }]), "the iron_sword has 7 uses left");
  assert.equal(swordLowOf([{ name: "iron_sword", usesLeft: 7 }, { name: "stone_sword", usesLeft: 120 }]), null, "the other one goes on");
  assert.equal(swordLowOf([{ name: "iron_pickaxe", usesLeft: 3 }, { name: "stone_sword", usesLeft: 50 }]), null);
  assert.equal(swordLowOf([{ name: "golden_sword", usesLeft: 3 }]), null, "a golden sword is no stone or better");
  assert.equal(stoneSwordStuff({ cobblestone: 2, stick: 1 }), true);
  assert.equal(stoneSwordStuff({ blackstone: 5, warped_planks: 2 }), true, "Nether wood makes the stick");
  assert.equal(stoneSwordStuff({ cobblestone: 64, warped_stem: 1 }), true);
  assert.equal(stoneSwordStuff({ cobblestone: 1, stick: 4 }), false);
  assert.equal(stoneSwordStuff({ cobblestone: 64 }), false);
});

test("the walk on through the forest: a floor seen not walked yet, off lava, away from the fortress's mobs; a lone enderman further off first", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const c = (x: number, z: number, over: Partial<StandCandidate> = {}): StandCandidate => ({ x, y: 64, z, ...over });
  assert.equal(chooseStand([], here, []), null);
  assert.equal(chooseStand([c(ROVE_NEAR - 3, 0), c(ROVE_FAR + 5, 0)], here, []), null, "too near and too far");
  assert.equal(chooseStand([c(20, 0, { lava: true })], here, []), null, "lava by it");
  assert.equal(chooseStand([c(20, 0, { y: 64 + ROVE_DY + 1 })], here, []), null, "too far up");
  // z1's run 1 (7t): the forest floor 18 below the fortress's ledge is a stand now.
  assert.deepEqual(chooseStand([c(20, 0, { y: 46 })], here, []), c(20, 0, { y: 46 }));
  assert.equal(chooseStand([c(20, 0, { danger: ROVE_DANGER - 1 })], here, []), null, "by a wither skeleton or the fortress's bricks");
  // A long walk before a short one; away from the danger; little up or down.
  assert.deepEqual(chooseStand([c(16, 0), c(40, 0)], here, []), c(40, 0));
  assert.deepEqual(chooseStand([c(30, 0, { danger: 14 }), c(0, 30, { danger: 40 })], here, []), c(0, 30, { danger: 40 }));
  assert.deepEqual(chooseStand([c(30, 0, { y: 44 }), c(0, 30, { y: 62 })], here, []), c(0, 30, { y: 62 }));
  // Away from where it has walked: the floor furthest from the places walked to.
  const visited = [{ x: 30, y: 64, z: 0 }];
  assert.deepEqual(chooseStand([c(32, 4), c(0, 30), c(-30, 0)], here, visited), c(-30, 0));
  assert.equal(chooseStand([c(30, ROVE_VISITED - 2)], here, visited), null, "within 12 of a place walked to");
  assert.equal(rankStands([c(20, 0), c(40, 0), c(5, 0)], here, []).length, 2);
  const e = (id: number, distance: number, over: Partial<SeenEnderman> = {}): SeenEnderman => ({ id, position: { x: distance, y: 64, z: 0 }, distance, calm: true, crowd: 0, ...over });
  assert.equal(loneFarEnderman([], []), null);
  assert.equal(loneFarEnderman([e(1, ROVE_ENDERMAN_FROM - 5)], []), null, "near: the fight's own judgement takes it");
  assert.equal(loneFarEnderman([e(2, 60, { calm: false })], []), null, "an angry one");
  // near1 (nearEnderman.ts `group`): one in a group is walked toward as one alone; the line left it.
  const groupWas = nearKnobs.group;
  try {
    nearKnobs.group = true;
    assert.equal(loneFarEnderman([e(1, 50, { crowd: 1 }), e(2, 60, { calm: false })], [])?.id, 1, "near1: one in a group as one alone");
    nearKnobs.group = false;
    assert.equal(loneFarEnderman([e(1, 50, { crowd: 1 }), e(2, 60, { calm: false })], []), null, "the line: a group, an angry one");
  } finally {
    nearKnobs.group = groupWas;
  }
  assert.equal(loneFarEnderman([e(1, 70), e(2, 50)], [])?.id, 2, "the nearest lone one");
  assert.equal(loneFarEnderman([e(2, 50)], [{ x: 52, y: 64, z: 0 }]), null, "walked toward already");
  // One a fight could not kill is left a while, angry or not, unless it comes to hand.
  const left = new Map([[7, 1_000 + LEFT_AFTER_MS]]);
  assert.equal(stillLeft(left, 7, 9, 1_000), true);
  assert.equal(stillLeft(left, 7, ANGRY_AT_HAND - 0.5, 1_000), false, "at hand: fought");
  assert.equal(stillLeft(left, 7, 9, 1_000 + LEFT_AFTER_MS), false, "its time over");
  assert.equal(stillLeft(left, 8, 9, 1_000), false, "another one");
});

test("what it says next", () => {
  const back = { to: { x: 10, y: 40, z: -3 }, what: "portal" as const, reached: false, distance: 87, direction: "west" };
  assert.match(nextOf({ stoppedBecause: "pearls", pearls: 14, want: 14, back: { ...back, reached: true, distance: 2 }, meals: 6 }), /at the portal now; mc.enterPortal\(\) goes home/);
  assert.match(nextOf({ stoppedBecause: "pearls", pearls: 14, want: 14, back: { ...back, why: "no time left in this call" }, meals: 6 }), /87 blocks west \(no time left in this call\).*mc.pearlHunt\(\) again walks back/);
  assert.match(nextOf({ stoppedBecause: "time", pearls: 5, want: 14, meals: 8 }), /call mc.pearlHunt\(\) again: it goes on where it is \(5 of 14\)/);
  assert.match(nextOf({ stoppedBecause: "food: 3 meals left", pearls: 5, want: 14, back, meals: 3 }), /a lone hoglin here \(mc.gatherFood\(\)/);
  assert.match(nextOf({ stoppedBecause: "gear: the iron_sword has 4 uses left", pearls: 5, want: 14, back, meals: 9 }), /a stone sword/);
  assert.match(nextOf({ stoppedBecause: "quiet: no enderman to fight in 5 min, 6 walks on", pearls: 5, want: 14, back, meals: 9 }), /call it again \(it walks on and searches for more of the forest\)/);
});

test("the warped forests seen: one point a forest, its floor kept over a stem or the canopy", () => {
  const list: WarpedSighting[] = [];
  const from = { x: 0, y: 70, z: 0 };
  const first = addSighting(list, { x: 50, y: 80, z: 0 }, "warped_wart_block", from, 1000);
  assert.ok(first);
  assert.equal(addSighting(list, { x: 50 + SAME_FOREST - 2, y: 40, z: 3 }, "warped_nylium", { x: 10, y: 70, z: 0 }, 2000), null, "the same forest");
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].at, { x: 72, y: 40, z: 3 }, "the nylium floor kept instead of the canopy");
  assert.equal(list[0].block, "warped_nylium");
  assert.equal(list[0].seenAt, 2000);
  assert.equal(addSighting(list, { x: 50, y: 40, z: 60 }, "warped_stem", from, 3000)?.block, "warped_stem", "another forest");
  assert.equal(list.length, 2);
  assert.equal(addSighting(list, { x: 52, y: 41, z: 61 }, "warped_stem", from, 3000), null);
  assert.equal(list[1].block, "warped_stem", "a stem does not replace a stem");
  for (let i = 0; i < 40; i++) addSighting(list, { x: 1000 + i * 100, y: 40, z: 0 }, "warped_nylium", from, 4000, 32);
  assert.equal(list.length, 32, "the oldest go");
});

function reminder(over: Partial<ReminderState> = {}): ReminderState {
  return { dimension: "the_nether", pearls: 1, rods: 7, meals: 12, health: 20, unarmed: null, mobOn: null, remindedThisVisit: false, forest: { at: { x: 120, y: 45, z: -30 }, distance: 140, direction: "east" }, ...over };
}

test("the reminder at the portal out of the Nether: with the rods and under 14 pearls (pearl1; 12 before), once, never when the bot must get out", () => {
  const text = reminderText(reminder());
  assert.ok(text);
  assert.match(text, /said once on this visit; mc.enterPortal\(\) again goes through/);
  assert.match(text, /you carry 1 ender pearl of the run's 14, and they come best/);
  assert.doesNotMatch(text, /the least/, "pearl1: the run's number is the least");
  assert.match(text, /A warped forest was seen at \(120, 45, -30\), 140 blocks east of here/);
  assert.match(text, /return await mc.pearlHunt\(\) in a program of timeout_seconds 600/);
  assert.match(reminderText(reminder({ forest: null })) ?? "", /No warped forest seen yet: the hunt searches outward/);
  assert.equal(reminderText(reminder({ dimension: "overworld" })), null);
  assert.equal(reminderText(reminder({ pearls: PEARLS_WANTED })), null, "14 are enough to go (pearl1: 12 before)");
  assert.ok(reminderText(reminder({ pearls: PEARLS_WANTED - 1 })));
  assert.equal(reminderText(reminder({ rods: RODS_WANTED - 1 })), null, "the rods first: leaving without them is the model's call");
  assert.equal(reminderText(reminder({ remindedThisVisit: true })), null, "once a visit");
  // Never a trap: low health, few meals, a weapon or armour short, a mob on the bot.
  assert.equal(reminderText(reminder({ health: OUT_HEALTH - 1 })), null);
  assert.equal(reminderText(reminder({ meals: OUT_MEALS - 1 })), null);
  assert.equal(reminderText(reminder({ unarmed: "armour worth 6 points worn (10 wanted)" })), null);
  assert.equal(reminderText(reminder({ mobOn: "hoglin 4 blocks away" })), null);
  assert.equal(reminderText(reminder({ swordLow: "the iron_sword has 6 uses left" })), null);
  assert.equal(mustGoOut({ health: 20, meals: 12, unarmed: null, mobOn: null }), null);
  assert.equal(mustGoOut({ health: 9, meals: 12, unarmed: null, mobOn: null }), "health 9");
});

/** A bot with what pearlReminder reads: the dimension, the slots, health, entities. */
function fakeBot(items: Array<[string, number]>, dimension = "the_nether"): Bot {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[5] = { name: "golden_helmet", count: 1 };
  slots[6] = { name: "iron_chestplate", count: 1 };
  slots[7] = { name: "iron_leggings", count: 1 };
  slots[8] = { name: "iron_boots", count: 1 };
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count }));
  Object.assign(bot, {
    game: { dimension: `minecraft:${dimension}` },
    entity: { position: new Vec3(0, 64, 0) },
    inventory: { slots, items: () => slots.filter(Boolean) },
    health: 20,
    food: 20,
    entities: {},
    username: "Fake"
  });
  return bot;
}

test("mc.enterPortal's reminder on a bot: once a visit, again on the next arrival", () => {
  const kit: Array<[string, number]> = [["iron_sword", 1], ["blaze_rod", 7], ["cooked_beef", 12], ["ender_pearl", 2]];
  const bot = fakeBot(kit);
  const first = pearlReminder(bot);
  assert.ok(first, "said");
  assert.match(first, /2 ender pearls/);
  assert.equal(pearlReminder(bot), null, "not again on this visit");
  noteNetherArrival(bot, { x: 3, y: 64, z: 0 });
  assert.ok(pearlReminder(bot), "a new visit, said again");
  assert.equal(pearlReminder(fakeBot([["iron_sword", 1], ["blaze_rod", 7], ["cooked_beef", 12], ["ender_pearl", 9], ["ender_eye", 5]])), null, "eyes count as pearls");
  assert.equal(pearlReminder(fakeBot([["iron_sword", 1], ["blaze_rod", 7], ["cooked_beef", 3]])), null, "few meals: out");
  assert.equal(pearlReminder(fakeBot(kit, "overworld")), null);
});

test("the scenario of 7t and the start's redraws for a forest by the fortress", async () => {
  const s = findScenario("r2-pearls-after-rods");
  assert.ok(s);
  assert.equal(s.setup?.nether?.nearStructure, "minecraft:fortress");
  assert.deepEqual(s.setup?.nether?.nearBiome, { biome: "minecraft:warped_forest", within: 220, draws: 10 });
  assert.ok(s.setup?.returnPortal);
  assert.ok(!s.setup?.give?.some((g) => /bow|arrow/.test(g.item)), "no bow before the Nether's end (the owner's rule)");
  let calls = 0;
  const never = async (): Promise<void> => {
    calls += 1;
    throw new NoNetherStart("no forest");
  };
  await assert.rejects(withNetherRedraws({ x: 0, z: 0 }, true, never, () => undefined, () => ({ x: 1, z: 1 }), 10), NoNetherStart);
  assert.equal(calls, 10, "the draws asked for");
});
