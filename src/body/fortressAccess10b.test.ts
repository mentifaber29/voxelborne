// Round 10b (docs/phases/10b.md), in memory: z9x-s6's fortress (the fixture 10b-z9x-fortress, server 4's region files
// as the seed generates it), its blaze spawners on thrones at y 70, their floors and the bridges' lanes at 67. From the
// run's spot at the foot of the castle's brick mass (-2063, 49, -2167), 18 under the lanes, the bricks in sight put the
// walkways' level at the lanes (their top less a room's walls), where the line's level (the bricks' middle height) put
// it under the fortress; the walk's end (an open cell on the fortress's floor at that level) is the lanes and the throne,
// not the cave under them. In worlds of numbers: the tops and levels, the bricks to get onto it by, the ground walked
// counted at the walkways' height only.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import zlib from "node:zlib";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { EDGE_GAP_MAX, GoalOntoFortress, accessMovements, LOWEST_WALKWAY, brickTops, edgeGap, onFortressFloor, standsOnFortress, topNear, walkwayLevel } from "./fortressAccess";
import { VANILLA, setPerception } from "./perception";
import { bricksAway, exploredNext, findSpawner, floorsInSight, forgetSpawnerSearch, fortressLevelNear, hopToward, ontoAnchor, ontoKey, ONTO_TRIES, searchedSummary, unsearchedBricks, unwalkedFortressFloor } from "./spawnerSearch";
import { setupNavigation } from "./nav";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockFor = require("prismarine-block")(require("prismarine-registry")("1.21.11"));
const fixture = readSite("10b-z9x-fortress");
const world = siteWorld(fixture, () => "minecraft:netherrack");
const lookup = (p: Vec3): { name: string; boundingBox: string } | null => world.getBlock(p) as unknown as { name: string; boundingBox: string } | null;

function botAt(p: Vec3Like): Bot {
  const bot = siteBot(world, new Vec3(p.x + 0.5, p.y, p.z + 0.5)) as unknown as Record<string, unknown>;
  (bot.game as Record<string, unknown>).dimension = "minecraft:the_nether";
  setPerception(bot as unknown as Bot, VANILLA);
  return bot as unknown as Bot;
}

const FOOT = { x: -2063, y: 49, z: -2167 };

test("from z9x-s6's foot of the castle (10b): the bricks in sight put the walkways at the lanes (67), the line's level under the fortress", () => {
  const bot = botAt(FOOT);
  const bricks = new Map<string, Vec3Like>();
  floorsInSight(bot, 48, 6000, 45, bricks);
  assert.ok(bricks.size > 50, `bricks noted: ${bricks.size}`);
  const tops = brickTops(bricks.values());
  const top = topNear(tops, FOOT);
  assert.ok(top !== null && top >= 70 && top <= 73, `the top of the bricks in sight: ${top}`);
  assert.equal(walkwayLevel(tops, FOOT), top! + 1 - 6);
  const level = walkwayLevel(tops, FOOT)!;
  assert.ok(level >= 65 && level <= 67, `the walkways' level ${level}: at the lanes (67) or just under`);
  // The line's: the bricks' middle height by the lead (here), under the lanes by 10 and more.
  const line = fortressLevelNear(bricks.values(), FOOT);
  assert.ok(line !== null && line <= 57, `the line's level ${line}`);
  // Not on the fortress there (netherrack under the feet, 18 under its lanes).
  assert.equal(standsOnFortress(bot), false);
});

test("the walk's end on the fixture (10b): an open cell on the fortress's floor at the level or higher, within the radius", () => {
  // The west bridge's lane (its deck at 65 and 66) and the west throne's floor by its spawner (-2090, 70, -2149), 3 steps up.
  assert.equal(onFortressFloor(lookup, -2075, 67, -2149), true, "the bridge's lane");
  assert.equal(onFortressFloor(lookup, -2089, 70, -2150), true, "the throne's floor, by its spawner");
  assert.equal(onFortressFloor(lookup, -2086, 68, -2149), true, "the throne's first step");
  assert.equal(onFortressFloor(lookup, -2063, 49, -2167), false, "the foot: netherrack under the feet");
  assert.equal(onFortressFloor(lookup, -2075, 66, -2149), false, "in the deck");
  assert.equal(onFortressFloor(lookup, -2075, 65, -2149), false, "in the deck, lower");
  const from = { x: -2063.5, y: 49, z: -2166.5 };
  const goal = new GoalOntoFortress(lookup, { x: -2080, z: -2150 }, 67, 12, from);
  assert.ok(goal.count > 30, `ends: ${goal.count}`);
  assert.equal(goal.isEnd({ x: -2075, y: 67, z: -2149 }), true);
  assert.equal(goal.isEnd({ x: -2089, y: 70, z: -2150 }), true);
  assert.equal(goal.isEnd({ x: -2063, y: 49, z: -2167 }), false);
  assert.equal(goal.isEnd({ x: -2060, y: 67, z: -2149 }), false, "20 off the anchor: out of the radius");
  assert.equal(new GoalOntoFortress(lookup, { x: -2080, z: -2150 }, 70, 12, from).isEnd({ x: -2075, y: 67, z: -2149 }), false, "under the level");
  // The heuristic: the way to the nearest end, 0 on one, more than 0 anywhere else: on a tower's top at the level beside
  // the walkways too (a heuristic of the height alone was 0 there, the plugin's partial plans empty: the first server rep).
  assert.equal(goal.heuristic({ x: -2075, y: 67, z: -2149 }), 0);
  assert.ok(goal.heuristic({ x: -2066, y: 67, z: -2165 }) > 5);
  assert.ok(goal.heuristic(from) >= 18);
  // Nothing of the fortress's floor by the anchor: no end (the walk refuses at once).
  assert.equal(new GoalOntoFortress(lookup, { x: -2063, z: -2167 }, 90, 4, from).count, 0);
  // A cell under LOWEST_WALKWAY is never the fortress's floor (the columns' and foundations' bricks).
  assert.equal(LOWEST_WALKWAY, 49);
});

test("brickTops, topNear, walkwayLevel (10b): the highest brick near, less a room's walls; never under 49; none known, none", () => {
  const bricks = [
    { x: 0, y: 40, z: 0 },
    { x: 1, y: 52, z: 0 },
    { x: 5, y: 72, z: 3 },
    { x: 60, y: 90, z: 0 }
  ];
  const tops = brickTops(bricks);
  assert.equal(topNear(tops, { x: 0, z: 0 }), 72);
  assert.equal(walkwayLevel(tops, { x: 0, z: 0 }), 67);
  assert.equal(topNear(tops, { x: 60, z: 0 }), 90);
  assert.equal(topNear(tops, { x: 200, z: 0 }), null);
  assert.equal(walkwayLevel(tops, { x: 200, z: 0 }), null);
  // Only a column's foot in sight (z9x-s6's bricks at y 41 to 43 behind the netherrack): the lowest walkway, 49.
  assert.equal(walkwayLevel(brickTops([{ x: 0, y: 41, z: 0 }, { x: 0, y: 43, z: 1 }]), { x: 0, z: 0 }), LOWEST_WALKWAY);
});

test("ontoAnchor (10b): the bricks the lead's way, within reach; a square failed twice left; with the ground walked, the parts not stood on", () => {
  const bricks = [
    { x: 10, y: 70, z: 0 },
    { x: -10, y: 70, z: 0 },
    { x: 0, y: 72, z: 50 }
  ];
  const tops = brickTops(bricks);
  const here = { x: 0, y: 49, z: 0 };
  assert.deepEqual(ontoAnchor(bricks, tops, here, { x: 20, z: 0 }, { failed: new Map() }), { anchor: bricks[0], level: 65 });
  assert.deepEqual(ontoAnchor(bricks, tops, here, { x: -20, z: 0 }, { failed: new Map() }), { anchor: bricks[1], level: 65 });
  const failed = new Map([[ontoKey(bricks[0]), ONTO_TRIES]]);
  assert.deepEqual(ontoAnchor(bricks, tops, here, { x: 20, z: 0 }, { failed })?.anchor, bricks[1], "the square that failed left");
  assert.equal(ontoAnchor([bricks[2]], tops, here, { x: 0, z: 50 }, { failed: new Map() }), null, "50 off: out of reach");
  // The ground walked: a stop on the east bricks' walkways (y 65) walked them; one under them (y 49) did not.
  assert.deepEqual(ontoAnchor(bricks, tops, here, { x: 20, z: 0 }, { failed: new Map(), walked: [{ x: 10, y: 65, z: 1 }] })?.anchor, bricks[1]);
  assert.deepEqual(ontoAnchor(bricks, tops, here, { x: 20, z: 0 }, { failed: new Map(), walked: [{ x: 10, y: 49, z: 1 }] })?.anchor, bricks[0]);
  assert.deepEqual(hopToward({ x: 0, z: 0 }, { x: 30, z: 40 }, 10), { x: 6, z: 8 });
  assert.deepEqual(hopToward({ x: 0, z: 0 }, { x: 3, z: 4 }, 10), { x: 3, z: 4 });
});

test("bricksAway with the tops (10b): the ground walked under a part's walkways walked nothing of it", () => {
  const bricks = [
    { x: 10, y: 70, z: 0 },
    { x: 40, y: 62, z: 10 }
  ];
  const tops = brickTops(bricks);
  const been = { walked: [{ x: 10, y: 49, z: 0 }], failed: [] };
  // Without the tops (the line): the stop under the first bricks walked them; the further ones are the hop's.
  assert.deepEqual(bricksAway(bricks, { x: 0, y: 49, z: 0 }, been), bricks[1]);
  // With them: that stop stood 16 under their walkways: both unwalked, the first found first.
  assert.deepEqual(bricksAway(bricks, { x: 0, y: 49, z: 0 }, been, 64, tops), bricks[0]);
  // A stop on their walkways walks them.
  assert.deepEqual(bricksAway(bricks, { x: 0, y: 49, z: 0 }, { walked: [{ x: 10, y: 65, z: 0 }], failed: [] }, 64, tops), bricks[1]);
});

test("unwalkedFortressFloor (10b): a stop at another height did not walk a floor", () => {
  const here = { x: 0, y: 67, z: 0 };
  const floors = [
    { x: 10, y: 67, z: 0, fortress: true },
    { x: -20, y: 67, z: 0, fortress: true }
  ];
  // The stop by the first floor was 18 under it: it is the furthest from the ground walked at its height (10 off the bot).
  assert.deepEqual(unwalkedFortressFloor(floors, here, { walked: [{ x: 10, y: 49, z: 0 }, { x: -20, y: 67, z: 0 }], failed: [] }), floors[0]);
});

test("searchedSummary (10b): the walks onto the fortress's walkways named", () => {
  const s = searchedSummary({ walked: [], givenUp: [], births: [], readings: [], revived: 0, onto: [{ x: -2075.4, y: 67, z: -2149.6 }] });
  assert.match(s, /onto the fortress's walkways 1 times \(the last at -2075,67,-2150\)/);
});

test("findSpawner's result (10b): found, why it stopped and next first, the trail last (a logged result shows 300 characters)", async () => {
  // Out of the Nether it stops at once: the shape of every result.
  const bot = siteBot(world, new Vec3(-2062.5, 49, -2166.5));
  const r = await findSpawner({ bot, signal: new AbortController().signal } as never, { maxSeconds: 5 });
  const text = JSON.stringify(r);
  assert.match(text, /^\{"found":false,"stoppedBecause":"not in the Nether","seconds":/);
  assert.ok(text.indexOf('"log"') > text.indexOf('"searched"'), text);
  forgetSpawnerSearch(bot);
});

/** A bot in a fixture's world with the body's walk (setupNavigation: the pathfinder, its moves and the body's rules), the run's blocks carried. */
function plannerBot(f: SiteFixture, at: Vec3Like, carried: Array<[string, number]> = [["cobblestone", 64], ["netherrack", 32], ["iron_pickaxe", 1]]): Bot {
  const w = siteWorld(f, () => "minecraft:netherrack");
  const bot = siteBot(w, new Vec3(at.x + 0.5, at.y, at.z + 0.5)) as unknown as Record<string, unknown> & { registry: Bot["registry"]; entity: Record<string, unknown>; game: Record<string, unknown> };
  bot.game.dimension = "minecraft:the_nether";
  Object.assign(bot.entity, { onGround: true, velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6 });
  const items = carried.map(([n, c]) => ({ name: n, count: c, type: bot.registry.itemsByName[n].id }));
  const quiet = (): undefined => undefined;
  Object.assign(bot, {
    entities: {}, health: 20, food: 20, heldItem: null, controlState: {}, setControlState: quiet, clearControlStates: quiet, getMaxListeners: () => 20, setMaxListeners: quiet,
    removeListener: quiet, once: quiet, prependListener: quiet, addListener: quiet, emit: quiet, inventory: { slots: [], items: () => items }, _client: { on: quiet, write: quiet }
  });
  (bot.world as unknown as { raycast: () => null }).raycast = () => null;
  bot.loadPlugin = (plugin: (b: unknown) => void) => plugin(bot);
  setupNavigation(bot as unknown as Bot);
  return bot as unknown as Bot;
}

function plan(bot: Bot, goal: GoalOntoFortress, movements?: unknown): { status: string; path: Array<{ x: number; y: number; z: number; toPlace: unknown[] }> } {
  const pf = bot.pathfinder as unknown as { movements: unknown; getPathFromTo: (m: unknown, p: Vec3, g: unknown, o: { timeout: number }) => Generator<{ result: { status: string; path: Array<{ x: number; y: number; z: number; toPlace: unknown[] }> } }> };
  const gen = pf.getPathFromTo(movements ?? pf.movements, bot.entity.position, goal, { timeout: 10000 });
  let r = gen.next().value.result;
  while (r.status === "partial") r = gen.next().value.result;
  return r;
}

test("the body's walk onto the bisect fortress from the foot of its castle (10b): planned with the body's rules, up to its floor", () => {
  const f = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "testing", "fixtures", "bisect-fortress.json.gz"))).toString());
  const fixture: SiteFixture = { name: "bisect", dim: "the_nether", kept: f.kept, from: "", palette: f.palette, rows: f.rows };
  const start = { x: 10734, y: 37, z: 14504 };
  const bot = plannerBot(fixture, start);
  const look = (p: Vec3): { name: string; boundingBox: string } | null => bot.blockAt(p) as unknown as { name: string; boundingBox: string } | null;
  const goal = new GoalOntoFortress(look, { x: 10733, z: 14510 }, 59, 16, { x: 10734.5, y: 37, z: 14504.5 });
  assert.ok(goal.count > 50, `ends: ${goal.count}`);
  const r = plan(bot, goal);
  assert.equal(r.status, "success");
  const end = r.path[r.path.length - 1];
  assert.ok(goal.isEnd({ x: Math.floor(end.x), y: Math.floor(end.y), z: Math.floor(end.z) }), `the plan's end ${end.x},${end.y},${end.z}`);
  assert.ok(Math.floor(end.y) >= 59, `up ${Math.floor(end.y) - start.y}`);
  // It builds up where no way leads (the jump and place, as a player).
  assert.ok(r.path.some((n) => n.toPlace.length > 0), "a tower on the way");
});

test("unsearchedBricks, exploredNext (10b, the owner's word of 2026-11-25): a part is searched once a stop stood by it at its walkways' height; all searched, the fortress is explored through", () => {
  const bricks = [
    { x: 0, y: 70, z: 0 },
    { x: 40, y: 70, z: 0 },
    { x: 80, y: 62, z: 0 }
  ];
  const tops = brickTops(bricks);
  const none = new Map<string, number>();
  // Stops under the first part (y 49, 16 under its walkways at 65): nothing searched.
  assert.equal(unsearchedBricks(bricks, tops, { walked: [{ x: 1, y: 49, z: 1 }], failed: none }).length, 3);
  // On its walkways: it is searched; the others not.
  assert.deepEqual(unsearchedBricks(bricks, tops, { walked: [{ x: 1, y: 66, z: 1 }], failed: none }), [bricks[1], bricks[2]]);
  // The third out of reach (its walk failed twice): left; the second stood by: explored through.
  const failed = new Map([[ontoKey(bricks[2]), ONTO_TRIES]]);
  assert.deepEqual(unsearchedBricks(bricks, tops, { walked: [{ x: 1, y: 66, z: 1 }, { x: 38, y: 65, z: 2 }], failed }), []);
  assert.match(exploredNext(3, 2), /explored through .*blazes spawn in it \(2 met\): get the rods from them here/);
  assert.match(exploredNext(3, 0), /nor a blaze: search the next fortress, mc\.findFortress\(\{ fresh: true \}\)/);
});

test("the end of its own bridge by z10a-s5's fortress (10b): a gap of 4 over the drop to the lava sea, bridged to the fortress's wall top", () => {
  // The region file copied at 97 min, the model's later blocks taken out: the bot at the end of its 9-long bridge of
  // cobbled deepslate (x 277, y 64, z 842 to 851), 34 over the lava sea; the fortress's bridge west of it (its wall's top
  // at y 64 to x 272 on z 842, its deck at 63 to x 274).
  const f = readSite("10b-z10a-ledge");
  const w = siteWorld(f, () => "minecraft:netherrack");
  const air = BlockFor.fromString("minecraft:air", 0).stateId as number;
  for (const [x, y, z] of [[276, 64, 842], [276, 65, 842], [277, 65, 843]]) w.setBlockStateId(new Vec3(x, y, z), air);
  const look = (p: Vec3): { name: string; boundingBox: string } | null => w.getBlock(p) as unknown as { name: string; boundingBox: string } | null;
  const feet = new Vec3(277, 65, 842);
  const goal = new GoalOntoFortress(look, { x: 274, z: 842 }, 59, 16, { x: 277.5, y: 65, z: 842.5 });
  assert.ok(goal.count > 20, `ends: ${goal.count}`);
  const gap = edgeGap(look, feet, goal.weighed);
  assert.ok(gap, "a gap");
  assert.deepEqual({ dir: gap!.dir.toArray(), length: gap!.length, far: gap!.far.toArray() }, { dir: [-1, 0, 0], length: 4, far: [272, 65, 842] });
  assert.equal(goal.isEnd(gap!.far), true, "the far cell is on the fortress's floor");
  // Longer than EDGE_GAP_MAX, or no floor under the feet: none.
  assert.equal(edgeGap(look, new Vec3(278, 65, 842), goal.weighed), null, "off the bridge: no floor under the feet");
  assert.ok(EDGE_GAP_MAX >= 4);
});

test("the walk onto the fortress builds of netherrack, and of nether bricks too (10b, z10a-s5: 3 cobblestone, then none, with 80 cobbled deepslate and 36 netherrack)", () => {
  const f = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "testing", "fixtures", "bisect-fortress.json.gz"))).toString());
  const fixture: SiteFixture = { name: "bisect", dim: "the_nether", kept: f.kept, from: "", palette: f.palette, rows: f.rows };
  const bot = plannerBot(fixture, { x: 10734, y: 37, z: 14504 }, [["netherrack", 64], ["cobbled_deepslate", 40], ["nether_bricks", 8], ["iron_pickaxe", 1]]);
  const look = (p: Vec3): { name: string; boundingBox: string } | null => bot.blockAt(p) as unknown as { name: string; boundingBox: string } | null;
  const goal = new GoalOntoFortress(look, { x: 10733, z: 14510 }, 59, 16, { x: 10734.5, y: 37, z: 14504.5 });
  const usual = bot.pathfinder.movements as unknown as { countScaffoldingItems(): number };
  const walking = accessMovements(bot, usual);
  // The plugin's own list is dirt and cobblestone (and end stone); since 10j the walk's movements add the plain blocks
  // (walkOn.ts plainScaffolding: netherrack, cobbled deepslate, ...) but not nether bricks; the walk onto a fortress adds them.
  assert.equal(usual.countScaffoldingItems(), 104);
  assert.equal(walking.countScaffoldingItems(), 112);
  const r = plan(bot, goal, walking);
  assert.equal(r.status, "success");
  assert.ok(r.path.some((n) => n.toPlace.length > 0), "a tower on the way, of netherrack");
});
