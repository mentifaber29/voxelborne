// 10a, the owner's addition (2026-11-25): a small patch of warped forest is no forest (hardly more endermen spawn there
// than elsewhere in the Nether); the bot looks round there for more, and does not keep walking back to it. And a forest
// the hunt worked with no enderman met is left for the visit, unless more forest is seen. Without a server: the verdict
// (FOREST_BLOCKS_MIN), the look round that judges a place on a world in memory (a patch of 9 nylium and a stem, a forest floor of 900), what
// is left and why (a patch, a forest worked with none met, a forest first seen after that), what the hunt, 9g's stop and
// line and 7t's reminder take (none of the left ones), and the hunt's next words.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { findBlocksFast } from "./findBlocks";
import { nextOf } from "./pearlHunt";
import { VANILLA, setPerception } from "./perception";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { siteBot, siteWorld } from "./testing/siteWorld";
import {
  BARREN_MS,
  FOREST_BLOCKS_MIN,
  forestBarren,
  forestLine,
  forestLeftWhy,
  forestsToHunt,
  forestTold,
  judgedNear,
  judgeBlocks,
  judgeForestHere,
  leftForestAt,
  leftForestPlaces,
  nearestToHunt,
  noteWarped,
  pearlReminder,
  resetWarpedForest,
  sightingsToHunt,
  warpedSightings
} from "./warpedForest";

const P = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x, y, z });

test("the verdict: a forest from FOREST_BLOCKS_MIN of its blocks in sight within FOREST_SPAN, fewer a patch", () => {
  assert.equal(FOREST_BLOCKS_MIN, 320);
  assert.deepEqual(judgeBlocks(319), { blocks: 319, forest: false });
  assert.deepEqual(judgeBlocks(320), { blocks: 320, forest: true });
  assert.equal(BARREN_MS, 180_000);
});

/** A bot in the Nether as the hunt's choices read it (an emitter: the death ends a visit). */
function netherBot(): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  for (const [slot, name] of [[5, "golden_helmet"], [6, "iron_chestplate"], [7, "iron_leggings"], [8, "iron_boots"]] as const) slots[slot] = { name, count: 1 };
  slots[9] = { name: "iron_sword", count: 1 };
  slots[10] = { name: "cooked_beef", count: 16 };
  slots[11] = { name: "blaze_rod", count: 7 };
  Object.assign(bot, {
    game: { dimension: "minecraft:the_nether" },
    entity: { position: new Vec3(-1953.5, 32, -2086.5) },
    inventory: { slots, items: () => slots.filter(Boolean) },
    health: 20,
    food: 20,
    entities: {},
    blockAt: () => null,
    findBlocks: () => []
  });
  return bot;
}

test("what is left and why: a patch judged, a forest worked with no enderman met (only the forests first seen before it), and none of them taken by the hunt, 9g's stop and line, or 7t's reminder", () => {
  const bot = netherBot();
  resetWarpedForest(bot);
  // z9x-s6's points by the delta's edge, and a real forest 150 east.
  noteWarped(bot, P(-1937, 63, -2104), "warped_nylium");
  noteWarped(bot, P(-1947, 31, -2077), "warped_nylium");
  noteWarped(bot, P(-1790, 40, -2080), "warped_nylium");
  const [patch, patch2, forest] = [P(-1937, 63, -2104), P(-1947, 31, -2077), P(-1790, 40, -2080)].map((p) => warpedSightings(bot).find((s) => s.at.x === p.x)!);
  assert.equal(nearestToHunt(bot)?.at.x, -1947, "not judged yet: walked to as before");
  patch.judged = judgeBlocks(40);
  patch2.judged = judgeBlocks(40);
  assert.equal(forestLeftWhy(bot, patch), "a patch: 40 of its blocks in sight within 48 (a forest has 320 or more)");
  assert.deepEqual(sightingsToHunt(bot).map((s) => s.at.x), [-1790]);
  assert.equal(nearestToHunt(bot)?.at.x, -1790);
  assert.deepEqual(leftForestAt(bot, P(-1940, 60, -2100))?.sighting.at, patch.at);
  assert.equal(leftForestAt(bot, P(-1800, 40, -2080)), null);
  assert.deepEqual(leftForestPlaces(bot).map((p) => p.x).sort((a, b) => a - b), [-1947, -1937]);
  // 9g: the stop and the line take no patch (told there: no WARPED FOREST line).
  forestTold(bot, P(-1953, 32, -2086));
  assert.ok(!forestsToHunt(bot).some((s) => s === patch || s === patch2));
  assert.equal(forestLine(bot), null, "the forest told is a patch: no line");
  // 7t's reminder names the forest worth the hunt.
  assert.match(pearlReminder(bot) ?? "", /A warped forest was seen at \(-1790, 40, -2080\)/);
  // A forest judged a forest, then worked with no enderman met: left; a forest first seen after it: not.
  forest.judged = judgeBlocks(900);
  assert.equal(forestLeftWhy(bot, forest), null);
  forestBarren(bot, [P(-1785, 40, -2075)], 4);
  assert.equal(forestLeftWhy(bot, forest), "hunted 4 min with no enderman in sight");
  assert.equal(nearestToHunt(bot), null);
  const later = Date.now() + 5;
  while (Date.now() < later) {
    // a new sighting must be first seen after the mark
  }
  noteWarped(bot, P(-1760, 40, -2060), "warped_nylium");
  assert.equal(nearestToHunt(bot)?.at.x, -1760, "more forest seen after it");
  // A new visit: the forest worked is not left any more (its marks were the visit's); a patch stays a patch.
  resetWarpedForest(bot);
  noteWarped(bot, P(-1790, 40, -2080), "warped_nylium");
  noteWarped(bot, P(-1937, 63, -2104), "warped_nylium");
  warpedSightings(bot).find((s) => s.at.x === -1937)!.judged = judgeBlocks(40);
  assert.deepEqual(sightingsToHunt(bot).map((s) => s.at.x), [-1790]);
});

test("the hunt's next: a forest worked with no enderman met says so and where the next call goes", () => {
  assert.equal(
    nextOf({ stoppedBecause: "time", pearls: 0, want: 12, meals: 20, left: "no enderman in sight in 4 min in this forest: left for this visit" }),
    "no enderman in sight in 4 min in this forest: left for this visit; call mc.pearlHunt() again: it goes to another forest seen, else searches for more (0 of 12)"
  );
  assert.equal(nextOf({ stoppedBecause: "time", pearls: 3, want: 12, meals: 20 }), "call mc.pearlHunt() again: it goes on where it is (3 of 12)");
});

/** A box of the Nether in memory: netherrack to y 63, air over it; the cells given (palette index) in the box. */
function scene(cells: Array<[number, number, number, number]>): SiteFixture {
  const kept = { x0: -60, x1: 60, y0: 60, y1: 80, z0: -60, z1: 60 };
  const byRow = new Map<string, Array<[number, number, number]>>();
  for (const [x, y, z, i] of cells) {
    const k = `${y},${z}`;
    if (!byRow.has(k)) byRow.set(k, []);
    byRow.get(k)!.push([x - kept.x0, 1, i]);
  }
  return {
    name: "10a-patch",
    dim: "the_nether",
    kept,
    from: "unit test",
    palette: ["minecraft:air", "minecraft:netherrack", "minecraft:warped_nylium", "minecraft:warped_stem"],
    rows: [...byRow].map(([k, runs]) => {
      const [y, z] = k.split(",").map(Number);
      return [y, z, runs.sort((a, b) => a[0] - b[0])] as [number, number, Array<[number, number, number]>];
    })
  };
}

const square = (x0: number, z0: number, n: number): Array<[number, number, number, number]> => {
  const out: Array<[number, number, number, number]> = [];
  for (let x = x0; x < x0 + n; x++) for (let z = z0; z < z0 + n; z++) out.push([x, 63, z, 2]);
  return out;
};

function judgeBot(cells: Array<[number, number, number, number]>, at: Vec3): Bot & EventEmitter {
  const world = siteWorld(scene(cells), (_x, y) => (y <= 63 ? "minecraft:netherrack" : "minecraft:air"), 1);
  const bot = siteBot(world, at) as Bot & EventEmitter;
  delete (bot as unknown as { on?: unknown }).on;
  Object.setPrototypeOf(bot, EventEmitter.prototype);
  EventEmitter.call(bot);
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  (bot as unknown as { findBlocks: (o: unknown) => Vec3[] }).findBlocks = (o) => findBlocksFast(bot, o as never);
  setPerception(bot, VANILLA);
  resetWarpedForest(bot);
  return bot;
}

test("the look round that judges a place, on a world in memory: a patch of 9 nylium and a stem is a patch, a floor of 900 a forest; a forest's verdict not taken back by a patch's", () => {
  const patchBot = judgeBot([...square(0, 0, 3), [1, 64, 1, 3]], new Vec3(5.5, 64, 1.5));
  assert.equal(judgedNear(patchBot), false);
  const p = judgeForestHere(patchBot)!;
  // The nylium under the stem and the one behind it (from the eyes) are out of sight: 7 of the floor and the stem.
  assert.deepEqual(p, { blocks: 8, forest: false });
  assert.equal(judgedNear(patchBot), true, "a sighting noted here and judged");
  assert.match(forestLeftWhy(patchBot, warpedSightings(patchBot)[0]) ?? "", /^a patch: 8 of its blocks/);
  const forestBot = judgeBot(square(-15, -15, 30), new Vec3(0.5, 64, 0.5));
  const f = judgeForestHere(forestBot)!;
  assert.equal(f.forest, true);
  assert.equal(f.blocks, FOREST_BLOCKS_MIN, "counted up to the verdict, no further");
  assert.equal(nearestToHunt(forestBot)?.judged?.forest, true);
  // The same bot then judging from a patch's edge within the span: the forest's verdict stays.
  forestBot.entity.position = new Vec3(40.5, 64, 40.5);
  const s = warpedSightings(forestBot)[0];
  judgeForestHere(forestBot);
  assert.equal(s.judged?.forest, true);
});

test("a patch's verdict reaches only the patch's own points (within SAME_FOREST); a forest's all within FOREST_SPAN", () => {
  // The patch at the start; a forest's point 40 off (seen beyond it).
  const bot = judgeBot([...square(0, 0, 3), [1, 64, 1, 3]], new Vec3(5.5, 64, 1.5));
  noteWarped(bot, P(1, 63, 1), "warped_nylium");
  noteWarped(bot, P(45, 63, 1), "warped_nylium");
  judgeForestHere(bot);
  const [patch, far] = [1, 45].map((x) => warpedSightings(bot).find((s) => s.at.x === x)!);
  assert.equal(patch.judged?.forest, false);
  assert.equal(far.judged, undefined, "40 off: not judged from the patch");
  assert.equal(nearestToHunt(bot)?.at.x, 45);
});

test("a patch within FOREST_SPAN of a place judged a forest is that forest's edge (or a poorer view inside it), not left", () => {
  const bot = netherBot();
  resetWarpedForest(bot);
  noteWarped(bot, P(-1194, 58, -1592), "warped_nylium");
  noteWarped(bot, P(-1160, 50, -1560), "warped_nylium");
  const [poor, forest] = [-1194, -1160].map((x) => warpedSightings(bot).find((s) => s.at.x === x)!);
  poor.judged = judgeBlocks(204);
  assert.match(forestLeftWhy(bot, poor) ?? "", /^a patch/, "alone: a patch");
  forest.judged = judgeBlocks(900);
  assert.equal(forestLeftWhy(bot, poor), null, "46 from a forest judged: its edge");
  assert.equal(nearestToHunt(bot, P(-1200, 58, -1595))?.at.x, -1194);
});

test("the forest search counts the fortress search's ground as searched (SearchedGround.absorb), the fortress search's own memory as it was", async () => {
  const { BEFORE_MS, SearchedGround } = await import("./searchedGround");
  let clock = 1_000_000;
  const fortress = new SearchedGround(() => clock);
  // The fortress search looked over the ground east (64 to 192 out) and walked a leg there.
  for (let x = 64; x <= 192; x += 1) for (let z = -40; z <= 40; z += 2) fortress.addSeen(x, z);
  for (let x = 0; x <= 120; x += 4) fortress.addWalked(x, 0);
  clock += BEFORE_MS + 1;
  const forest = new SearchedGround(() => clock);
  forest.addSeen(-100, 0);
  const before = forest.wayShares({ x: 0, y: 64, z: 0 });
  assert.equal(before[2], 0, "east not searched by the forest search");
  forest.absorb(fortress);
  const after = forest.wayShares({ x: 0, y: 64, z: 0 });
  assert.ok(after[2] > 0.5, `east searched now: ${after[2]}`);
  assert.equal(forest.shareAt(100, 0), 1, "a cell the fortress search walked: searched");
  // Twice is once; the fortress search's ground is as it was.
  const size = forest.size();
  forest.absorb(fortress);
  assert.deepEqual(forest.size(), size);
  assert.equal(fortress.shareAt(-100, 0), 0);
  assert.deepEqual(fortress.wayShares({ x: 0, y: 64, z: 0 })[6], 0);
});
