// 9g: what is found first comes first in the Nether (the owner, 2026-11-24): a warped forest met in the fortress search
// is hunted at once, rods or not; a fortress met first, its rods as before; and the pearls kept (a throw that would leave
// fewer than 14 refused). Without a server: the forest call (warpedForest.ts), the WARPED FOREST line, the stop of
// mc.findFortress at its start (forestFirst.ts), the hunt's way back and next step (pearlHunt.ts), the throw's refusal
// (pearlsKept.ts, use.ts).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { renderObservation } from "../brain/render";
import { fakeObservation } from "../brain/testing/fakeBody";
import { ActionError } from "./errors";
import { findFortressOrForest, forestStopNext, type ForestStopResult } from "./forestFirst";
import { backDue, nextOf } from "./pearlHunt";
import { setEndRun } from "./bowLock";
import { noteEndEntry, pearlThrowRefusal, pearlThrowRefusalOf, watchEndEntry, PEARLS_KEPT, type PearlFloorState } from "./pearlsKept";
import { useItem, useOn } from "./use";
import {
  FOREST_AT_HAND,
  OUT_HEALTH,
  OUT_MEALS,
  PEARLS_WANTED,
  RODS_WANTED,
  forestDue,
  forestHunted,
  forestLine,
  forestLineText,
  forestsToHunt,
  forestTold,
  forestToStopFor,
  fortressFound,
  noteNetherArrival,
  noteWarped,
  type ForestState
} from "./warpedForest";

function state(over: Partial<ForestState> = {}): ForestState {
  return { dimension: "the_nether", pearls: 0, rods: 0, meals: 16, health: 20, unarmed: null, swordLow: null, mobOn: null, fortress: false, forest: { at: { x: 793, y: 42, z: -297 }, distance: 11, direction: "north" }, ...over };
}

test("forest met during the search: hunt now, rods or not; fortress met first: rods as now; never when the bot must get out", () => {
  assert.equal(forestDue(state()), true, "z7b-s6 at 174.1 min: 0 rods, 0 pearls, a forest 11 blocks off in the search");
  assert.equal(forestDue(state({ rods: 3 })), true, "some rods");
  assert.equal(forestDue(state({ fortress: true })), false, "a fortress found first on this visit: its rods first");
  assert.equal(forestDue(state({ pearls: PEARLS_WANTED - 1 })), true);
  assert.equal(forestDue(state({ pearls: PEARLS_WANTED })), false, "14: enough");
  assert.equal(forestDue(state({ forest: null })), false, "no forest met");
  assert.equal(forestDue(state({ forest: { at: { x: 0, y: 40, z: 0 }, distance: FOREST_AT_HAND + 1, direction: "west" } })), false, "not at hand: nothing sends the bot to a forest it is not at");
  assert.equal(forestDue(state({ dimension: "overworld" })), false);
  // 7t's OUT conditions.
  assert.equal(forestDue(state({ health: OUT_HEALTH - 1 })), false, "low health");
  assert.equal(forestDue(state({ meals: OUT_MEALS - 1 })), false, "few meals");
  assert.equal(forestDue(state({ unarmed: "no stone or better sword" })), false, "no weapon");
  assert.equal(forestDue(state({ swordLow: "the iron_sword has 6 uses left" })), false, "the sword worn down");
  assert.equal(forestDue(state({ mobOn: "hoglin 4 blocks away" })), false, "a mob on the bot");
});

test("the WARPED FOREST line: met in the fortress search, its pearls now, then the search goes on", () => {
  const line = forestLineText(state());
  assert.ok(line);
  assert.match(line, /^WARPED FOREST met in the fortress search, seen at \(793, 42, -297\), 11 blocks north of here; ender pearls 0 of 14, blaze rods 0 of 7\./);
  assert.match(line, /What is found first comes first \(the owner's word\): its pearls now, then the search goes on/);
  assert.match(line, /return await mc\.pearlHunt\(\) in a program of timeout_seconds 600/);
  assert.match(line, /a plan step for the fortress or the rods does not hold you from it/);
  assert.match(line, /after them the fortress search goes on from there: mc\.findFortress\(\)\.$/);
  assert.match(forestLineText(state({ rods: RODS_WANTED })) ?? "", /with the rods done, back to the portal after them/);
  assert.equal(forestLineText(state({ fortress: true })), null);
  assert.equal(forestLineText(state({ pearls: 14 })), null);
  assert.equal(forestLineText(state({ meals: 3 })), null);
});

test("the hunt's way back and next: with the pearls and the rods short it stays, the search goes on; for food, health or gear always back", () => {
  assert.equal(backDue("pearls", 0), false, "met in the search: the search goes on from here");
  assert.equal(backDue("pearls", RODS_WANTED - 1), false);
  assert.equal(backDue("pearls", RODS_WANTED), true, "the rods done: back to the portal");
  assert.equal(backDue("food: 3 meals left, 4 kept for the way back", 0), true);
  assert.equal(backDue("health: 9 and nothing to eat", 0), true);
  assert.equal(backDue("gear: the iron_sword has 4 uses left", 0), true);
  assert.equal(backDue("time", 7), false);
  assert.equal(backDue("quiet: no enderman to fight in 5 min, 4 walks on", 7), false);
  const portal = { to: { x: 10, y: 40, z: -3 }, what: "portal" as const, reached: false, distance: 287, direction: "west" };
  const next = nextOf({ stoppedBecause: "pearls", pearls: 14, want: 14, back: portal, meals: 9, rods: 0 });
  assert.match(next, /^14 pearls; the rods next \(0 carried\): the fortress search goes on from there: mc\.findFortress\(\); for the way out later, the portal at \(10, 40, -3\) is 287 blocks west$/);
  assert.match(nextOf({ stoppedBecause: "pearls", pearls: 14, want: 14, back: { ...portal, reached: true, distance: 2 }, meals: 9, rods: 7 }), /at the portal now; mc\.enterPortal\(\) goes home/);
});

const floor = (over: Partial<PearlFloorState>): PearlFloorState => ({ endRun: true, endEntered: false, dimension: "the_nether", pearls: 14, eyes: 0, ...over });

test("the pearls kept in an End run before the End: a throw that would leave fewer than 14 (eyes counted) is refused, beyond that allowed", () => {
  assert.equal(PEARLS_KEPT, 14);
  const refusal = pearlThrowRefusal(floor({}));
  assert.ok(refusal, "14 carried: refused");
  assert.match(refusal, /you carry 14 ender pearls, and in this run for the dragon 14 \(eyes counted\) are kept for the eyes of ender until the End is entered \(the owner's word: pearls collected are not used\); this throw would leave 13/);
  assert.equal(pearlThrowRefusal(floor({ pearls: 15 })), null, "15: one beyond");
  assert.equal(pearlThrowRefusal(floor({ dimension: "overworld", pearls: 16 })), null, "16 carried: allowed");
  assert.ok(pearlThrowRefusal(floor({ dimension: "overworld", pearls: 1 })), "one pearl of a short run");
  assert.equal(pearlThrowRefusal(floor({ dimension: "overworld", pearls: 2, eyes: 13 })), null, "13 eyes and 2 pearls: one beyond 14");
  assert.match(pearlThrowRefusal(floor({ dimension: "overworld", pearls: 2, eyes: 12 })) ?? "", /2 ender pearls and 12 eyes of ender/);
  // Outside an End run, in the End, and once the End was entered: no floor.
  assert.equal(pearlThrowRefusal(floor({ endRun: false, pearls: 1 })), null, "not an End run: thrown");
  assert.equal(pearlThrowRefusal(floor({ dimension: "minecraft:the_end", pearls: 3 })), null, "in the End");
  assert.equal(pearlThrowRefusal(floor({ endEntered: true, dimension: "overworld", pearls: 3 })), null, "the End entered before: back in the overworld too");
});

/** A bot with what the forest call and useItem read: the dimension, the slots, health, entities, a registry with the pearl. */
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
    entity: { position: new Vec3(780.5, 41, -287.5) },
    inventory: { slots, items: () => slots.filter(Boolean) },
    registry: {
      itemsByName: { ender_pearl: { id: 1, name: "ender_pearl", stackSize: 16 }, ender_eye: { id: 2, name: "ender_eye", stackSize: 64 } },
      blocksArray: ["warped_nylium", "warped_wart_block", "nether_bricks", "nether_brick_fence"].map((name, i) => ({ id: 10 + i, name }))
    },
    health: 20,
    food: 20,
    entities: {},
    username: "Fake",
    blockAt: () => null,
    findBlocks: () => []
  });
  return bot;
}

const KIT: Array<[string, number]> = [["iron_sword", 1], ["cooked_beef", 16], ["netherrack", 64]];

function ctxOf(bot: Bot): ActionContext {
  return { bot, signal: new AbortController().signal, hand: { run: (f: () => Promise<unknown>) => f() } as unknown as ActionContext["hand"], activity: { fighting: false } };
}

test("the forest a fortress search stops for: met at hand, once a visit, not one a hunt has worked, not after a fortress found first", () => {
  const bot = fakeBot(KIT);
  noteNetherArrival(bot, { x: 700, y: 40, z: -200 });
  assert.equal(forestToStopFor(bot), null, "none seen");
  noteWarped(bot, { x: 793, y: 42, z: -297 }, "warped_nylium");
  const call = forestToStopFor(bot);
  assert.ok(call, "a forest 16 off, 0 pearls, 0 rods");
  assert.deepEqual(call.sighting.at, { x: 793, y: 42, z: -297 });
  assert.equal(forestLine(bot), null, "no line before the search was stopped for it");
  // A new visit, the same forest: a fortress found first.
  noteNetherArrival(bot, { x: 700, y: 40, z: -200 });
  fortressFound(bot);
  assert.equal(forestToStopFor(bot), null, "fortress met first: rods as now");
  noteNetherArrival(bot, { x: 700, y: 40, z: -200 });
  assert.ok(forestToStopFor(bot), "the next visit: no fortress found yet");
  forestHunted(bot, [{ x: 800, y: 42, z: -300 }]);
  assert.equal(forestToStopFor(bot), null, "a hunt has worked it");
  assert.equal(forestsToHunt(bot).length, 0);
  // Another forest further on: only once it is at hand.
  noteWarped(bot, { x: 700, y: 50, z: -420 }, "warped_nylium");
  assert.equal(forestToStopFor(bot), null, "155 across: not at hand");
  (bot.entity as { position: Vec3 }).position = new Vec3(705.5, 50, -380.5);
  assert.deepEqual(forestToStopFor(bot)?.sighting.at, { x: 700, y: 50, z: -420 }, "walked near it in the search: met");
});

test("a part of the same forest seen later (another sighting 24 or more on) is no new stop after a stop or a hunt there (the server's flow case)", () => {
  const bot = fakeBot(KIT);
  noteNetherArrival(bot, { x: 700, y: 40, z: -200 });
  noteWarped(bot, { x: 793, y: 42, z: -297 }, "warped_nylium");
  assert.ok(forestToStopFor(bot));
  forestTold(bot, bot.entity.position);
  noteWarped(bot, { x: 820, y: 42, z: -280 }, "warped_nylium");
  assert.equal(forestToStopFor(bot), null, "told: the forest's next part 30 on is the same forest");
  assert.match(forestLine(bot) ?? "", /^WARPED FOREST met in the fortress search/, "the line names it while at hand");
  noteNetherArrival(bot, { x: 700, y: 40, z: -200 });
  noteWarped(bot, { x: 793, y: 42, z: -297 }, "warped_nylium");
  forestHunted(bot, [{ x: 795, y: 42, z: -295 }]);
  noteWarped(bot, { x: 830, y: 42, z: -270 }, "warped_nylium");
  assert.equal(forestToStopFor(bot), null, "hunted: a part seen after the hunt is the same forest");
  assert.equal(forestLine(bot), null);
});

test("few meals, the pearls in, the overworld: no stop", () => {
  const hungry = fakeBot([["iron_sword", 1], ["cooked_beef", 3]]);
  noteWarped(hungry, { x: 790, y: 42, z: -290 }, "warped_nylium");
  assert.equal(forestToStopFor(hungry), null, "3 meals: out");
  const done = fakeBot([...KIT, ["ender_pearl", 14]]);
  noteWarped(done, { x: 790, y: 42, z: -290 }, "warped_nylium");
  assert.equal(forestToStopFor(done), null, "14 pearls");
  const overworld = fakeBot(KIT, "overworld");
  noteWarped(overworld, { x: 790, y: 42, z: -290 }, "warped_nylium");
  assert.equal(forestToStopFor(overworld), null);
});

test("mc.findFortress with a forest met at its start: not begun, its pearls first in next, once; the line while at hand", async () => {
  const bot = fakeBot(KIT);
  noteNetherArrival(bot, { x: 700, y: 40, z: -200 });
  noteWarped(bot, { x: 793, y: 42, z: -297 }, "warped_nylium");
  const lines: string[] = [];
  bot.on("forest_first" as never, ((l: string) => lines.push(l)) as never);
  const t0 = Date.now();
  const r = (await findFortressOrForest(ctxOf(bot), { maxSeconds: 560 })) as ForestStopResult;
  assert.ok(Date.now() - t0 >= 900, "a moment's wait: a program's loop round it does not spin");
  assert.equal(r.found, false);
  assert.equal(r.stoppedBecause, "warped forest");
  assert.deepEqual(r.forest, { at: { x: 793, y: 42, z: -297 }, distance: 16, direction: "north-east" });
  assert.equal(r.pearls, 0);
  assert.equal(r.rods, 0);
  assert.equal(r.next, forestStopNext({ pearls: 0, rods: 0 }));
  assert.match(r.next, /^a warped forest met in the fortress search: what is found first comes first \(the owner's word\), so its pearls now .*return await mc\.pearlHunt\(\) in a program of timeout_seconds 600/);
  assert.match(lines[0] ?? "", /findFortress not begun: a warped forest at \(793, 42, -297\)/);
  assert.equal(forestToStopFor(bot), null, "told: the next call searches");
  assert.match(forestLine(bot) ?? "", /^WARPED FOREST met in the fortress search, seen at \(793, 42, -297\), 16 blocks north-east of here/);
  (bot.entity as { position: Vec3 }).position = new Vec3(600.5, 41, -100.5);
  assert.equal(forestLine(bot), null, "walked away from it: no line (nothing sends the bot back to a forest)");
});

test("useItem and useOn refuse a pearl throw that would leave fewer than 14 in an End run, with the words why", async () => {
  const bot = fakeBot([["ender_pearl", 14]], "overworld");
  setEndRun(bot, true);
  const kept: string[] = [];
  bot.on("pearl_kept" as never, ((l: string) => kept.push(l)) as never);
  await assert.rejects(useItem(ctxOf(bot), "ender_pearl", { toward: { x: 0, y: 70, z: 10 } }), (error: unknown) => {
    assert.ok(error instanceof ActionError);
    assert.equal(error.code, "missing_item");
    assert.match(error.message, /^ender_pearl not thrown: you carry 14 ender pearls/);
    assert.deepEqual(error.data, { item: "ender_pearl", kept: 14, pearls: 14, eyes: 0 });
    return true;
  });
  await assert.rejects(useOn(ctxOf(bot), "ender_pearl", { x: 1, y: 64, z: 1 }), /ender_pearl not thrown/);
  assert.equal(kept.length, 2);
});

test("the floor on a bot: not an End run, thrown; an End run before the End, refused under 14; after the first End entry, thrown, back in the overworld too", () => {
  const other = fakeBot([["ender_pearl", 3]], "the_nether");
  assert.equal(pearlThrowRefusalOf(other, 3, 0), null, "not an End run (another task): no floor");
  const bot = fakeBot([["ender_pearl", 3]], "overworld");
  setEndRun(bot, true);
  watchEndEntry(bot);
  assert.ok(pearlThrowRefusalOf(bot, 3, 0), "an End run before the End: 3 kept");
  assert.ok(pearlThrowRefusalOf(bot, 14, 0), "14: kept");
  assert.equal(pearlThrowRefusalOf(bot, 15, 0), null, "15: one beyond");
  // Through the end portal: the arrival's spawn in the End.
  (bot.game as { dimension: string }).dimension = "minecraft:the_end";
  (bot as unknown as EventEmitter).emit("spawn");
  (bot.game as { dimension: string }).dimension = "minecraft:overworld";
  (bot as unknown as EventEmitter).emit("spawn");
  assert.equal(pearlThrowRefusalOf(bot, 3, 0), null, "the End entered: thrown, back in the overworld too");
  // The End noted at a throw there too (no watcher on this one).
  const thrower = fakeBot([["ender_pearl", 3]], "the_end");
  setEndRun(thrower, true);
  assert.equal(pearlThrowRefusalOf(thrower, 3, 0), null);
  (thrower.game as { dimension: string }).dimension = "minecraft:overworld";
  assert.equal(pearlThrowRefusalOf(thrower, 3, 0), null, "lapsed for good");
  const fresh = fakeBot([["ender_pearl", 3]], "overworld");
  setEndRun(fresh, true);
  noteEndEntry(fresh, "minecraft:the_nether");
  assert.ok(pearlThrowRefusalOf(fresh, 3, 0), "the Nether is no End");
});

test("the WARPED FOREST line goes into the observation the model reads", () => {
  const line = forestLineText(state()) ?? "";
  const text = renderObservation(fakeObservation({ dimension: "the_nether", forest: line }));
  assert.ok(text.split(String.fromCharCode(10)).includes(line), text);
  assert.ok(!renderObservation(fakeObservation({ dimension: "the_nether" })).includes("WARPED FOREST"));
});
