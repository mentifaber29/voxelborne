// Round 6n: the pure parts of mc.gatherFood (the target and its margin, the choice of prey and plants, the
// heading over fresh ground, the next step) and the lines that send the bot for its food in one go.
import assert from "node:assert/strict";
import { test } from "node:test";
import { netherFoodLine } from "../brain/deathWatch";
import { judgeChickens, type ChickenWatchState } from "./chickens";
import { junkSurplus } from "./junk";
import {
  COOK_SLACK_MS,
  CLIMB_STAGE,
  DUSK,
  GoalUpBy,
  GATHER_SECONDS,
  HOGLIN_GROUP,
  HOGLIN_SIGHT,
  NETHER_MEALS_DEFAULT,
  OPEN_FULL,
  hoglinChoice,
  hurtingBlockAt,
  type HoglinSeen,
  areaKey,
  areasAround,
  chooseHeading,
  cookMsFor,
  dayLeftMs,
  forageMeals,
  freshShare,
  gatherSeconds,
  groundFoodValue,
  judgeGather,
  mealsTarget,
  nextWords,
  outwardOf,
  preyOrder,
  sectorOf,
  type GatherState,
  type HeadingView
} from "./gatherFood";
import { GATHER_MEALS, KIT_FOOD } from "./netherKit";

test("the target: a stock for the whole run and the margin by default (64, the owner's of 2026-11-22; the gate stays 16), a number asked for kept, nonsense refused; the time bound", () => {
  assert.equal(mealsTarget(undefined), GATHER_MEALS);
  assert.equal(GATHER_MEALS, 64);
  assert.equal(KIT_FOOD, 16, "the owner's gate since 6o");
  assert.equal(mealsTarget(36), 36);
  assert.throws(() => mealsTarget(0), /meals must be a whole number/);
  assert.throws(() => mealsTarget("40"), /meals must be a whole number/);
  assert.throws(() => mealsTarget(12.5), /meals must be a whole number/);
  assert.equal(gatherSeconds(undefined), GATHER_SECONDS);
  assert.equal(gatherSeconds(10), 30);
  assert.equal(gatherSeconds(9999), 570);
  assert.throws(() => gatherSeconds(-1), /maxSeconds/);
});

test("prey: grown cows, pigs, sheep, chickens and rabbits within reach of the hunt, the most meals per block first; calves, mobs and far ones not", () => {
  const prey = [
    { id: 1, name: "cow", distance: 30, dy: 0, baby: false },
    { id: 2, name: "pig", distance: 10, dy: 1, baby: false },
    { id: 3, name: "cow", distance: 6, dy: 0, baby: true },
    { id: 4, name: "rabbit", distance: 8, dy: 0, baby: false },
    { id: 5, name: "zombie", distance: 4, dy: 0, baby: false },
    { id: 6, name: "sheep", distance: 60, dy: 0, baby: false },
    { id: 7, name: "chicken", distance: 14, dy: 0, baby: false },
    { id: 8, name: "cow", distance: 12, dy: 15, baby: false }
  ];
  assert.deepEqual(preyOrder(prey).map((p) => p.id), [2, 7, 1, 4]);
  // A chicken weighs its feathers besides its meat (the owner's rule: always): ahead of a sheep as near.
  assert.deepEqual(preyOrder([{ id: 1, name: "sheep", distance: 10, dy: 0, baby: false }, { id: 2, name: "chicken", distance: 10, dy: 0, baby: false }]).map((p) => p.id), [2, 1]);
});

test("plants: a melon, ripe berries, ripe carrots, potatoes and beetroots; wheat and hay only with a crafting table at hand; unripe nothing (8z: by points, 5 a meal)", () => {
  assert.equal(forageMeals("melon", undefined, false), 2);
  assert.equal(forageMeals("sweet_berry_bush", 3, false), 1);
  assert.equal(forageMeals("sweet_berry_bush", 2, false), 0.6);
  assert.equal(forageMeals("sweet_berry_bush", 1, false), 0);
  assert.equal(forageMeals("carrots", 7, false), 1.5);
  assert.equal(forageMeals("carrots", 6, false), 0);
  assert.equal(forageMeals("potatoes", 7, false), 2.5);
  assert.equal(forageMeals("beetroots", 3, false), 0.2);
  assert.equal(forageMeals("wheat", 7, false), 0);
  assert.ok(forageMeals("wheat", 7, true) > 0);
  assert.equal(forageMeals("hay_block", undefined, false), 0);
  assert.equal(forageMeals("hay_block", undefined, true), 3);
  assert.equal(forageMeals("pumpkin", undefined, true), 0);
  // Lying on the ground: a meal or raw meat (cooked later); no rotten flesh.
  assert.equal(groundFoodValue("apple", false), 0.8);
  assert.equal(groundFoodValue("beef", false), 1);
  assert.equal(groundFoodValue("rotten_flesh", false), 0);
  assert.equal(groundFoodValue("wheat", false), 0);
});

test("the ground looked over: the chunks round a look, the compass of a way, the fresh share of a heading", () => {
  assert.equal(areaKey(-1, 17), "-1,1");
  const around = areasAround({ x: 8, z: 8 }, 32);
  assert.ok(around.includes("0,0") && around.includes("2,0") && around.includes("-2,0") && !around.includes("3,0"));
  assert.equal(sectorOf({ x: 0, z: 0 }, { x: 0, z: -10 }), 0, "north is -z");
  assert.equal(sectorOf({ x: 0, z: 0 }, { x: 10, z: 0 }), 2, "east");
  assert.equal(sectorOf({ x: 0, z: 0 }, { x: -10, z: 10 }), 5, "south-west");
  assert.equal(freshShare({ x: 0, z: 0 }, 2, new Set()), 1);
  // Everything east looked over: none of it fresh; the west still all fresh.
  const east = new Set<string>();
  for (let cx = 0; cx <= 9; cx++) for (let cz = -9; cz <= 9; cz++) east.add(`${cx},${cz}`);
  assert.equal(freshShare({ x: 0, z: 0 }, 2, east), 0);
  assert.equal(freshShare({ x: 0, z: 0 }, 6, east), 1);
});

test("the heading: fresh ground first, then open ground in sight (not water, less woods), prey seen far; not straight back; none blocked", () => {
  const none: HeadingView = { ground: 0, water: 0, woods: 0, preyFar: 0 };
  const views = (over: Record<number, Partial<HeadingView>>): HeadingView[] => Array.from({ length: 8 }, (_, i) => ({ ...none, ...(over[i] ?? {}) }));
  const here = { x: 0, z: 0 };
  // Plains east, a lake west, woods north: east.
  assert.equal(chooseHeading(here, views({ 2: { ground: OPEN_FULL }, 6: { water: 200 }, 0: { woods: 200, ground: 20 } }), new Set(), null), 2);
  // The east looked over already (the ground round the start hunted empty): the fresh west's plains, though fewer.
  const east = new Set<string>();
  for (let cx = 0; cx <= 9; cx++) for (let cz = -9; cz <= 9; cz++) east.add(`${cx},${cz}`);
  assert.equal(chooseHeading(here, views({ 2: { ground: OPEN_FULL }, 6: { ground: OPEN_FULL / 3 } }), east, null), 6);
  // Prey seen far away that way pulls.
  assert.equal(chooseHeading(here, views({ 2: { ground: OPEN_FULL }, 4: { ground: 10, preyFar: 2 } }), new Set(), null), 4);
  // Not straight back the way it came, as all else is equal.
  assert.notEqual(chooseHeading(here, views({}), new Set(), 2), 6);
  // Blocked headings are not taken; all blocked: none.
  assert.equal(chooseHeading(here, views({ 2: { ground: OPEN_FULL } }), new Set(), null, new Set([2])) === 2, false);
  assert.equal(chooseHeading(here, views({}), new Set(), null, new Set([0, 1, 2, 3, 4, 5, 6, 7])), null);
});

test("the next step: the target, the night first, the cooking when the raw makes it or the time and day are only enough for it, up from below, heal, away from danger, else food", () => {
  const base: GatherState = { dimension: "overworld", timeOfDay: 2000, now: 0, deadline: 540_000, meals: 10, cookable: 0, raw: 0, target: 40, cookMs: 0, underground: false, unsafe: null, health: 20 };
  const s = (over: Partial<GatherState>): GatherState => ({ ...base, ...over });
  assert.deepEqual(judgeGather(base), { what: "food" });
  assert.deepEqual(judgeGather(s({ dimension: "the_nether" })), { what: "stop", why: "not in the overworld" });
  assert.deepEqual(judgeGather(s({ meals: 40 })), { what: "stop", why: "target" });
  assert.deepEqual(judgeGather(s({ timeOfDay: 14000 })), { what: "stop", why: "night" });
  assert.deepEqual(judgeGather(s({ timeOfDay: 14000, cookable: 30, cookMs: cookMsFor(30, 5000) })), { what: "stop", why: "night" }, "at night the raw waits for the shelter");
  assert.equal(judgeGather(s({ cookable: 30, cookMs: cookMsFor(30, 5000) })).what, "cook", "10 meals and 30 raw make the 40");
  // 12 raw: a minute in a furnace with the setting up; 70 s of the call left: cook now.
  assert.equal(judgeGather(s({ cookable: 12, cookMs: cookMsFor(12, 10000), now: 540_000 - 140_000 + COOK_SLACK_MS })).what, "cook");
  assert.equal(judgeGather(s({ cookable: 12, cookMs: cookMsFor(12, 10000), now: 0 })).what, "food", "time for more first");
  // The dusk near: what is left of the day is for the cooking.
  const dayFor = (ms: number): number => DUSK - (ms / 1000) * 20;
  assert.deepEqual(judgeGather(s({ cookable: 12, cookMs: cookMsFor(12, 10000), timeOfDay: dayFor(100_000) })), { what: "cook", why: "the day left is for the cooking" });
  assert.deepEqual(judgeGather(s({ timeOfDay: dayFor(10_000) })), { what: "stop", why: "night" });
  assert.deepEqual(judgeGather(s({ now: 530_000 })), { what: "stop", why: "time" });
  assert.deepEqual(judgeGather(s({ underground: true })), { what: "surface" });
  assert.deepEqual(judgeGather(s({ unsafe: "health 12/20" })), { what: "heal", why: "health 12/20" });
  assert.deepEqual(judgeGather(s({ unsafe: "zombie 7 blocks away" })), { what: "avoid", why: "zombie 7 blocks away" });
  assert.equal(dayLeftMs(0), 600_000);
  assert.equal(dayLeftMs(DUSK), 0);
  assert.equal(dayLeftMs(23_500), 0);
});

test("the words after the call: the target, the night (6o: the owner's night rule in 6p's words), the time (call again), danger", () => {
  assert.match(nextWords("target", 25, 0, 24), /^the food is there \(25 meals\): go on, down to cast the portal or to it$/);
  // 6o, the owner's night rule, in round 6p's words: no idle night, other work meanwhile, below ground by preference.
  const night = nextWords("night", 10, 8, 24);
  assert.equal(night, "night: no hunt until day; do other work meanwhile, below ground by preference (mining, ore, obsidian), at the surface with the care your armour allows; with a bed or 3 wool and 3 planks carried the body sleeps the night away; the 8 raw you carry the body cooks while you wait (mc.wait) or stay in one place; then call mc.gatherFood() again");
  assert.doesNotMatch(night, /pillar|wait until day|dig in/);
  assert.equal(nextWords("night", 18, 0, 24), "the Nether's 16 are there; night: no hunt until day; do other work meanwhile, below ground by preference (mining, ore, obsidian), at the surface with the care your armour allows; with a bed or 3 wool and 3 planks carried the body sleeps the night away; then call mc.gatherFood() again or go on");
  assert.match(nextWords("time", 10, 0, 24), /call mc\.gatherFood\(\) again, it goes on outward from here/);
  assert.match(nextWords("danger: zombie 6 blocks away", 10, 0, 24), /get clear of the hostiles/);
});

test("6n, the owner's word: the NETHER KIT line before the descent, with all of the set but the food; not by a portal (the PORTAL line), not with the raw that covers it, not with more missing", () => {
  const armor = { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots", offhand: "shield" };
  const gear = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, iron_sword: 1, iron_pickaxe: 1, shield: 1, oak_boat: 1 };
  const obs = (items: Record<string, number>, blocks: Array<{ name: string; distance: number }> = [], dimension = "overworld") =>
    ({ dimension, armor, inventory: { ...gear, ...items }, blocks }) as unknown as Parameters<typeof netherFoodLine>[0];
  const line = netherFoodLine(obs({ cooked_beef: 6, bread: 4 }));
  assert.match(line, /^NETHER KIT: all of the full set but the food \(10 of 16 meals\)\. Get it now, all of it in one go, before you go down to cast a portal or to one: mc\.gatherFood\(\) in one program of timeout_seconds 600, by day: .* stops at 64 meals \(a stock for the whole run: the Nether's rods and pearls in one visit, the stronghold and the End, where no food is got\); the gate itself is 16\. Then go down\.$/);
  assert.match(netherFoodLine(obs({ cooked_beef: 6, beef: 3 })), /\(6 of 16 meals, 3 raw carried\)/);
  assert.equal(netherFoodLine(obs({ cooked_beef: 16 })), "", "enough");
  assert.equal(netherFoodLine(obs({ cooked_beef: 10, beef: 6 })), "", "the raw covers it: the COOKING line says it");
  const noSword = obs({ cooked_beef: 10 });
  delete (noSword.inventory as Record<string, number>).iron_sword;
  assert.equal(netherFoodLine(noSword), "", "the sword missing too: the line is for the food alone");
  assert.equal(netherFoodLine(obs({ cooked_beef: 10 }, [{ name: "nether_portal", distance: 6 }])), "", "by a portal the PORTAL line says it");
  assert.equal(netherFoodLine(obs({ cooked_beef: 10 }, [], "the_nether")), "");
});

test("6n, the owner's word: the chicken watcher hunts whatever food is carried (nothing about the meals in its rule)", () => {
  const state: ChickenWatchState = {
    mode: "on",
    dimension: "overworld",
    busy: false,
    calls: [],
    ownHunt: false,
    free: true,
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    room: true,
    now: 0,
    quietUntil: 0,
    cutQuietUntil: 0,
    chickens: [{ id: 1, distance: 9, dy: 0 }],
    unsafe: () => null
  };
  assert.ok(judgeChickens(state), "a hunt between programs");
  // The state has no field for the food: 40 meals carried cannot hold it off. And inside mc.gatherFood (a call the
  // watcher does not cut) the gathering kills the chickens itself, the target met or not (gatherFood.itest).
  assert.equal(Object.keys(state).some((k) => /food|meal/i.test(k)), false);
});

test("the climb's stage: any cell 4 or more over the feet within a few blocks of the column; the stair is the pathfinder's", () => {
  const goal = new GoalUpBy(10, 20 + CLIMB_STAGE, -5, 3);
  assert.equal(goal.isEnd({ x: 10, y: 24, z: -5 }), true);
  assert.equal(goal.isEnd({ x: 13, y: 25, z: -2 }), true, "a stair's top 3 along");
  assert.equal(goal.isEnd({ x: 14, y: 24, z: -5 }), false, "too far along");
  assert.equal(goal.isEnd({ x: 10, y: 23, z: -5 }), false, "not up enough");
  assert.equal(goal.heuristic({ x: 10, y: 20, z: -5 }), 4);
  assert.equal(goal.heuristic({ x: 16, y: 24, z: -5 }), 3);
});

test("outward (c2's run C after: nine minutes back and forth over its start): away from the middle of the ground looked over, though the open ground in sight lies back there", () => {
  const none: HeadingView = { ground: 0, water: 0, woods: 0, preyFar: 0 };
  // The ground round the start (0, 0) looked over out to 64; the bot 40 south of it.
  const looked = new Set(areasAround({ x: 0, z: 0 }, 64));
  const here = { x: 0, z: 40 };
  const out = outwardOf(here, looked);
  assert.ok(out && out.z > 0.9, JSON.stringify(out));
  const views = Array.from({ length: 8 }, () => ({ ...none }));
  views[0] = { ...none, ground: OPEN_FULL };
  views[4] = { ...none, ground: OPEN_FULL / 3 };
  assert.equal(chooseHeading(here, views, looked, null), 4, "south, on out, not north over the start's plains");
  assert.equal(outwardOf({ x: 0, z: 0 }, new Set()), null);
});

test("6o, food in the Nether: the nearest lone grown hoglin in sight within 24, off the edges; never a group, at low health or without armour", () => {
  const h = (over: Partial<HoglinSeen> = {}): HoglinSeen => ({ id: 1, distance: 10, baby: false, others: 0, edge: null, ...over });
  const fit = { health: 20, armoured: true };
  assert.equal(HOGLIN_SIGHT, 24);
  assert.equal(HOGLIN_GROUP, 16);
  assert.equal(NETHER_MEALS_DEFAULT, KIT_FOOD, "the fallback aims at the gate's 16");
  assert.deepEqual(hoglinChoice([h()], fit), { id: 1 });
  assert.deepEqual(hoglinChoice([h({ id: 2, distance: 14 }), h({ id: 3, distance: 9 })], fit), { id: 3 }, "the nearest");
  assert.deepEqual(hoglinChoice([], fit), { why: "no hoglin in sight" });
  assert.deepEqual(hoglinChoice([h({ distance: 30 })], fit), { why: "no hoglin in sight" }, "beyond the hunt's 24");
  assert.deepEqual(hoglinChoice([h({ baby: true })], fit), { why: "no hoglin in sight" }, "a piglet is no prey");
  assert.deepEqual(hoglinChoice([h({ others: 1 })], fit), { why: "hoglins together (2 within 16)" });
  assert.deepEqual(hoglinChoice([h({ id: 1, others: 1, distance: 8 }), h({ id: 2, distance: 20 })], fit), { id: 2 }, "the lone one farther off");
  assert.deepEqual(hoglinChoice([h({ edge: "by lava at (1, 40, 2)" })], fit), { why: "by lava at (1, 40, 2)" });
  assert.deepEqual(hoglinChoice([h()], { health: 15, armoured: true }), { why: "low health (15/20)" });
  assert.deepEqual(hoglinChoice([h()], { health: 20, armoured: false }), { why: "not armoured: hoglins are hunted only with armour on" });
});

test("6o: the words after the Nether's call", () => {
  assert.match(nextWords("no hoglin in sight", 6, 0, 16), /^6 of 16 meals: hoglins live in the crimson forests \(red nylium, crimson fungus trees\); go to one away from lava and edges, then call mc\.gatherFood\(\) again; or back to the overworld for food$/);
  assert.match(nextWords("hoglins together (3 within 16)", 6, 0, 16), /^a group: never hunted \(the reflexes flee from groups\)/);
  assert.match(nextWords("by a drop at (1, 39, 2), 4 or more down", 6, 0, 16), /^its hit throws you some 5 blocks/);
  assert.match(nextWords("by lava at (1, 40, 2)", 6, 0, 16), /^its hit throws you some 5 blocks/);
  assert.match(nextWords("not armoured: hoglins are hunted only with armour on", 6, 0, 16), /^hoglins hit hard/);
  assert.match(nextWords("cannot cook in the Nether: no fuel (coal or charcoal, or overworld wood beyond the reserve: Nether wood does not burn)", 6, 0, 16), /^no fuel \(coal or charcoal/);
});

test("6o: below ground the raw that makes the target is cooked there, by night too (no climb for it); at the surface the night stops it", () => {
  const base: GatherState = { dimension: "overworld", timeOfDay: 14_000, now: 0, deadline: 300_000, meals: 4, cookable: 12, raw: 12, target: 16, cookMs: 75_000, underground: true, unsafe: null, health: 20 };
  assert.deepEqual(judgeGather(base), { what: "cook", why: "4 meals and 12 raw to cook below ground" });
  assert.deepEqual(judgeGather({ ...base, underground: false }), { what: "stop", why: "night" });
  assert.deepEqual(judgeGather({ ...base, cookable: 0 }), { what: "stop", why: "night" }, "no fuel for it: the night's words");
  assert.equal(judgeGather({ ...base, timeOfDay: 1000, cookable: 0 }).what, "surface", "by day without fuel: up, as before");
});

test("6o, c2's after-G death: a block that hurts at a touch (a cactus against the bot's side, magma under it) is found, so the call steps off it", () => {
  const world = (cells: Record<string, string>) => (x: number, y: number, z: number): string | undefined => cells[`${x},${y},${z}`] ?? "air";
  // The bot at (13605.0, 64, -13700.2) pressed against a cactus at x 13604 (its box reaches 13604.7).
  assert.deepEqual(hurtingBlockAt({ x: 13605.0, y: 64, z: -13700.2 }, world({ "13604,64,-13701": "cactus" })), { x: 13604, y: 64, z: -13701, name: "cactus" });
  assert.equal(hurtingBlockAt({ x: 13605.5, y: 64, z: -13700.5 }, world({ "13603,64,-13701": "cactus" })), null, "two blocks off: not touching");
  assert.equal(hurtingBlockAt({ x: 0.5, y: 64, z: 0.5 }, world({ "0,63,0": "magma_block" }))?.name, "magma_block", "standing on magma");
  assert.equal(hurtingBlockAt({ x: 0.5, y: 64, z: 0.5 }, world({ "0,63,0": "sweet_berry_bush" })), null, "a bush under the feet is no floor");
  assert.equal(hurtingBlockAt({ x: 0.5, y: 64, z: 0.5 }, world({ "0,64,0": "sweet_berry_bush" }))?.name, "sweet_berry_bush", "standing in a bush");
  assert.equal(hurtingBlockAt({ x: 0.5, y: 64, z: 0.5 }, world({ "1,64,0": "stone", "0,63,0": "grass_block" })), null);
});

test("6o, from 6p (the owner's rule): in full gear the night does not stop the gathering at the surface; bare or in part gear it does", () => {
  const base: GatherState = { dimension: "overworld", timeOfDay: 15_000, now: 0, deadline: 300_000, meals: 4, cookable: 0, raw: 0, target: 24, cookMs: 0, underground: false, unsafe: null, health: 20 };
  assert.deepEqual(judgeGather(base), { what: "stop", why: "night" });
  assert.deepEqual(judgeGather({ ...base, nightOk: false }), { what: "stop", why: "night" });
  assert.deepEqual(judgeGather({ ...base, nightOk: true }), { what: "food" });
  assert.deepEqual(judgeGather({ ...base, nightOk: true, timeOfDay: 11_900 }), { what: "food" }, "nor the dusk's last seconds");
  assert.deepEqual(judgeGather({ ...base, nightOk: true, cookable: 20, cookMs: 115_000 }), { what: "cook", why: "4 meals and 20 raw to cook make the 24" });
});

test("6o, from 6p (the owner's rule): the wool of the sheep the call kills is kept (a bed is 3 of one colour); the junk rule throws none of it", () => {
  const surplus = junkSurplus({ white_wool: 40, black_wool: 3, cobblestone: 300, gravel: 30 });
  assert.equal(surplus.some((s) => /_wool$/.test(s.name)), false, JSON.stringify(surplus));
  assert.ok(surplus.some((s) => s.name === "cobblestone"), "the spoil is still thrown");
});
