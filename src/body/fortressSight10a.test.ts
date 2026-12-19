// 10a: the fortresses the eyes see in the Nether are kept, whatever runs (the owner, 2026-11-24, watching z9x-s6: "as soon
// as he sees nether bricks it should be recognised that a fortress is there, also while he is doing the pearl hunt").
// Without a server: the keeping (a point per FORTRESS_SAME, the visit, the walks that failed), the bot's own bricks left
// out, the first one of a visit as the fortress found first (9g's order) unless a forest was made the work before, the
// vanilla look on a world in memory (in sight 45 off: kept; behind a wall: not), the FORTRESS line's words and when it
// is said, and the line in the rendered observation.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { renderObservation } from "../brain/render";
import { fakeObservation } from "../brain/testing/fakeBody";
import {
  FORTRESS_FAILS_MAX,
  FORTRESS_SAME,
  FORTRESS_WALK_MAX,
  addFortressSighting,
  agoText,
  forgetFortressSightings,
  fortressLine,
  fortressLineText,
  fortressSightings,
  fortressToWalk,
  fortressWalkFailed,
  lookForFortress,
  noteFortress,
  sightingsToWalk,
  type FortressLineState,
  type FortressSighting
} from "./fortressSight";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forestLine, forestTold, forestToStopFor, lookForWarpedOwn, noteNetherArrival, noteWarped, resetWarpedForest } from "./warpedForest";

const P = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x, y, z });

test("a point per FORTRESS_SAME blocks: the same fortress seen again is that one (when, from where, the visit), a new visit makes it fresh and forgets its failed walks", () => {
  const list: FortressSighting[] = [];
  const a = addFortressSighting(list, P(-2007, 57, -2053), "nether_bricks", P(-1990.4, 60, -2040.2), 1, 1000);
  assert.equal(a.fresh, true);
  assert.deepEqual(a.sighting, { at: P(-2007, 57, -2053), block: "nether_bricks", from: P(-1991, 60, -2041), seenAt: 1000, firstSeen: 1000, visit: 1 });
  // 30 across: the same fortress, seen again from elsewhere on the same visit.
  const b = addFortressSighting(list, P(-2030, 62, -2072), "nether_brick_fence", P(-2000, 60, -2060), 1, 5000);
  assert.equal(b.fresh, false);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].from, P(-2000, 60, -2060));
  assert.equal(list[0].seenAt, 5000);
  assert.equal(list[0].firstSeen, 1000);
  // FORTRESS_SAME + 1 across: another point.
  addFortressSighting(list, P(-2007 + FORTRESS_SAME + 1, 57, -2053), "nether_bricks", P(-1960, 60, -2050), 1, 6000);
  assert.equal(list.length, 2);
  list[0].failed = 1;
  const c = addFortressSighting(list, P(-2008, 58, -2054), "nether_bricks", P(-2010, 60, -2060), 2, 9000);
  assert.equal(c.fresh, true, "new on this visit");
  assert.equal(c.sighting.visit, 2);
  assert.equal(c.sighting.failed, undefined);
  // The latest 32 kept.
  for (let i = 0; i < 40; i++) addFortressSighting(list, P(i * 100, 60, 5000), "nether_bricks", P(i * 100, 60, 5010), 2, 10_000 + i);
  assert.equal(list.length, 32);
  assert.equal(list[31].at.x, 3900);
});

test("mc.findFortress walks back to a sighting of this visit only, not one left, within FORTRESS_WALK_MAX, the nearest first", () => {
  const here = P(0, 60, 0);
  const s = (x: number, visit: number, failed?: number): FortressSighting => ({ at: P(x, 60, 0), block: "nether_bricks", from: P(x, 60, 10), seenAt: 0, firstSeen: 0, visit, ...(failed !== undefined ? { failed } : {}) });
  const list = [s(200, 3), s(90, 3), s(40, 2), s(60, 3, FORTRESS_FAILS_MAX), s(FORTRESS_WALK_MAX + 5, 3), s(120, 3, 1)];
  assert.deepEqual(
    sightingsToWalk(list, here, 3).map((x) => x.at.x),
    [90, 120, 200]
  );
  assert.deepEqual(sightingsToWalk(list, here, 2).map((x) => x.at.x), [40]);
  assert.deepEqual(sightingsToWalk(list, here, 4), []);
});

function line(over: Partial<FortressLineState> = {}): FortressLineState {
  return { dimension: "the_nether", rods: 0, bricksInView: false, forestFirst: false, sighting: { at: P(-2007, 57, -2053), block: "nether_bricks", distance: 90.4, direction: "south-west", agoMs: 4 * 60_000 + 10_000 }, ...over };
}

test("the FORTRESS line: the nearest one of this visit while the rods are short and no fortress block is among the blocks round the bot; after a forest met first, after its pearls", () => {
  assert.equal(
    fortressLineText(line()),
    "FORTRESS seen 4 min ago: nether_bricks at (-2007, 57, -2053), 90 blocks south-west of here; blaze rods 0 of 7. mc.findFortress() walks back there first, no new search ({ fresh: true } searches for another)."
  );
  assert.match(fortressLineText(line({ rods: 6 })) ?? "", /blaze rods 6 of 7\./);
  assert.equal(fortressLineText(line({ rods: 7 })), null, "the rods done");
  assert.equal(fortressLineText(line({ bricksInView: true })), null, "the model sees the bricks round the bot");
  assert.equal(fortressLineText(line({ dimension: "overworld" })), null);
  assert.equal(fortressLineText(line({ sighting: null })), null);
  assert.match(fortressLineText(line({ forestFirst: true })) ?? "", /After the pearls of the warped forest met first \(what is found first comes first\), mc\.findFortress\(\) walks back there first/);
  assert.equal(agoText(20_000), "under a minute ago");
  assert.equal(agoText(150_000), "3 min ago");
});

test("the line in the rendered observation, and none without it", () => {
  const text = fortressLineText(line())!;
  assert.ok(renderObservation(fakeObservation({ dimension: "the_nether", fortress: text })).includes(text));
  assert.ok(!renderObservation(fakeObservation({ dimension: "the_nether" })).includes("FORTRESS seen"));
});

/** A bot in the Nether as the watcher reads it (an emitter: the block updates, the trace's events). */
function netherBot(items: Array<[string, number]> = []): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count }));
  Object.assign(bot, {
    game: { dimension: "minecraft:the_nether" },
    entity: { position: new Vec3(-1990.5, 60, -2040.5) },
    inventory: { slots, items: () => slots.filter(Boolean) },
    health: 20,
    food: 20,
    entities: {},
    blockAt: () => null,
    findBlocks: () => []
  });
  return bot;
}

test("noted only in the Nether; the bot's own bricks (a cell that turned into one after its chunk came) left out, a fence's neighbour update not; the trace told once a visit", () => {
  const bot = netherBot();
  const told: Array<Record<string, unknown>> = [];
  bot.on("fortress_seen", (d: Record<string, unknown>) => told.push(d));
  // The listener is installed with the book: a first note.
  assert.ok(noteFortress(bot, P(-2007, 57, -2053), "nether_bricks"));
  assert.equal(told.length, 1);
  assert.equal(told[0].distance, 20);
  // A pillar of its own bricks 200 off: placed (air -> bricks), then seen.
  bot.emit("blockUpdate", { name: "air" }, { name: "nether_bricks", position: P(-1800, 60, -2040) });
  assert.equal(noteFortress(bot, P(-1800, 60, -2040), "nether_bricks"), null);
  // A fence whose state changed with a neighbour (fence -> fence) is the fortress's own still.
  bot.emit("blockUpdate", { name: "nether_brick_fence" }, { name: "nether_brick_fence", position: P(-1700, 60, -2040) });
  assert.ok(noteFortress(bot, P(-1700, 60, -2040), "nether_brick_fence"));
  // A placed brick dug again: the cell is the world's again.
  bot.emit("blockUpdate", { name: "nether_bricks" }, { name: "air", position: P(-1800, 60, -2040) });
  bot.emit("blockUpdate", null, null);
  assert.equal(fortressSightings(bot).length, 2);
  // Seen again on the same visit: not told again; on a new visit: told again.
  noteFortress(bot, P(-2010, 57, -2050), "nether_bricks");
  assert.equal(told.length, 2);
  noteNetherArrival(bot, P(-2055, 42, -2201));
  noteFortress(bot, P(-2010, 57, -2050), "nether_bricks");
  assert.equal(told.length, 3);
  // Not in the overworld.
  (bot.game as { dimension: string }).dimension = "minecraft:overworld";
  assert.equal(noteFortress(bot, P(0, 60, 0), "nether_bricks"), null);
  forgetFortressSightings(bot);
  assert.equal(fortressSightings(bot).length, 0);
});

test("9g's order: the first fortress seen on a visit is the one found first (no forest stop after it), unless a forest was made the visit's work before (the hunt goes on, the fortress is there for afterwards)", () => {
  // Fortress seen first: a forest met later at hand is no stop.
  const a = netherBot([["iron_sword", 1], ["cooked_beef", 16]]);
  for (const [slot, name] of [[5, "golden_helmet"], [6, "iron_chestplate"], [7, "iron_leggings"], [8, "iron_boots"]] as const) a.inventory.slots[slot] = { name, count: 1 } as never;
  resetWarpedForest(a);
  noteFortress(a, P(-2007, 57, -2053), "nether_bricks");
  noteWarped(a, P(-1980, 60, -2030), "warped_nylium");
  assert.equal(forestToStopFor(a), null, "the fortress came first: its rods first");
  // Forest first: the search was stopped for it (told); a fortress seen after it does not take its place.
  const b = netherBot([["iron_sword", 1], ["cooked_beef", 16]]);
  for (const [slot, name] of [[5, "golden_helmet"], [6, "iron_chestplate"], [7, "iron_leggings"], [8, "iron_boots"]] as const) b.inventory.slots[slot] = { name, count: 1 } as never;
  resetWarpedForest(b);
  noteWarped(b, P(-1980, 60, -2030), "warped_nylium");
  assert.ok(forestToStopFor(b), "the forest is due");
  forestTold(b, b.entity.position);
  assert.ok(forestLine(b), "the WARPED FOREST line holds");
  noteFortress(b, P(-2007, 57, -2053), "nether_bricks");
  assert.ok(forestLine(b), "still: the pearls first");
  // The FORTRESS line says so.
  b.entity.position = new Vec3(-1950.5, 60, -2000.5);
  assert.match(fortressLine(b, false) ?? "", /^FORTRESS seen under a minute ago: nether_bricks at \(-2007, 57, -2053\), 77 blocks north-west of here; blaze rods 0 of 7\. After the pearls of the warped forest met first/);
});

test("the line on the bot: this visit's nearest not left, the rods counted with powder, none with the bricks among the blocks; mc.findFortress's choice the same", () => {
  const bot = netherBot([["blaze_rod", 2], ["blaze_powder", 5]]);
  resetWarpedForest(bot);
  noteFortress(bot, P(-2007, 57, -2053), "nether_bricks");
  bot.entity.position = new Vec3(-1900.5, 60, -2000.5);
  noteFortress(bot, P(-1870, 70, -1990), "nether_brick_fence");
  bot.entity.position = new Vec3(-1950.5, 60, -2040.5);
  assert.match(fortressLine(bot, false) ?? "", /nether_bricks at \(-2007, 57, -2053\), 58 blocks west of here; blaze rods 4 of 7\. mc\.findFortress\(\) walks back there first/);
  assert.equal(fortressLine(bot, true), null);
  assert.deepEqual(fortressToWalk(bot)?.at, P(-2007, 57, -2053));
  // Two walks back that got nowhere: the next one.
  const near = fortressToWalk(bot)!;
  fortressWalkFailed(bot, near);
  assert.deepEqual(fortressToWalk(bot)?.at, P(-2007, 57, -2053));
  fortressWalkFailed(bot, near);
  assert.deepEqual(fortressToWalk(bot)?.at, P(-1870, 70, -1990));
  fortressWalkFailed(bot, fortressToWalk(bot)!, true);
  assert.equal(fortressToWalk(bot), null);
  assert.equal(fortressLine(bot, false), null);
  // Left for the visit, though seen again.
  noteFortress(bot, P(-2007, 57, -2053), "nether_bricks");
  assert.equal(fortressToWalk(bot), null);
  // A new visit: the old ones are not walked back to (nor named) until seen again; then they are, their failures forgotten.
  noteNetherArrival(bot, P(-2055, 42, -2201));
  assert.equal(fortressToWalk(bot), null);
  noteFortress(bot, P(-2007, 57, -2053), "nether_bricks");
  assert.deepEqual(fortressToWalk(bot)?.at, P(-2007, 57, -2053));
  noteNetherArrival(bot, P(-2055, 42, -2201));
  assert.equal(fortressLine(bot, false), null);
});

/** A box of the Nether in memory: netherrack to y 63, air over it; the cells given (palette index) in the box. */
function scene(cells: Array<[number, number, number, number]>, more: string[] = []): SiteFixture {
  const kept = { x0: -10, x1: 90, y0: 60, y1: 90, z0: -20, z1: 20 };
  const byRow = new Map<string, Array<[number, number, number]>>();
  for (const [x, y, z, i] of cells) {
    const k = `${y},${z}`;
    if (!byRow.has(k)) byRow.set(k, []);
    byRow.get(k)!.push([x - kept.x0, 1, i]);
  }
  return {
    name: "10a-scene",
    dim: "the_nether",
    kept,
    from: "unit test",
    palette: ["minecraft:air", "minecraft:netherrack", "minecraft:nether_bricks", "minecraft:nether_brick_fence", ...more],
    rows: [...byRow].map(([k, runs]) => {
      const [y, z] = k.split(",").map(Number);
      return [y, z, runs.sort((a, b) => a[0] - b[0])] as [number, number, Array<[number, number, number]>];
    })
  };
}

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, i: number): Array<[number, number, number, number]> {
  const out: Array<[number, number, number, number]> = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) out.push([x, y, z, i]);
  return out;
}

function lookBot(cells: Array<[number, number, number, number]>, more: string[] = []): Bot & EventEmitter {
  const world = siteWorld(scene(cells, more), (_x, y) => (y <= 63 ? "minecraft:netherrack" : "minecraft:air"), 1);
  const bot = siteBot(world, new Vec3(5.5, 64, 0.5)) as Bot & EventEmitter;
  // An emitter (the block updates), its own no-op `on` taken off.
  delete (bot as unknown as { on?: unknown }).on;
  Object.setPrototypeOf(bot, EventEmitter.prototype);
  EventEmitter.call(bot);
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  return bot;
}

test("the vanilla look on a world in memory: a fortress's tower in sight 45 off is kept (its nearest block), behind a wall of netherrack it is not, nor the bot's own bricks", () => {
  const tower = [...box(50, 54, 64, 72, -3, 3, 2), ...box(49, 49, 64, 65, -3, 3, 3)];
  const open = lookBot(tower);
  resetWarpedForest(open);
  const s = lookForFortress(open, { mode: "vanilla" });
  assert.ok(s, "seen");
  assert.equal(s!.at.x, 49, "the fence in front, the nearest");
  assert.ok(Math.abs(s!.at.z) <= 3 && s!.at.y >= 64 && s!.at.y <= 65);
  assert.deepEqual(s!.from, P(5, 64, 0));
  const walled = lookBot([...tower, ...box(30, 30, 64, 90, -20, 20, 1)]);
  assert.equal(lookForFortress(walled, { mode: "vanilla" }), null, "behind the wall");
  // The same tower, every one of its cells placed by the bot (each a block update after the chunk came): none.
  const own = lookBot(tower);
  forgetFortressSightings(own); // the book and its listener, as the Body's watcher has them from the start
  for (const [x, y, z] of tower) own.emit("blockUpdate", { name: "air" }, { name: "nether_bricks", position: P(x, y, z) });
  assert.equal(lookForFortress(own, { mode: "vanilla" }), null, "its own bricks");
});

test("the warped watcher's own look (10a): in sight only, with no look round of the moment to read, the forest's floor 45 off is kept; behind a wall it is not; in the open profile it makes none", () => {
  const forest = [...box(48, 60, 63, 63, -6, 6, 4), ...box(54, 54, 64, 68, 0, 0, 5)];
  const open = lookBot(forest, ["minecraft:warped_nylium", "minecraft:warped_stem"]);
  resetWarpedForest(open);
  setPerception(open, VANILLA);
  const s = lookForWarpedOwn(open);
  assert.ok(s, "seen");
  assert.equal(s!.block, "warped_nylium", "its floor kept over the stem");
  assert.ok(s!.at.x >= 48 && s!.at.x <= 60 && s!.at.y === 63);
  const walled = lookBot([...forest, ...box(30, 30, 64, 90, -20, 20, 1)], ["minecraft:warped_nylium", "minecraft:warped_stem"]);
  resetWarpedForest(walled);
  setPerception(walled, VANILLA);
  assert.equal(lookForWarpedOwn(walled), null, "behind the wall");
  const through = lookBot(forest, ["minecraft:warped_nylium", "minecraft:warped_stem"]);
  resetWarpedForest(through);
  setPerception(through, OPEN);
  assert.equal(lookForWarpedOwn(through), null, "the open profile's watcher looks by the block search, as before");
});
