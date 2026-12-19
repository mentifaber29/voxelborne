// 14h, the owner's word ("both. first hoglins or e.g. stews ... and otherwise out in time"; the hoglin's meat always picked
// up): the mark for going out over z13u-s3's numbers (netherOut.ts), the stops it makes (the pearl hunt, the exit's food
// exception), the Nether food watch's judge and the stew's makings (netherFoodWatch.ts), the hoglin's meat as kill loot in
// the Nether (killLoot.ts). Pure, no server.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { renderObservation } from "../brain/render";
import { CAGE_MEALS_RESERVE, cageFoodNext, cageFoodStop, cageReserve } from "./blazeCage";
import { HOGLIN_MEAT, HOGLIN_MEAT_CLEAR, KILL_LOOT, KILL_LOOT_CLEAR, killLootKnobs, killLootNames, killLootPlan, killLootUnsafe, type KillLootItem } from "./killLoot";
import { exitReadingOf, usedUp } from "./netherExit";
import { FRUITLESS_MS, NETHER_FOOD_BELOW, judgeNetherFood, stewPlanOf, type NetherFoodState } from "./netherFoodWatch";
import { OUT_BLOCKS_PER_MEAL, OUT_MARK_MAX, OUT_SURFACE_MEALS, netherOutKnobs, netherOutMark, outLatched, outLine, outNext, outReadingOf, outStopOf, outWhy } from "./netherOut";
import { PEARL_MEALS_FLOOR, huntStop, nextOf } from "./pearlHunt";
import { noteNetherArrival } from "./warpedForest";
import type { Observation } from "./observe";

test("14h the mark: the surface's 6 and a meal for each 80 blocks of the way back, at most 16", () => {
  assert.equal(OUT_SURFACE_MEALS, 6);
  assert.equal(OUT_BLOCKS_PER_MEAL, 80);
  assert.equal(OUT_MARK_MAX, 16);
  assert.equal(netherOutMark(null), 6, "no portal known: the surface's share alone");
  assert.equal(netherOutMark(0), 6, "at the portal: 13h's reserve, as before");
  // z13u-s3's ways (the portal at (-222, 37, -489)): the forest at 143 min, the pearls' end at 157, the fortress at 160.
  assert.equal(netherOutMark(426), 11.3);
  assert.equal(netherOutMark(439), 11.5);
  assert.equal(netherOutMark(460), 11.8);
  assert.equal(netherOutMark(521), 12.5);
  assert.equal(netherOutMark(800), 16);
  assert.equal(netherOutMark(2000), 16, "never over the gate's 16");
  assert.equal(netherOutMark(-5), 6);
});

test("14h under the mark a stop for food, over it none (the hunt and the searches go on while the meals last): z13u-s3's line", () => {
  // Minute, meals (by points), the flat way to the portal: the trace's state records.
  const line: Array<[number, number, number, boolean]> = [
    [109.6, 27.2, 1, false],
    [128.9, 23.6, 490, false],
    [138.0, 16.4, 484, false],
    [142.0, 13.2, 469, false],
    [143.0, 11, 426, true],
    [157.1, 7, 436, true],
    [162.2, 4, 520, true],
    [182.6, 0, 39, true]
  ];
  for (const [minute, meals, way, under] of line) {
    const why = outWhy({ meals, mark: netherOutMark(way), way });
    if (under) assert.match(why ?? "", /^food: [\d.]+ meals left, under the mark of [\d.]+ kept for the way back \(\d+ blocks to the portal\) and the surface's 6$/, `${minute}`);
    else assert.equal(why, null, `${minute}: ${meals} meals at ${way} blocks go on`);
  }
  assert.equal(outWhy({ meals: 11.8, mark: 11.8, way: 460 }), null, "the mark itself is kept, not a stop");
  assert.match(outWhy({ meals: 3, mark: 6, way: null }) ?? "", /no portal known on this visit/);
});

test("14h the pearl hunt: the stop at the mark before 7t's floor, its next words out; the floor alone without it", () => {
  const base = { pearls: 6, want: 14, health: 20, canEat: true, unarmed: null, swordLow: null };
  const out = outWhy({ meals: 11, mark: 11.3, way: 426 });
  assert.equal(huntStop({ ...base, meals: 11, out }), out);
  assert.equal(huntStop({ ...base, meals: 11, out: null }), null, "over the mark (or the knob fixed): none");
  assert.match(huntStop({ ...base, meals: PEARL_MEALS_FLOOR - 1, out: null }) ?? "", /^food: 3 meals left, 4 kept for the way back$/, "7t's floor stays");
  assert.equal(huntStop({ ...base, pearls: 14, meals: 2, out }), "pearls", "the pearls first, as before");
  const back = { to: { x: -222, y: 37, z: -489 }, what: "portal" as const, reached: false, distance: 426, direction: "north" };
  assert.match(nextOf({ stoppedBecause: out ?? "", pearls: 6, want: 14, back, meals: 11 }), /out for food now, not at 0: on to the portal \(mc\.goTo it\) and mc\.enterPortal\(\), mc\.gatherFood\(\) at the surface/);
  assert.match(nextOf({ stoppedBecause: out ?? "", pearls: 6, want: 14, back: { ...back, reached: true, distance: 2 }, meals: 6 }), /at the portal now; out for food now, not at 0: mc\.enterPortal\(\) lets you out/);
  assert.match(nextOf({ stoppedBecause: "food: 3 meals left, 4 kept for the way back", pearls: 6, want: 14, back, meals: 3 }), /a lone hoglin here \(mc\.gatherFood\(\)/, "7t's words for its own floor");
  // z13u-s3 at 157: the 12th pearl with 7 meals 436 blocks off: out first, the rods after (the hunt walks back too).
  const at157 = outWhy({ meals: 7, mark: 11.5, way: 436 });
  assert.match(nextOf({ stoppedBecause: "pearls", pearls: 12, want: 12, back: { ...back, distance: 436 }, meals: 7, rods: 0, out: at157 }), /^12 pearls, 7 meals, under the mark of the way back: the portal at \(-222, 37, -489\) is 436 blocks north; out for food now, not at 0: on to the portal \(mc\.goTo it\) and mc\.enterPortal\(\), mc\.gatherFood\(\) at the surface, then back for the rods$/);
  assert.match(nextOf({ stoppedBecause: "pearls", pearls: 12, want: 12, back, meals: 20, rods: 0, out: null }), /^12 pearls; the rods next/, "over the mark: as before");
});

test("14h the exit's food exception: under the mark latched for the visit, not only at 6", () => {
  const view = { worn: { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, items: { iron_sword: 1, iron_pickaxe: 1, shield: 3, cooked_beef: 9, ender_pearl: 6 } };
  const r = exitReadingOf(view, "the_nether", false);
  assert.equal(usedUp(r), null, "9 meals at the portal: 13h's 6 alone refuses");
  assert.equal(usedUp({ ...r, outMark: 11.8 }), "9 meals, under the mark of 11.8 for the way back");
  assert.equal(usedUp({ ...r, outMark: 9 }), null, "at the mark: fine");
  assert.equal(usedUp({ ...r, outMark: null }), null);
});

/** A bot in the Nether at `at` with `meals` cooked beef (and the kit), the portal of its visit at `portal`. */
function fakeBot(meals: number, at: Vec3, portal: Vec3 | null): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[9] = { name: "iron_sword", count: 1 };
  if (meals > 0) slots[10] = { name: "cooked_beef", count: meals };
  Object.assign(bot, { game: { dimension: "minecraft:the_nether" }, entity: { position: at }, inventory: { slots, items: () => slots.filter(Boolean) }, health: 20, food: 20, entities: {} });
  if (portal) noteNetherArrival(bot, portal);
  return bot;
}

test("14h the reading on a bot: the way to the visit's portal, the latch kept at the far mark on the way back, gone with food over it", () => {
  const portal = new Vec3(-222, 37, -489);
  const bot = fakeBot(11, new Vec3(-247, 100, -63), portal);
  const r = outReadingOf(bot);
  assert.equal(r?.way, 426);
  assert.equal(r?.mark, 11.3);
  assert.equal(r?.direction, "north");
  assert.match(outStopOf(bot) ?? "", /^food: 11 meals left, under the mark of 11.3/);
  assert.match(outLine(bot), /^FOOD OUT: 11 meals, under the mark of 11.3 \(the surface's 6 and one for each 80 blocks of the way back\)\. Go out for food now, not at 0: walk to the portal at \(-222, 37, -489\), 426 blocks north \(mc\.goTo it\), mc\.enterPortal\(\) lets you out/);
  // Back at the portal with 9: the mark there is 6, the latch the far one's.
  bot.entity.position = new Vec3(-221, 37, -487);
  const slots = bot.inventory.slots as Array<{ name: string; count: number } | null>;
  slots[10] = { name: "cooked_beef", count: 9 };
  assert.equal(outStopOf(bot), null, "9 over the portal's own 6");
  assert.deepEqual(outLatched(bot), { mark: 11.3 });
  assert.equal(outLine(bot), "", "no line over the mark where it stands");
  // Nether food brought it over the latched mark: the latch gone.
  slots[11] = { name: "cooked_porkchop", count: 3 };
  assert.equal(outLatched(bot), null);
  // No portal known on the visit (a start by teleport): no reading, the old rules (the searches' server tests carry no food).
  assert.equal(outReadingOf(fakeBot(0, new Vec3(0, 64, 0), null)), null);
  // Another visit: nothing latched.
  const fresh = fakeBot(20, new Vec3(-247, 100, -63), portal);
  assert.equal(outStopOf(fresh), null);
  assert.equal(outLatched(fresh), null);
  // The knob fixed: no reading at all (the line).
  netherOutKnobs.mark = "fixed";
  try {
    assert.equal(outReadingOf(fakeBot(2, new Vec3(0, 64, 400), new Vec3(0, 64, 0))), null);
  } finally {
    netherOutKnobs.mark = "way";
  }
  assert.match(outNext({ portal: null, way: null, direction: null }), /walk to the portal you came in by/);
});

test("14h the observation renders the FOOD OUT line", () => {
  const o = { position: { x: 0, y: 64, z: 0 }, dimension: "the_nether", time: { ticks: 6000, phase: "day" }, health: 20, food: 20, oxygen: 20, inWater: false, burning: false, onGround: true, heldItem: null, armor: {}, inventory: {}, freeSlots: 20, tools: [], blocks: [], entities: [], foodOut: "FOOD OUT: 3 meals, under the mark of 9." } as unknown as Observation;
  assert.match(renderObservation(o), /\nFOOD OUT: 3 meals, under the mark of 9\./);
});

const state = (over: Partial<NetherFoodState> = {}): NetherFoodState => ({
  mode: "on",
  dimension: "the_nether",
  meals: 11,
  busy: false,
  calls: [],
  ownFood: false,
  free: true,
  fighting: false,
  caged: false,
  wet: false,
  riding: false,
  now: 1_000_000,
  quietUntil: 0,
  cutQuietUntil: 0,
  hoglin: { id: 7, distance: 12 },
  cookMissing: null,
  raw: 0,
  stew: null,
  unsafe: () => null,
  ...over
});

test("14h the Nether food watch: under 16 a lone hoglin by 6o's rules, between programs and into the hunt or a search; over 16 nothing", () => {
  assert.equal(NETHER_FOOD_BELOW, 16);
  const call = judgeNetherFood(state());
  assert.equal(call?.what, "hoglin");
  assert.equal(call?.cut, false);
  assert.match(call?.why ?? "", /^11 meals, under 16: a lone hoglin 12 blocks away, its porkchops cooked$/);
  assert.equal(judgeNetherFood(state({ meals: 16 })), null, "16 meals: the hunt and the searches not cut for food");
  assert.equal(judgeNetherFood(state({ meals: 27.2 })), null);
  assert.equal(judgeNetherFood(state({ mode: "off" })), null, "the knob off: the line");
  assert.equal(judgeNetherFood(state({ dimension: "overworld" })), null);
  for (const calls of [["pearlHunt"], ["findFortress"], ["findSpawner"], ["goTo"], ["wait"]]) {
    const cut = judgeNetherFood(state({ busy: true, calls }));
    assert.equal(cut?.cut, true, calls[0]);
    assert.match(cut?.why ?? "", new RegExp(`cutting into the program's ${calls[0]}$`));
  }
  assert.equal(judgeNetherFood(state({ busy: true, calls: ["blazeCage"] })), null, "the cage: its own");
  assert.equal(judgeNetherFood(state({ busy: true, calls: ["castPortal"] })), null);
  assert.equal(judgeNetherFood(state({ busy: true, calls: ["pearlHunt", "attack"] })), null, "a fight's call in flight");
  assert.equal(judgeNetherFood(state({ busy: true, calls: [] })), null);
  assert.equal(judgeNetherFood(state({ busy: true, calls: ["pearlHunt"], free: false })), null, "on a bridge, a pillar, digging");
  assert.equal(judgeNetherFood(state({ busy: true, calls: ["goTo"], ownFood: true })), null, "the model's own food work");
  assert.equal(judgeNetherFood(state({ busy: true, calls: ["goTo"], cutQuietUntil: 1_000_001 })), null, "a cut not again so soon");
  assert.ok(judgeNetherFood(state({ cutQuietUntil: 1_000_001 })), "between programs the cut's quiet does not hold");
  assert.equal(judgeNetherFood(state({ quietUntil: 1_000_001 })), null);
  for (const k of ["fighting", "caged", "wet", "riding"] as const) assert.equal(judgeNetherFood(state({ [k]: true })), null, k);
  assert.equal(judgeNetherFood(state({ hoglin: { why: "hoglins together (2 within 16)" } })), null, "a group: never (the reflexes flee)");
  assert.equal(judgeNetherFood(state({ cookMissing: "cannot cook in the Nether: no fuel" })), null, "6o's rule: no hunt without a way to cook");
  assert.equal(judgeNetherFood(state({ unsafe: (id) => (id === 7 ? "piglin_brute 5 blocks away" : null) })), null, "something else hostile about");
  // The raw meat a reflex's kill brought (killLoot.ts): cooked by 6o's call when no hoglin is to be had.
  const cook = judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, raw: 3 }));
  assert.equal(cook?.what, "cook");
  assert.match(cook?.why ?? "", /^11 meals, under 16: 3 raw meat carried, cooked$/);
  assert.equal(judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, raw: 3, cookMissing: "cannot cook in the Nether: no fuel" })), null);
  assert.equal(judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, raw: 3, meals: 16 })), null, "over 16 the raw waits for a wait or the overworld");
  assert.equal(judgeNetherFood(state({ raw: 3 }))?.what, "hoglin", "the hoglin first: its call cooks the raw with its own");
});

test("14h the stew: both mushrooms carried or at hand, a bowl carried or made of Nether wood or of the wood beyond the reserve", () => {
  const at = { x: 3, y: 64, z: 1 };
  const m = (inventory: Record<string, number>, brownAt: typeof at | null = at, redAt: typeof at | null = at, tableNear = false) => stewPlanOf({ inventory, tableNear, brownAt, redAt });
  assert.deepEqual(m({ bowl: 1 }), { brown: at, red: at, bowl: "carried" });
  assert.deepEqual(m({ bowl: 1, brown_mushroom: 1, red_mushroom: 2 }), { brown: null, red: null, bowl: "carried" });
  assert.equal(m({ bowl: 1 }, null), null, "no brown one");
  assert.equal(m({ bowl: 1, brown_mushroom: 1 }, null, null), null, "no red one");
  assert.deepEqual(m({ warped_stem: 1, crafting_table: 1 }), { brown: at, red: at, bowl: "made" }, "a stem's 4 planks, a table carried");
  assert.equal(m({ warped_stem: 1 }), null, "a stem and no table: 4 of 7 planks");
  assert.deepEqual(m({ warped_stem: 2 }), { brown: at, red: at, bowl: "made" }, "two stems: the bowl and the table");
  assert.deepEqual(m({ crimson_planks: 3 }, at, at, true), { brown: at, red: at, bowl: "made" }, "a table near");
  assert.equal(m({ spruce_log: 8, crafting_table: 1 }), null, "the reserve's 32 planks: not for a bowl");
  assert.deepEqual(m({ spruce_log: 9, crafting_table: 1 }), { brown: at, red: at, bowl: "made" }, "36: 4 beyond the reserve");
  const stew = judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, stew: m({ bowl: 1, red_mushroom: 1 }) }));
  assert.equal(stew?.what, "stew");
  assert.match(stew?.why ?? "", /^11 meals, under 16: a mushroom stew \(a brown mushroom at hand, the bowl carried\)$/);
  assert.equal(judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, stew: null })), null);
  assert.equal(judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, stew: m({ bowl: 1 }), meals: 17 })), null);
});

test("14h the hoglin's meat: kill loot in the Nether (raw, or cooked when it died burning), not in the overworld, not with the knob off", () => {
  const item = (name: string, distance: number, id = 1): KillLootItem => ({ id, name, count: 3, position: { x: distance, y: 64, z: 0 }, distance });
  const items = [item("porkchop", 2.1, 1), item("leather", 1.5, 2), item("cooked_porkchop", 3, 3), item("ender_pearl", 4, 4)];
  assert.deepEqual(killLootPlan(items).map((i) => i.name), ["ender_pearl"], "KILL_LOOT alone: as before");
  assert.deepEqual(killLootPlan(items, new Map(), Date.now(), killLootNames("the_nether")).map((i) => i.name), ["porkchop", "cooked_porkchop", "ender_pearl"], "the leather may lie");
  assert.equal(killLootNames("overworld"), KILL_LOOT, "a pig's meat is mc.gatherFood's");
  assert.ok([...HOGLIN_MEAT].every((n) => killLootNames("the_nether").has(n)));
  killLootKnobs.hoglinMeat = false;
  try {
    assert.equal(killLootNames("the_nether"), KILL_LOOT, "the line");
  } finally {
    killLootKnobs.hoglinMeat = true;
  }
  assert.deepEqual(killLootPlan([item("porkchop", 4.6)], new Map(), Date.now(), killLootNames("the_nether")), [], "beyond the reach as the pearls");
  // The meat's clear radius: a hoglin 4.1 off (rimFence11p's pair 2, on a rim over lava) is fought first, not walked past.
  const safety = { dimension: "the_nether", health: 20, projectile: null, caged: false, riding: false, wet: false };
  const second = [{ name: "hoglin", fromBot: 4.1, fromItem: 6 }];
  assert.equal(HOGLIN_MEAT_CLEAR, 8);
  assert.equal(killLootUnsafe({ ...safety, hostiles: second }), null, "the pearls' rule: 4");
  assert.match(killLootUnsafe({ ...safety, hostiles: second, clear: HOGLIN_MEAT_CLEAR }) ?? "", /^hoglin 4 blocks away$/);
  assert.equal(killLootUnsafe({ ...safety, hostiles: [{ name: "hoglin", fromBot: 9, fromItem: 8.5 }], clear: HOGLIN_MEAT_CLEAR }), null);
  assert.equal(KILL_LOOT_CLEAR, 4);
});

test("14h the blaze cage keeps the mark of the way back where it is over its 6 (the owner: the cages get the new mark too)", () => {
  assert.equal(CAGE_MEALS_RESERVE, 6);
  assert.equal(cageReserve(null), 6, "no portal known: the cage's 6 as before");
  assert.equal(cageReserve(6), 6);
  assert.equal(cageReserve(5.5), 6);
  // z13u-s3's fortress: 489 to 521 blocks from the portal (157 to 162 min), 7 to 4 meals carried there.
  for (const [way, meals] of [[489, 7], [521, 6], [505, 4]] as const) {
    const reserve = cageReserve(netherOutMark(way));
    assert.ok(reserve > 12 && reserve <= 12.5, `${way}: ${reserve}`);
    assert.equal(cageFoodStop(meals, reserve, way), `food: ${meals} meals left, ${reserve} kept for the way out and back to the portal (the mark of the way back: ${way} blocks to it)`);
  }
  assert.equal(cageFoodStop(12.4, 12.3, 500), null, "over the mark: farmed on");
  assert.match(cageFoodStop(12.3, 12.3, 500) ?? "", /^food: 12\.3 meals left/, "at it: the cage's own <=");
  assert.equal(cageFoodStop(7), null, "without a mark the 6 as before");
  assert.equal(cageFoodStop(6), "food: 6 meals left, 6 kept for the way out and back to the portal");
  const next = cageFoodNext({ rods: 3, rodsWanted: 7, meals: 11, spawner: { x: 1173, y: 74, z: 1781 }, out: true, reserve: 12.3 });
  assert.match(next, /11 meals left \(12\.3 kept for the way out and back to the portal/);
  assert.match(next, /then come back to this cage \(remembered: the blaze cage at 1173,74,1781\) with more than 12\.3:/);
  assert.match(cageFoodNext({ rods: 3, rodsWanted: 7, meals: 6, spawner: null }), /with more than 6:/, "no reserve given: 6");
});

test("14h review: the raw's cook only while cook.ts can start a load, and a reaction that brought no meal not again of its kind at once", () => {
  const cook = (over: Partial<NetherFoodState> = {}) => judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, raw: 1, meals: 15.6, busy: true, calls: ["findSpawner"], ...over }));
  // The trial merge's tour: cut every 30 s, "15.6 meals, under 16: 1 raw meat carried, cooked", in cook.ts's quiet each time.
  assert.equal(cook({ cookQuiet: 0 })?.what, "cook", "cook.ts can start a load: the cut");
  assert.match(cook({ cookQuiet: 0 })?.why ?? "", /^15\.6 meals, under 16: 1 raw meat carried, cooked, cutting into the program's findSpawner$/);
  assert.equal(cook({ cookQuiet: 7000 }), null, "cook.ts quiet (15 s after a pack): no cut for a load it would not start");
  assert.equal(cook({ cookQuiet: 7000, busy: false, calls: [] }), null, "nor between programs");
  assert.equal(cook({ cookQuiet: 7000, retry: "line" })?.what, "cook", "the knob's line: as before");
  // A reaction that brought no meal: its kind held for FRUITLESS_MS while no more raw is carried.
  const fruitless = { what: "cook" as const, raw: 1, until: 1_000_000 + FRUITLESS_MS };
  assert.equal(cook({ fruitless }), null, "the same raw meat: not again at once");
  assert.equal(cook({ fruitless, retry: "line" })?.what, "cook", "the line: again");
  assert.equal(cook({ fruitless, raw: 3 })?.what, "cook", "more raw since (a kill's meat picked up): cooked");
  assert.equal(cook({ fruitless: { ...fruitless, until: 1_000_000 } })?.what, "cook", "after FRUITLESS_MS: again");
  assert.equal(FRUITLESS_MS, 120_000);
  // The hunt: the same hoglin held, another not; a fruitless cook does not hold a hunt.
  assert.equal(judgeNetherFood(state({ fruitless: { what: "hoglin", id: 7, raw: 0, until: 2_000_000 } })), null, "the same hoglin");
  assert.equal(judgeNetherFood(state({ fruitless: { what: "hoglin", id: 8, raw: 0, until: 2_000_000 } }))?.what, "hoglin", "another hoglin");
  assert.equal(judgeNetherFood(state({ fruitless: { what: "cook", raw: 0, until: 2_000_000 } }))?.what, "hoglin");
  // The stew held after a fruitless one; with the raw's cook held, a stew to be had is made.
  const stew = { brown: null, red: null, bowl: "carried" as const };
  assert.equal(judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, stew, fruitless: { what: "stew", raw: 0, until: 2_000_000 } })), null);
  assert.equal(judgeNetherFood(state({ hoglin: { why: "no hoglin in sight" }, stew, raw: 1, cookQuiet: 5000 }))?.what, "stew");
});
