// 6i: the water deaths of the z1, a1 and p1 runs of 2026-11-20, on their own blocks (read from server
// 1's region files: testing/fixtures/sites/6i-*.json.gz) and on worlds built in memory: the box caught
// under an edge, the nearest air a step aside, a pocket's air over a block beside, treading water, the
// flight's legs and the land it climbs out onto.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { airTrailOf, noteAir, pocketWays, wayBack } from "./airPocket";
import { boxCells, caughtAtEdge, nearestLand, planToAir } from "./swim";
import { afloatWanted, doorReach, doorSpot } from "./underwater";
import { landNear, legIntoDrownedWater, standOnLand } from "./waterThreats";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
const data = require("minecraft-data")("1.21.11") as { itemsByName: Record<string, { id: number }> };
/* eslint-enable @typescript-eslint/no-require-imports */

type World = (p: Vec3) => Block | null;
const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}
const at = (name: string, p: Vec3): Block => Object.assign(Object.create(Object.getPrototypeOf(make(name))), make(name), { position: p.clone() }) as Block;

const site = (name: string): World => siteLookup(readSite(name)) as unknown as World;

function botAt(world: World, position: Vec3, extra: Record<string, unknown> = {}): Bot {
  return { entity: { position, velocity: new Vec3(0, 0, 0), onGround: false, effects: {} }, blockAt: world, inventory: { items: () => [] }, oxygenLevel: 8, entities: {}, ...extra } as unknown as Bot;
}

test("the box's cells: its centre's first, then the ones it reaches into off the middle", () => {
  assert.equal(boxCells({ x: 0.5, y: 1, z: 0.5 }).length, 1);
  assert.deepEqual(boxCells({ x: 0.8, y: 1, z: 0.5 }).map((c) => [c.x, c.z]), [[0, 0], [1, 0]]);
  assert.equal(boxCells({ x: 0.1, y: 1, z: 0.9 }).length, 4);
});

test("5m3 i, the third drowning (10.4 min): pinned at y 41.2 under a corner of diorite, the centre's column open to air at 44; in the cell's middle not caught", () => {
  const cave = site("6i-m3i-cave");
  assert.equal(caughtAtEdge(cave, { x: -15338.8, y: 41.2, z: -11793.4 }), true);
  assert.equal(caughtAtEdge(cave, { x: -15338.5, y: 41.2, z: -11793.5 }), false);
  // The first drowning there (3.4 min) was under the cave's ceiling, two cells east of the stair's air: no open column.
  assert.equal(caughtAtEdge(cave, { x: -15336.1, y: 42.2, z: -11793.4 }), false);
});

test("5m3 i: the nearest air by the swim's plan from all three death spots, within 2 s", async () => {
  const cave = site("6i-m3i-cave");
  for (const p of [new Vec3(-15336.1, 42.2, -11793.4), new Vec3(-15338.5, 41.6, -11793.4), new Vec3(-15338.8, 41.2, -11793.4)]) {
    const plan = await planToAir(botAt(cave, p), 4);
    assert.ok(plan, `a plan from ${p}`);
    assert.ok(plan!.seconds <= 2, `${plan!.seconds} s from ${p}`);
  }
});

test("5m3 g, the first drowning (23.7 min): the box under the corner of the pathfinder's bridge laid in the water's top row", async () => {
  const pool = site("6i-m3g-bridge");
  assert.equal(caughtAtEdge(pool, { x: -5870.2, y: 60.2, z: -18672.5 }), true);
  const plan = await planToAir(botAt(pool, new Vec3(-5870.2, 60.2, -18672.5)), 4);
  assert.ok(plan && plan.seconds < 1.5, JSON.stringify(plan));
  // The second (24.9 min), its centre north of the bridge, its box under the edge: a step up there.
  const second = await planToAir(botAt(pool, new Vec3(-5868.3, 60.2, -18671.9)), 4);
  assert.ok(second && second.seconds < 1.5, JSON.stringify(second));
  assert.equal(second!.cells[second!.cells.length - 1].z, -18672, "in the open column north of the bridge");
});

test("6f a1 (33.9 min): the model's granite one over the water right over the head: the nearest air a step aside", async () => {
  const sea = site("6i-a1-bridge");
  const plan = await planToAir(botAt(sea, new Vec3(13238.5, 61.2, 2766.5)), 4);
  assert.ok(plan, "a plan");
  const end = plan!.cells[plan!.cells.length - 1];
  assert.ok(!(end.x === 13238 && end.z === 2766), `not under the granite: ${end}`);
  assert.ok(plan!.seconds < 1.5, `${plan!.seconds} s`);
});

test("6f p1 (16.9 min): under the pond's overhang of dirt, the open water a cell or two west", async () => {
  const pond = site("6i-p1-pond");
  for (const p of [new Vec3(14934.5, 59.2, -40.5), new Vec3(14932.5, 59.2, -40.2)]) {
    const plan = await planToAir(botAt(pond, p), 4);
    assert.ok(plan && plan.seconds < 3, `${JSON.stringify(plan?.seconds)} from ${p}`);
  }
});

test("6f p1 (6.2 min): in the flooded cave its digDown opened, the small pocket of air a few cells off", async () => {
  const cave = site("6i-p1-cave");
  const plan = await planToAir(botAt(cave, new Vec3(14880, -29.8, -85.3)), 4);
  assert.ok(plan && plan.seconds < 4, JSON.stringify(plan?.seconds));
});

test("a start whose own cell gives air with the eyes still in the water (the box caught at an edge): into its middle and up, a plan of one cell", async () => {
  // A pool, water at y 60 and 61, air from 62; a block at (1, 62, 0) over the cell east of the bot's.
  const world: World = (p) => (p.x === 1 && p.y === 62 && p.z === 0 ? at("stone", p) : p.y <= 59 ? at("stone", p) : p.y <= 61 ? at("water", p) : at("air", p));
  const bot = botAt(world, new Vec3(0.8, 60.2, 0.5));
  assert.equal(caughtAtEdge(world, bot.entity.position), true);
  const plan = await planToAir(bot, 4);
  assert.deepEqual(plan?.cells.map((c) => [c.x, c.y, c.z]), [[0, 60, 0]]);
});

test("z1b A (62.6 min): a pocket's air over a block beside (the model's dirt set into its lowest cell): dug from here, then up into it", () => {
  // A flooded tunnel along x (water at y 1 and 2), the ceiling at 3; over the bot's own cell obsidian (no
  // pocket there); at (1, 3, 0) dirt with the pocket's air over it at (1, 4, 0), shut in by stone.
  const world: World = (p) => {
    if (p.z === 0 && Math.abs(p.x) <= 8 && (p.y === 1 || p.y === 2)) return at("water", p);
    if (p.x === 0 && p.y === 3 && p.z === 0) return at("obsidian", p);
    if (p.x === 1 && p.y === 3 && p.z === 0) return at("dirt", p);
    if (p.x === 1 && p.y === 4 && p.z === 0) return at("air", p);
    return at("stone", p);
  };
  const items = [{ name: "stone_pickaxe", type: data.itemsByName.stone_pickaxe.id, count: 1 }];
  const bot = { oxygenLevel: 6, entity: { position: new Vec3(0.5, 1, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, effects: {} }, inventory: { items: () => items }, blockAt: world } as unknown as Bot;
  const ceiling = pocketWays(bot).find((w) => w.kind === "ceiling");
  assert.ok(ceiling && ceiling.kind === "ceiling", JSON.stringify(pocketWays(bot).map((w) => w.kind)));
  assert.deepEqual([ceiling.dig.x, ceiling.dig.y, ceiling.dig.z], [1, 3, 0]);
  assert.ok(ceiling.seconds < 6, `${ceiling.seconds} s`);
  // Water over that dirt instead (a thin roof under the sea): no pocket there (the stone of the cell west is one).
  const wet: World = (p) => (p.x === 1 && p.y === 4 && p.z === 0 ? at("water", p) : world(p));
  assert.equal(pocketWays({ ...bot, blockAt: wet } as unknown as Bot).find((w) => w.kind === "ceiling" && w.dig.x === 1), undefined);
});

test("treading water: in open water with the surface over the whole box; not under a ceiling, not standing in the shallows with the eyes out, not on land", () => {
  const sea: World = (p) => (p.y <= 50 ? at("stone", p) : p.y <= 62 ? at("water", p) : at("air", p));
  assert.equal(afloatWanted(botAt(sea, new Vec3(0.5, 59, 0.5))), true, "two under the surface");
  assert.equal(afloatWanted(botAt(sea, new Vec3(0.5, 52, 0.5))), false, "on a sea bed ten under: the air reflex's");
  assert.equal(afloatWanted(botAt(sea, new Vec3(0.5, 61.6, 0.5))), true, "at the surface, floating");
  const cave: World = (p) => (p.y === 63 ? at("stone", p) : sea(p));
  assert.equal(afloatWanted(botAt(cave, new Vec3(0.5, 60, 0.5))), false, "under a ceiling: the air reflex's");
  const edge: World = (p) => (p.x === 1 && p.y === 63 ? at("stone", p) : sea(p));
  assert.equal(afloatWanted(botAt(edge, new Vec3(0.8, 60.5, 0.5))), false, "the box under a block beside");
  const shallow: World = (p) => (p.y <= 61 ? at("stone", p) : p.y === 62 ? at("water", p) : at("air", p));
  assert.equal(afloatWanted({ ...botAt(shallow, new Vec3(0.5, 62, 0.5)), entity: { position: new Vec3(0.5, 62, 0.5), onGround: true } } as unknown as Bot), false, "standing in the shallows");
  const land: World = (p) => (p.y <= 62 ? at("stone", p) : at("air", p));
  assert.equal(afloatWanted(botAt(land, new Vec3(0.5, 63, 0.5))), false, "on land");
});

test("the old flight's legs near a drowned: none into the water while one leads over land; with no drowned about, any", () => {
  // Land (stone to 62) at x <= 5, the sea east of it.
  const coast: World = (p) => (p.x <= 5 ? (p.y <= 62 ? at("stone", p) : at("air", p)) : p.y <= 50 ? at("stone", p) : p.y <= 62 ? at("water", p) : at("air", p));
  const drowned = { 7: { name: "drowned", position: new Vec3(3.5, 63, 0.5), isValid: true } };
  const bot = botAt(coast, new Vec3(0.5, 63, 0.5), { entities: drowned });
  assert.equal(legIntoDrownedWater(bot, { x: 12, z: 0 }), true, "east, into the sea");
  assert.equal(legIntoDrownedWater(bot, { x: -12, z: 0 }), false, "west, over land");
  assert.equal(legIntoDrownedWater(botAt(coast, new Vec3(0.5, 63, 0.5), { entities: {} }), { x: 12, z: 0 }), false, "no drowned about");
});

test("land from the water: a floor a block over the water's surface is climbed onto, one two over it is not (6f a1's bridge)", () => {
  // The water's top cell at 62. A bridge at 64 (feet at 65) and a beach at 62 (feet at 63).
  const look = (bridge: boolean, beach: boolean, step = false): World => (p) => {
    if (bridge && p.x === 2 && p.y === 64 && p.z === 0) return at("cobblestone", p);
    if (beach && p.x >= 10 && p.y <= 62) return at("sand", p);
    if (step && p.x === 5 && p.y === 63 && p.z === 0) return at("stone", p);
    return p.y <= 50 ? at("stone", p) : p.y <= 62 ? at("water", p) : at("air", p);
  };
  assert.equal(standOnLand(look(true, false), 2, 0, 62, true), null, "two over the surface");
  assert.equal(standOnLand(look(true, false), 2, 0, 62), 65, "the old reading, as before away from the water");
  assert.equal(standOnLand(look(false, false, true), 5, 0, 62, true), 64, "a block one over the water's top: climbed onto");
  const pick = landNear(look(true, true), { x: 0.5, y: 61.5, z: 0.5 }, 62, []);
  assert.ok(pick && pick.at.x >= 5, JSON.stringify(pick));
  // mc.nearestLand from the water: the beach (10 off) before the bridge (2 off); the bridge when it is all there is.
  const bot = (bridge: boolean, beach: boolean): Bot => ({ entity: { position: new Vec3(0.5, 61.5, 0.5) }, blockAt: (p: Vec3) => look(bridge, beach)(p) }) as unknown as Bot;
  assert.ok((nearestLand(bot(true, true), 40)?.distance ?? 0) >= 5, JSON.stringify(nearestLand(bot(true, true), 40)));
  assert.equal(nearestLand(bot(true, false), 40)?.position.y, 65);
});

test("the door's floor for the air reflex: as far down as the air lasts for (5m3 i: pressed under the cave's ceiling, the floor 6 down)", () => {
  // Stone floor at y 0, water to 20.
  const sea: World = (p) => (p.y <= 0 ? at("stone", p) : p.y <= 20 ? at("water", p) : at("air", p));
  assert.equal(doorSpot(sea, { x: 0.5, y: 7, z: 0.5 }), null, "the 4o reach, 2.5 down: none");
  assert.deepEqual(doorSpot(sea, { x: 0.5, y: 7, z: 0.5 }, doorReach(8))?.cell.y, 1, "at 8 of 20: 8 down");
  assert.equal(doorReach(8), 8);
  assert.ok(doorReach(4) < 5 && doorReach(4) >= 2.5, `at 4 of 20: ${doorReach(4)}`);
  assert.equal(doorReach(1), 2.5, "never under the 4o reach");
});

test("the way back: not to a trail point whose air a block now cuts off (a pocket's lowest cell filled again under the eyes)", () => {
  // The tunnel of the pocket drill: water at y 1 and 2 along x, its ceiling at 3; the pocket at (1, 4..5, 0) over (1, 3, 0).
  const tunnel = (dirt: boolean): World => (p) => {
    if (p.z === 0 && Math.abs(p.x) <= 8 && (p.y === 1 || p.y === 2)) return at("water", p);
    if (p.x === 1 && (p.y === 4 || p.y === 5) && p.z === 0) return at("air", p);
    if (p.x === 1 && p.y === 3 && p.z === 0) return at(dirt ? "dirt" : "air", p);
    return at("stone", p);
  };
  const bot = (dirt: boolean): Bot => ({ entity: { position: new Vec3(-3.5, 1, 0.5) }, blockAt: tunnel(dirt) }) as unknown as Bot;
  // The breath in the pocket, its feet at 2.9 (the eyes at 4.5, in the pocket's air).
  const open = bot(false);
  noteAir(airTrailOf(open), { x: 1.7, y: 2.9, z: 0.5 }, Date.now());
  assert.equal(wayBack(open)?.kind, "back", "the pocket open: back to it");
  const shut = bot(true);
  noteAir(airTrailOf(shut), { x: 1.7, y: 2.9, z: 0.5 }, Date.now());
  assert.equal(wayBack(shut), null, "the dirt back in its lowest cell: no way back there");
});
