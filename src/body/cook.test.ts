// The body's cooking (6j): what is cooked, the fuel (never a blaze rod, never Nether wood, the wood
// reserve kept), where (a furnace near, carried, or made), the clock of a load, and when the watcher acts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { COAL_BEFORE_CALLS, COOK_MS, FETCH_RANGE, HOLD_MS, LEAVE_AT, LEAVE_NEAR, PLACE_MIN, STAY_MS, STAY_WITHIN, WAIT_START_MS, callIsCoal, stayedAt, cookFuel, cookFuelValue, cookLeftMs, cookMode, cookedBy, cookingLine, fuelCovers, judgeCoal, judgeCook, judgeWaitCook, leavesStation, nicheCell, rawCarried, sealedPocket, smokerLogs, stationPlan, type CoalWatchState, type CookLoad, type CookWatchState, type NicheLook, type WaitCookState } from "./cook";
import { WOOD_RESERVE_MIN, woodReserve } from "./woodReserve";
import { ironReserveKnobs } from "./ironBudget";
import { swordKnobs } from "./swordBreak";

// 14s: these pin the line's smelting (the budget's things only); the reserve's ingots (ironBudget.ts IRON_RESERVE) on top are ironReserve14s.test.ts's.
ironReserveKnobs.reserve = false;

// 16i: pinned on the line's order (swordKnobs.first off: the iron pickaxe before a missing sword), the order this round's cases
// were measured with; the sword first with no usable sword is swordBreak16i.test.ts's.
swordKnobs.first = false;

test("what is cooked: the raw meats and fish and potatoes; cooked food, rotten flesh and raw iron are not", () => {
  const raw = rawCarried({ beef: 3, chicken: 5, cod: 1, cooked_beef: 4, rotten_flesh: 6, raw_iron: 9, potato: 2, salmon: 0 }, { ores: false });
  assert.deepEqual(raw, [{ name: "chicken", count: 5 }, { name: "beef", count: 3 }, { name: "potato", count: 2 }, { name: "cod", count: 1 }]);
  // 7p: the raw iron the iron budget wants is smelted first (ironBudget.ts; here the iron pickaxe 3, the shield 1, the boots 4).
  assert.deepEqual(rawCarried({ beef: 3, raw_iron: 9 }).slice(0, 2), [{ name: "raw_iron", count: 8 }, { name: "beef", count: 3 }]);
});

test("the fuel values: coal 8, a dried kelp block 20, planks and logs 1.5, a stick 0.5; no blaze rod, no Nether wood, no lava", () => {
  assert.equal(cookFuelValue("coal"), 8);
  assert.equal(cookFuelValue("charcoal"), 8);
  assert.equal(cookFuelValue("dried_kelp_block"), 20);
  assert.equal(cookFuelValue("oak_planks"), 1.5);
  assert.equal(cookFuelValue("spruce_log"), 1.5);
  assert.equal(cookFuelValue("stick"), 0.5);
  assert.equal(cookFuelValue("blaze_rod"), 0, "the rods are for the End");
  assert.equal(cookFuelValue("crimson_planks"), 0, "Nether wood does not burn");
  assert.equal(cookFuelValue("warped_stem"), 0);
  assert.equal(cookFuelValue("lava_bucket"), 0, "the bucket is the cast portal's");
});

test("the fuel choice: coal before wood (6o: whenever coal is carried), as little burnt for nothing as can be", () => {
  // 10 beef: 2 coal (16 items' worth) over 7 planks (10.5).
  assert.deepEqual(cookFuel({ coal: 5, oak_planks: 40 }, 10), { name: "coal", count: 2, items: 10 });
  // 6o, the owner (cook with coal, keep the wood): only 1 coal, it goes in first all the same (8 of the 10); the
  // rest gets the planks once the coal is burnt (a station's fuel slot takes one kind).
  assert.deepEqual(cookFuel({ coal: 1, oak_planks: 40 }, 10), { name: "coal", count: 1, items: 8 });
  assert.deepEqual(cookFuel({ charcoal: 1, oak_log: 12 }, 30), { name: "charcoal", count: 1, items: 8 });
  // No coal: the planks, as before.
  assert.equal(cookFuel({ oak_planks: 40 }, 10)?.count, 7);
  // Never a blaze rod, even alone.
  assert.equal(cookFuel({ blaze_rod: 6 }, 8), null);
  assert.equal(cookFuel({ blaze_rod: 6, coal: 1 }, 8)?.name, "coal");
  // A coal block only for a big load.
  assert.equal(cookFuel({ coal_block: 2 }, 8), null);
  assert.equal(cookFuel({ coal_block: 2 }, 64)?.name, "coal_block");
  // Sticks beyond 8 only.
  assert.equal(cookFuel({ stick: 8 }, 2), null);
  assert.deepEqual(cookFuel({ stick: 12 }, 2), { name: "stick", count: 4, items: 2 });
});

test("the wood reserve kept: no planks below its 32, a boat's 5 of one kind kept, logs into planks only beyond it", () => {
  // 36 planks: 4 may burn (6 items).
  const four = cookFuel({ oak_planks: 36 }, 10);
  assert.deepEqual(four, { name: "oak_planks", count: 4, items: 6 });
  assert.ok(woodReserve({ oak_planks: 36 - 4 }).planks >= WOOD_RESERVE_MIN);
  // At the minimum: none.
  assert.equal(cookFuel({ oak_planks: 32 }, 10), null);
  assert.equal(cookFuel({ oak_log: 8 }, 10), null, "8 logs are the reserve's 32");
  // 11 logs: 3 may go, made into 12 planks first (18 items' worth; 10 wanted: 7 planks of the 12).
  const logs = cookFuel({ oak_log: 11 }, 10);
  assert.equal(logs?.name, "oak_planks");
  assert.equal(logs?.count, 7);
  assert.equal(logs?.items, 10);
  assert.deepEqual(logs?.planksFrom, { log: "oak_log", planks: "oak_planks", logs: 2 });
  // Without logs (the furnace window open): only fuel carried as it is.
  assert.equal(cookFuel({ oak_log: 11 }, 10, { logs: false }), null);
  // The boat: 32 of crimson and 6 birch planks. Crimson does not burn; of the birch 1 may, 5 stay for the boat.
  assert.deepEqual(cookFuel({ crimson_planks: 32, birch_planks: 6 }, 4), { name: "birch_planks", count: 1, items: 1 });
  assert.equal(cookFuel({ crimson_planks: 32, birch_planks: 5 }, 4), null);
  // With 9 birch planks: 4 may burn, 5 stay for the boat.
  assert.deepEqual(cookFuel({ crimson_planks: 32, birch_planks: 9 }, 10), { name: "birch_planks", count: 4, items: 6 });
});

test("where to cook: a smoker or furnace near first, then the one carried, then a furnace made of 8 stone at a table", () => {
  assert.deepEqual(stationPlan({}, { smoker: true, furnace: true, table: false }), { how: "near", kind: "smoker" });
  assert.deepEqual(stationPlan({ smoker: 1 }, { smoker: false, furnace: true, table: false }), { how: "near", kind: "furnace" });
  assert.deepEqual(stationPlan({ smoker: 1, furnace: 1 }, { smoker: false, furnace: false, table: false }), { how: "place", kind: "smoker" });
  assert.deepEqual(stationPlan({ furnace: 1 }, { smoker: false, furnace: false, table: false }), { how: "place", kind: "furnace" });
  assert.deepEqual(stationPlan({ cobblestone: 8 }, { smoker: false, furnace: false, table: true }), { how: "craft", table: "near", stone: "cobblestone" });
  assert.deepEqual(stationPlan({ cobbled_deepslate: 30, crafting_table: 1 }, { smoker: false, furnace: false, table: false }), { how: "craft", table: "carried", stone: "cobbled_deepslate" });
  // A table of wood beyond the reserve: 36 planks (4 spare), or 9 logs (one spare).
  assert.deepEqual(stationPlan({ cobblestone: 8, oak_planks: 36 }, { smoker: false, furnace: false, table: false }), { how: "craft", table: "made", stone: "cobblestone" });
  assert.deepEqual(stationPlan({ cobblestone: 8, oak_log: 9 }, { smoker: false, furnace: false, table: false }), { how: "craft", table: "made", stone: "cobblestone" });
  assert.equal(stationPlan({ cobblestone: 8, oak_log: 8 }, { smoker: false, furnace: false, table: false }).how, "none", "the reserve's 8 logs make no table");
  assert.equal(stationPlan({ cobblestone: 7 }, { smoker: false, furnace: false, table: true }).how, "none", "7 stone make no furnace");
});

function load(over: Partial<CookLoad> = {}): CookLoad {
  return { at: { x: 0, y: 64, z: 0 }, dimension: "overworld", kind: "furnace", ours: true, input: "beef", count: 8, taken: 0, since: 0, inAtSince: 8, fuelItems: 8, ...over };
}

test("a load's clock: one every 10 s in a furnace, 5 in a smoker; the fuel bounds it", () => {
  assert.equal(COOK_MS.furnace, 10_000);
  assert.equal(COOK_MS.smoker, 5_000);
  const l = load();
  assert.equal(cookedBy(l, 0), 0);
  assert.equal(cookedBy(l, 35_000), 3);
  assert.equal(cookedBy(l, 200_000), 8);
  assert.equal(cookLeftMs(l, 35_000), 45_000);
  assert.equal(cookLeftMs(l, 90_000), 0);
  assert.equal(cookedBy(load({ kind: "smoker" }), 35_000), 7);
  // Topped up: 3 taken of the first 5, 6 in it since 100 s.
  const t = load({ count: 11, taken: 5, since: 100_000, inAtSince: 6, fuelItems: 6 });
  assert.equal(cookedBy(t, 120_000), 5 + 2);
  // Fuel for 4 of 8: no end by the clock.
  assert.equal(cookedBy(load({ fuelItems: 4 }), 200_000), 4);
  assert.equal(cookLeftMs(load({ fuelItems: 4 }), 0), Infinity);
});

function state(over: Partial<CookWatchState> = {}): CookWatchState {
  return {
    mode: "on",
    dimension: "overworld",
    busy: false,
    calls: [],
    free: true,
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    now: 1_000_000,
    quietUntil: 0,
    cutQuietUntil: 0,
    load: null,
    loadDistance: Infinity,
    raw: 0,
    stationNear: false,
    canStart: false,
    stayed: true,
    towardLeft: false,
    unsafe: () => null,
    ...over
  };
}

test("the watcher starts: raw food and a furnace near (one item will do), or enough to place or make one", () => {
  assert.equal(judgeCook(state({ raw: 1, stationNear: true }))?.what, "start");
  assert.equal(judgeCook(state({ raw: PLACE_MIN - 1, canStart: true })), null, "too few to place one for");
  assert.equal(judgeCook(state({ raw: PLACE_MIN, canStart: true }))?.what, "start");
  assert.equal(judgeCook(state({ raw: 10 })), null, "nothing to cook in or with");
  assert.equal(judgeCook(state({ raw: 0, stationNear: true })), null);
  // A furnace placed or made only where the bot has stayed; one standing near is used on the way.
  assert.equal(judgeCook(state({ raw: 10, canStart: true, stayed: false })), null);
  assert.equal(judgeCook(state({ raw: 1, stationNear: true, stayed: false }))?.what, "start");
});

test("staying: within 8 blocks for the last 20 s, the trace reaching back so far", () => {
  const at = (t: number, x: number): { t: number; x: number; y: number; z: number } => ({ t, x, y: 64, z: 0 });
  const here = { x: 0, y: 64, z: 0 };
  const now = 100_000;
  assert.equal(stayedAt([at(now - STAY_MS - 1000, 2), at(now - 5000, -3), at(now, 0)], here, now), true);
  assert.equal(stayedAt([at(now - STAY_MS - 1000, 2), at(now - 5000, STAY_WITHIN + 1), at(now, 0)], here, now), false, "away 9 blocks within the 20 s");
  assert.equal(stayedAt([at(now - 10_000, 0), at(now, 0)], here, now), false, "not 20 s of trace yet");
  assert.equal(stayedAt([at(now - 60_000, 40), at(now - STAY_MS - 1, 0), at(now, 0)], here, now), true, "what was before the 20 s does not count");
});

test("never in danger, a fight, the cage, the water, a boat, the Nether, or with the mode off; not again while quiet", () => {
  const ok = { raw: 5, stationNear: true };
  assert.equal(judgeCook(state({ ...ok, unsafe: () => "zombie 6 blocks away" })), null);
  assert.equal(judgeCook(state({ ...ok, fighting: true })), null);
  assert.equal(judgeCook(state({ ...ok, caged: true })), null);
  assert.equal(judgeCook(state({ ...ok, wet: true })), null);
  assert.equal(judgeCook(state({ ...ok, riding: true })), null);
  assert.equal(judgeCook(state({ ...ok, dimension: "the_nether" })), null);
  assert.equal(judgeCook(state({ ...ok, mode: "off" })), null);
  assert.equal(judgeCook(state({ ...ok, quietUntil: 2_000_000 })), null);
  assert.equal(cookMode({ COOK_WATCH: "between" }), "between");
  assert.equal(cookMode({}), "on");
});

test("the fetch: all done within range, some at hand, the rest due within the hold, raw to add at hand; not a half-done load far off", () => {
  const now = 1_000_000;
  const done = load({ since: now - 90_000 });
  assert.equal(judgeCook(state({ load: done, loadDistance: FETCH_RANGE - 1 }))?.what, "fetch");
  assert.equal(judgeCook(state({ load: done, loadDistance: FETCH_RANGE + 1 })), null, "out of range: left for now");
  const half = load({ since: now - 40_000 });
  assert.equal(judgeCook(state({ load: half, loadDistance: 12 })), null, "4 of 8 done, 12 off: not walked to");
  assert.equal(judgeCook(state({ load: half, loadDistance: 3 }))?.what, "fetch", "at hand: taken out");
  const nearlyDone = load({ since: now - 80_000 + HOLD_MS - 1000 });
  assert.equal(judgeCook(state({ load: nearlyDone, loadDistance: 12 }))?.what, "fetch", "the rest within the hold");
  const fresh = load({ since: now - 1000 });
  assert.equal(judgeCook(state({ load: fresh, loadDistance: 3, raw: 4 }))?.what, "fetch", "raw food to add, at hand");
  assert.equal(judgeCook(state({ load: fresh, loadDistance: 12, raw: 4 })), null, "one load at a time: no second furnace");
  // The fuel short by the clock: looked at when at hand (more may go in, the clock may be wrong), not walked to.
  const short = load({ since: now - 200_000, fuelItems: 2 });
  assert.equal(judgeCook(state({ load: { ...short, taken: 2 }, loadDistance: 3 }))?.what, "fetch");
  assert.equal(judgeCook(state({ load: { ...short, taken: 2 }, loadDistance: 12 })), null);
});

test("beside a program: a walk that takes the bot LEAVE_AT off a load not all taken is cut once; not a craft, a dig or a wait, not with the mode between", () => {
  const now = 1_000_000;
  const l = load({ since: now - 20_000 });
  const walking = state({ busy: true, calls: ["goTo"], load: l, loadDistance: LEAVE_AT + 1 });
  assert.deepEqual(judgeCook(walking)?.what, "pack");
  assert.equal(judgeCook(walking)?.cut, true);
  assert.equal(judgeCook({ ...walking, loadDistance: LEAVE_AT - 1 }), null, "still near");
  assert.equal(judgeCook({ ...walking, calls: ["craft"] }), null);
  assert.equal(judgeCook({ ...walking, calls: ["goTo", "mine"] }), null);
  assert.equal(judgeCook({ ...walking, free: false }), null, "digging or building on the way");
  assert.equal(judgeCook({ ...walking, mode: "between" }), null);
  assert.equal(judgeCook({ ...walking, load: { ...l, cut: true } }), null, "once a load");
  assert.equal(judgeCook({ ...walking, load: { ...l, taken: 8 } }), null, "all taken");
  assert.equal(judgeCook({ ...walking, towardLeft: true }), null, "the walk goes back to a load left behind (the model fetching it)");
  // A wait beside a load that is done is not cut (c1: five cuts of the model's waits, a model turn each).
  const done = load({ since: now - 90_000 });
  assert.equal(judgeCook(state({ busy: true, calls: ["wait"], load: done, loadDistance: 5 })), null);
});

// ---- 6l: a smoker carried, the cooking a program's waits and smelts do, the pack before leaving, the niche ----

test("6l, the station: a smoker made of 8 stone and 4 logs beyond the reserve with fuel left after them, before a carried furnace; never the furnace turned into one", () => {
  const none = { smoker: false, furnace: false, table: false };
  // 12 oak logs: 4 may go (8 stay, the reserve's 32 planks), but then no wood is left to burn: with coal a smoker, without the furnace.
  assert.deepEqual(stationPlan({ cobblestone: 8, oak_log: 12, coal: 2, crafting_table: 1 }, none, 6), { how: "smoker", table: "carried", stone: "cobblestone", logs: "oak_log" });
  assert.deepEqual(stationPlan({ cobblestone: 8, oak_log: 12, crafting_table: 1 }, none, 6), { how: "craft", table: "carried", stone: "cobblestone" });
  // A furnace carried (maybe the model's, for its iron): the smoker made of new stone, the furnace kept.
  assert.equal(stationPlan({ furnace: 1, cobblestone: 8, oak_log: 15, coal: 1 }, none, 4).how, "smoker");
  assert.deepEqual(stationPlan({ furnace: 1, oak_log: 15, coal: 1 }, none, 4), { how: "place", kind: "furnace" }, "no stone: the furnace as it is");
  // Crimson stems first (no fuel, no boat), the table of the oak beyond the reserve.
  assert.deepEqual(stationPlan({ cobblestone: 8, crimson_stem: 4, oak_log: 9, coal: 1 }, none, 4), { how: "smoker", table: "made", stone: "cobblestone", logs: "crimson_stem" });
  // A carried smoker is placed; a smoker near used; no raw food named: 6j's plan as it was.
  assert.deepEqual(stationPlan({ smoker: 1, furnace: 1 }, none, 4), { how: "place", kind: "smoker" });
  assert.deepEqual(stationPlan({ cobblestone: 8, oak_log: 15, coal: 1 }, { smoker: true, furnace: false, table: false }, 4), { how: "near", kind: "smoker" });
  assert.equal(stationPlan({ cobblestone: 8, oak_log: 15, coal: 1, crafting_table: 1 }, none).how, "craft");
  // The logs for it: the reserve kept, fuel left.
  assert.equal(smokerLogs({ oak_log: 13 }, 4), "oak_log", "9 left after it: 4 planks beyond the reserve burn for 4 items");
  assert.equal(smokerLogs({ oak_log: 12 }, 4), null, "8 left: the reserve, nothing to burn");
  assert.equal(smokerLogs({ oak_log: 12, charcoal: 1 }, 4), "oak_log", "with a charcoal to burn");
  assert.equal(smokerLogs({ oak_log: 11, coal: 4 }, 4), null, "4 of 11 leave 28 planks: below the reserve");
});

function waitState(over: Partial<WaitCookState> = {}): WaitCookState {
  return {
    mode: "on",
    dimension: "overworld",
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    now: 1_000_000,
    left: 60_000,
    quietUntil: 0,
    load: null,
    loadAtHand: false,
    sinceFetch: Infinity,
    raw: 9,
    stationNear: false,
    canStart: true,
    fuel: true,
    unsafe: () => null,
    ...over
  };
}

test("6l, a program's wait: starts a load with raw food and a station to be had and 8 s or more left; takes out a load at hand that is done", () => {
  assert.equal(judgeWaitCook(waitState())?.what, "start");
  assert.equal(judgeWaitCook(waitState({ left: WAIT_START_MS - 1 })), null, "too little of the wait left to set a station up");
  assert.equal(judgeWaitCook(waitState({ raw: PLACE_MIN - 1 })), null, "too few to place one for");
  assert.equal(judgeWaitCook(waitState({ raw: 1, canStart: false, stationNear: true }))?.what, "start", "one at hand takes one item");
  assert.equal(judgeWaitCook(waitState({ canStart: false })), null);
  assert.equal(judgeWaitCook(waitState({ quietUntil: 2_000_000 })), null, "what failed waits");
  // 6o: a wait cooks in the Nether too (hoglin porkchops, the owner's fallback); not in the End.
  assert.equal(judgeWaitCook(waitState({ dimension: "the_nether" }))?.what, "start");
  // mc.gatherFood's Nether batch sets a station up for any raw (a hoglin gives 2 to 4; hoglin.itest: one gave 2).
  assert.equal(judgeWaitCook(waitState({ dimension: "the_nether", raw: 2 })), null, "under the minimum of 3");
  assert.equal(judgeWaitCook(waitState({ dimension: "the_nether", raw: 2, placeMin: 1 }))?.what, "start");
  for (const not of [{ unsafe: () => "zombie 6 blocks away" }, { fighting: true }, { caged: true }, { wet: true }, { riding: true }, { dimension: "the_end" }, { mode: "off" as const }]) {
    assert.equal(judgeWaitCook(waitState(not)), null, JSON.stringify(Object.keys(not)));
  }
  const now = 1_000_000;
  const done = load({ kind: "smoker", since: now - 45_000 });
  assert.equal(judgeWaitCook(waitState({ load: done, loadAtHand: true }))?.what, "fetch");
  assert.equal(judgeWaitCook(waitState({ load: done, loadAtHand: false })), null, "a wait never walks to it");
  assert.equal(judgeWaitCook(waitState({ load: done, loadAtHand: true, left: 1000 })), null, "not in the wait's last second");
  assert.equal(judgeWaitCook(waitState({ load: done, loadAtHand: true, sinceFetch: 1000 })), null, "not again at once");
  assert.equal(judgeWaitCook(waitState({ load: load({ kind: "smoker", since: now - 20_000 }), loadAtHand: true })), null, "4 of 8 done: it cooks on");
  // Short of fuel by the clock: more put in now and then, with fuel carried.
  const short = load({ since: now - 200_000, fuelItems: 2 });
  assert.equal(judgeWaitCook(waitState({ load: short, loadAtHand: true, sinceFetch: 20_000 }))?.what, "fetch");
  assert.equal(judgeWaitCook(waitState({ load: short, loadAtHand: true, sinceFetch: 5_000 })), null);
  assert.equal(judgeWaitCook(waitState({ load: short, loadAtHand: true, fuel: false, sinceFetch: 20_000 })), null);
});

test("6l, the pack before leaving: a goTo, mine or attack beyond 8 blocks of the load, every walk, search or descent; never a call that stays", () => {
  const at = { x: 0, y: 64, z: 0 };
  assert.equal(leavesStation("goTo", { x: 30, y: 64, z: 0 }, at), true);
  assert.equal(leavesStation("goTo", { x: 5, y: 64, z: 3 }, at), false, "a few steps");
  assert.equal(leavesStation("goTo", { x: 6, z: 5 }, at), false, "x and z only: along the ground");
  assert.equal(leavesStation("goTo", { x: 0, y: 40, z: 0 }, at), true, "24 down");
  assert.equal(leavesStation("mine", { x: 3, y: 63, z: 2 }, at), false, "the block beside");
  assert.equal(leavesStation("mine", { x: LEAVE_NEAR + 2, y: 64, z: 0 }, at), true);
  assert.equal(leavesStation("attack", { x: 4, y: 64, z: 0 }, at), false, "the cow beside");
  assert.equal(leavesStation("attack", { x: 40, y: 64, z: 0 }, at), true, "a hunt");
  assert.equal(leavesStation("attack", null, at), true, "a target it cannot see: taken to leave");
  for (const call of ["collect", "digDown", "pillar", "bridge", "castPortal", "enterPortal", "boatDown", "findFortress", "findSpawner", "blazeCage", "shoot", "trade", "obsidian"]) {
    assert.equal(leavesStation(call, null, at), true, call);
  }
  for (const call of ["wait", "craft", "smelt", "equip", "eat", "place", "placeNearby", "useOn", "useItem", "wearArmor", "chat", "breathe"]) {
    assert.equal(leavesStation(call, null, at), false, call);
  }
  // A chest or a bed: near ones unless said otherwise.
  assert.equal(leavesStation("chestContents", null, at), false);
  assert.equal(leavesStation("deposit", { x: 20, y: 64, z: 0 }, at), true);
  assert.equal(leavesStation("sleep", { x: 2, y: 64, z: 2 }, at), false);
});

test("6l, sealed in: a hole for the night (two cells, a block over the head), with a niche; not the open sky, a tunnel or a cave", () => {
  const feet = { x: 0, y: 60, z: 0 };
  const hole = new Set(["0,60,0", "0,61,0"]);
  const openIn = (cells: Set<string>) => (x: number, y: number, z: number): boolean => cells.has(`${x},${y},${z}`);
  assert.equal(sealedPocket(openIn(hole), feet), true);
  assert.equal(sealedPocket(openIn(new Set([...hole, "1,60,0"])), feet), true, "with a niche dug beside the feet");
  // No roof: the column above open to the sky.
  const sky = new Set(hole);
  for (let y = 62; y < 80; y++) sky.add(`0,${y},0`);
  assert.equal(sealedPocket(openIn(sky), feet), false);
  // A tunnel one wide and two high, 12 long.
  const tunnel = new Set<string>();
  for (let x = -6; x <= 6; x++) for (const y of [60, 61]) tunnel.add(`${x},${y},0`);
  assert.equal(sealedPocket(openIn(tunnel), feet), false);
  assert.equal(sealedPocket(openIn(new Set([...hole, "1,60,0", "2,60,0", "3,60,0", "3,61,0", "4,61,0", "5,61,0", "6,61,0"])), feet), false, "a hole that opens into a cave");
});

test("6l, the niche: a wall block beside the feet dug for the station where every other side of it is whole, no liquid, nothing that falls in; an empty one first", () => {
  const feet = { x: 0, y: 60, z: 0 };
  const world = (over: Record<string, string> = {}): NicheLook => ({
    at: (x, y, z) => {
      const key = `${x},${y},${z}`;
      const name = over[key] ?? (key === "0,60,0" || key === "0,61,0" ? "air" : "stone");
      return { name, full: !["air", "water", "lava"].includes(name), hardness: name === "bedrock" ? null : name === "dirt" ? 0.5 : name === "obsidian" ? 50 : 1.5 };
    }
  });
  assert.deepEqual(nicheCell(world(), feet, true), { cell: { x: 1, y: 60, z: 0 }, dig: true });
  assert.equal(nicheCell(world(), feet, false), null, "stone without a pickaxe: none");
  assert.deepEqual(nicheCell(world({ "0,60,1": "dirt" }), feet, false), { cell: { x: 0, y: 60, z: 1 }, dig: true }, "dirt by hand");
  // Lava behind the east cell, and sand over the west one: not those.
  const c = nicheCell(world({ "2,60,0": "lava", "-1,61,0": "sand" }), feet, true);
  assert.deepEqual(c, { cell: { x: 0, y: 60, z: 1 }, dig: true });
  // A cave behind every side at the feet: the head's level then.
  const caves: Record<string, string> = { "2,60,0": "air", "-2,60,0": "air", "0,60,2": "air", "0,60,-2": "air" };
  assert.deepEqual(nicheCell(world(caves), feet, true), { cell: { x: 1, y: 61, z: 0 }, dig: true });
  // An empty niche dug before (the table's) first; bedrock and obsidian never.
  assert.deepEqual(nicheCell(world({ "0,60,-1": "air" }), feet, true), { cell: { x: 0, y: 60, z: -1 }, dig: false });
  const hard: Record<string, string> = {};
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) hard[`${dx},${60 + dy},${dz}`] = dy === 0 ? "bedrock" : "obsidian";
  assert.equal(nicheCell(world(hard), feet, true), null);
  assert.equal(nicheCell(world({ "1,60,0": "chest" }), feet, true)?.cell.x !== 1, true, "a chest is never dug");
});

test("6l, the COOKING line: the cooked meals and the raw carried, and when the body cooks", () => {
  const fakeBot = (items: Record<string, number>): never =>
    ({
      entity: { position: new Vec3(0.5, 64, 0.5) },
      game: { dimension: "minecraft:overworld" },
      inventory: { slots: [null, null, null, null, null, null, null, null, null, ...Object.entries(items).map(([name, count]) => ({ name, count }))] }
    }) as never;
  assert.equal(cookingLine(fakeBot({ cooked_beef: 10, beef: 2 })), "", "two raw and nothing under way: nothing to say");
  const line = cookingLine(fakeBot({ cooked_beef: 10, bread: 2, beef: 8, chicken: 6 }));
  assert.match(line, /^COOKING: 12 cooked meals carried \(the Nether kit's 16\); 8 beef, 6 chicken carried raw; the body cooks raw food itself whenever you wait \(mc\.wait\) or stay in one place \(in a smoker about 5 s an item, a furnace 10 s\), takes the food out as it is done, and packs up before you walk off\.$/);
});

test("6o: all the fuel carried counts for what the body can cook (coal goes in first, the wood after it), the reserve kept", () => {
  assert.equal(fuelCovers({ coal: 1, oak_planks: 52 }, 30), 30, "8 by the coal, 22 by 15 planks beyond the reserve's 32");
  assert.equal(fuelCovers({ coal: 1, oak_planks: 34 }, 30), 11, "8 by the coal, 3 by the 2 planks beyond the reserve");
  assert.equal(fuelCovers({ coal: 3 }, 30), 24);
  assert.equal(fuelCovers({ oak_planks: 32 }, 30), 0, "the reserve's 32 do not burn");
  assert.equal(fuelCovers({ crimson_planks: 64, coal: 1 }, 30), 8, "Nether wood does not burn");
  assert.equal(fuelCovers({}, 10), 0);
});

function coalState(over: Partial<CoalWatchState> = {}): CoalWatchState {
  return { mode: "on", dimension: "overworld", coal: 3, pickaxe: true, fighting: false, caged: false, wet: false, riding: false, ore: true, ...over };
}

test("6o, coal along the way: a coal ore in reach and sight is taken while coal is under 16, with a pickaxe, never in a fight, the cage, water, a boat or the Nether", () => {
  assert.equal(judgeCoal(coalState()), true);
  assert.equal(judgeCoal(coalState({ coal: 15 })), true);
  assert.equal(judgeCoal(coalState({ coal: 16 })), false, "enough coal: none taken");
  for (const not of [{ pickaxe: false }, { ore: false }, { fighting: true }, { caged: true }, { wet: true }, { riding: true }, { dimension: "the_nether" }, { mode: "off" as const }]) {
    assert.equal(judgeCoal(coalState(not)), false, JSON.stringify(not));
  }
  // Before a program's walks and digs, not before its other calls; never before a call that is about coal itself.
  assert.deepEqual([...COAL_BEFORE_CALLS].sort(), ["collect", "digDown", "gatherFood", "goTo", "mine"]);
  assert.equal(callIsCoal("collect", ["coal_ore", 8]), true);
  assert.equal(callIsCoal("collect", ["*coal_ore"]), true);
  assert.equal(callIsCoal("collect", ["iron_ore", 4]), false);
  const at = (name: string) => () => name;
  assert.equal(callIsCoal("mine", [{ x: 1, y: 2, z: 3 }], at("deepslate_coal_ore")), true);
  assert.equal(callIsCoal("mine", [{ x: 1, y: 2, z: 3 }], at("iron_ore")), false);
  assert.equal(callIsCoal("goTo", [{ x: 1, y: 2, z: 3 }], at("coal_ore")), false);
});
