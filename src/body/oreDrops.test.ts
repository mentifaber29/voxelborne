// 7w: where a mined ore's drop comes to rest, and when that is out of the pickup's walk (oreDrops.ts), on z1y-s8's
// four deepslate iron ores at y -14 over a cave whose floor was at y -30 (2026-11-22, 14.49 to 14.89 min); the
// vein's next block (vein.ts) and the gather's book of such drops (loot.ts).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import { FAR_BELOW_FEET, dropLanding, dropRest, dropsNote, fallsAway, joinDropsLeft } from "./oreDrops";
import { MINED_WAY, cheapWay, gatherPlan, groundItems, isMinedDrop, lootOnGround, watchLoot } from "./loot";
import { nextVeinBlock, type VeinBot } from "./vein";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => { name: string } };

function put(w: SyncWorld, p: Vec3, name: string): void {
  w.setBlockStateId(p, BlockFor.fromProperties(name, {}, 0).stateId);
}

type Cell = { name: string; boundingBox: string };
const SOLID: Cell = { name: "deepslate", boundingBox: "block" };
const AIR: Cell = { name: "cave_air", boundingBox: "empty" };

/** A column world: `open` says which cells are open; the rest is deepslate; lava or water where `liquid` says. */
function world(open: (p: Vec3) => boolean, liquid: (p: Vec3) => string | null = () => null): (p: Vec3) => Cell {
  return (p) => {
    const l = liquid(p);
    if (l) return { name: l, boundingBox: "empty" };
    return open(p) ? AIR : SOLID;
  };
}

test("z1y-s8's ore at (-16546, -14, 6137) over the cave: its drop falls 15 to rest at y -29; from the ledge at y -16 that falls away", () => {
  // The cave under the ores, open from y -15 down to y -29 (its floor at -30).
  const blockAt = world((p) => p.y <= -15 && p.y >= -29);
  const landing = dropLanding(blockAt, { x: -16546, y: -14, z: 6137 });
  assert.deepEqual(landing, { y: -29, fall: 15, into: "floor" });
  assert.ok(fallsAway(landing, -16), "13 below the feet");
  // The observation at 15.98 had "dropped raw_iron x2 at (-16544.5, -29, 6136.9)". From the cave's floor it is in reach.
  assert.ok(!fallsAway(landing, -29 + FAR_BELOW_FEET - 1));
});

test("a drop that lands in reach is no catch: on the block under it, one or two down by the feet, onto the bot's own floor", () => {
  const floorAt = (y: number) => world((p) => p.y > y);
  assert.equal(dropLanding(floorAt(9), { x: 0, y: 10, z: 0 }).fall, 0, "the block under it holds it");
  assert.ok(!fallsAway(dropLanding(floorAt(9), { x: 0, y: 10, z: 0 }), 10));
  // An ore at head height over the bot's own floor (feet 64, floor 63): it falls 1 to the feet's level.
  const head = dropLanding(floorAt(63), { x: 1, y: 65, z: 0 });
  assert.deepEqual(head, { y: 64, fall: 1, into: "floor" });
  assert.ok(!fallsAway(head, 64));
  // Two below the feet: a step or two down, the pickup's own walk.
  assert.ok(!fallsAway(dropLanding(floorAt(61), { x: 1, y: 65, z: 0 }), 64));
  // Three below: a walk down, the catch.
  assert.ok(fallsAway(dropLanding(floorAt(60), { x: 1, y: 65, z: 0 }), 64));
});

test("into lava it burns: always away; water holds it at its top; no floor in the look: away", () => {
  const lava = dropLanding(world((p) => p.y > 5, (p) => (p.y === 5 ? "lava" : null)), { x: 0, y: 9, z: 0 });
  assert.equal(lava.into, "lava");
  assert.ok(fallsAway(lava, 9));
  const water = dropLanding(world((p) => p.y > 5, (p) => (p.y === 5 ? "water" : null)), { x: 0, y: 9, z: 0 });
  assert.deepEqual(water, { y: 5, fall: 4, into: "water" });
  assert.ok(fallsAway(water, 9));
  assert.ok(!fallsAway(water, 7), "the water two below the feet");
  const none = dropLanding(world(() => true), { x: 0, y: 9, z: 0 });
  assert.equal(none.into, "unknown");
  assert.ok(fallsAway(none, 9));
});

test("the result's words for the drops left: what, how far it fell, where it lies, and that the body fetches it", () => {
  const left = joinDropsLeft([{ item: "raw_iron", count: 1, at: { x: -16545, y: -29, z: 6136 }, fell: 15 }], undefined, [{ item: "raw_iron", count: 1, at: { x: -16553, y: -29, z: 6135 }, fell: 15 }]);
  assert.equal(left.length, 2);
  const words = dropsNote(left);
  assert.match(words, /^1 raw_iron fell 15 blocks, lies at \(-16545, -29, 6136\); 1 raw_iron fell 15 blocks, lies at \(-16553, -29, 6135\): out of the pickup's reach from here\./);
  assert.match(words, /only within a short walk \(8 blocks, 3 down at most\)/);
  assert.equal(dropsNote([]), "");
});

test("the gather's book (the owner's word): an ore's drop the dig left is loot whatever it is, but only a short walk off: 8 blocks, 3 down at most", () => {
  const emitter = new EventEmitter();
  const entities: Record<number, unknown> = {};
  const bot = Object.assign(emitter, { entity: { position: new Vec3(0, 64, 0) }, entities, game: { dimension: "minecraft:overworld" } }) as unknown as Bot;
  watchLoot(bot);
  const drop = (id: number, name: string, at: Vec3): void => {
    entities[id] = { id, name: "item", position: at, getDroppedItem: () => ({ name, count: 1 }) };
    emitter.emit("entitySpawn", entities[id]);
  };
  drop(1, "raw_iron", new Vec3(4, 62, 3)); // 2 down, 5 across: a step down
  drop(2, "raw_iron", new Vec3(4, 50, 3)); // z1y-s8's: 14 down into the cave
  drop(3, "raw_iron", new Vec3(-12, 64, 0)); // 12 across on the level
  drop(4, "raw_iron", new Vec3(-4, 64, 3)); // not the dig's
  assert.deepEqual(lootOnGround(bot).map((l) => l.id), [], "raw iron lying about is no loot by itself");
  for (const id of [1, 2, 3]) emitter.emit("mined_drop_left", id);
  assert.ok(isMinedDrop(bot, 1) && isMinedDrop(bot, 2) && isMinedDrop(bot, 3));
  const seen = lootOnGround(bot);
  assert.deepEqual(seen.map((l) => [l.id, l.mined]).sort(), [[1, true], [2, true], [3, true]]);
  assert.deepEqual(gatherPlan(seen, bot.entity.position, Date.now()).map((l) => l.id), [1], "only the one a short walk off");
  assert.deepEqual(groundItems(bot).map((g) => g.position.y), [62], "the observation names only that one (the result said where the others lie)");
  // The pathfinder's way: 8 blocks at most.
  assert.ok(cheapWay(MINED_WAY, MINED_WAY, false, true));
  assert.ok(!cheapWay(MINED_WAY + 1, MINED_WAY + 1, false, true));
  assert.ok(cheapWay(MINED_WAY + 1, MINED_WAY + 1, false), "the others' bounds as before");
  emitter.emit("playerCollect", bot.entity, entities[1]);
  delete entities[1];
  assert.ok(!isMinedDrop(bot, 1));
});

test("the vein's next block: one whose drop lands in reach before a nearer one whose drop falls into a shaft under it", () => {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  // The bot at (0.5, 64, 0.5) on a stone floor; a wall of stone at x 2 to 4 (y 40 to 68). The vein's first block,
  // dug, at (2, 65, 0); next to it N (2, 64, -1) at the floor's level, and F (2, 65, 1), nearer the eyes, over a
  // shaft dug down from under it to y 41.
  for (let x = -10; x < 10; x++) for (let z = -10; z < 10; z++) for (let y = 40; y <= 63; y++) put(w, new Vec3(x, y, z), "stone");
  for (let x = 2; x <= 4; x++) for (let y = 64; y <= 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(x, y, z), "stone");
  put(w, new Vec3(2, 64, -1), "iron_ore");
  put(w, new Vec3(2, 65, 1), "iron_ore");
  for (let y = 41; y <= 64; y++) put(w, new Vec3(2, y, 1), "air");
  put(w, new Vec3(2, 65, 0), "air");
  const bot = { world: w, registry, entity: { position: new Vec3(0.5, 64, 0.5) }, blockAt: (p: Vec3) => w.getBlock(p) } as unknown as VeinBot;
  const eye = new Vec3(0.5, 65.62, 0.5);
  const first = nextVeinBlock(bot, "iron", [new Vec3(2, 65, 0)], new Set(), eye);
  assert.ok(first, "one of them");
  assert.deepEqual([first.cell.x, first.cell.y, first.cell.z], [2, 64, -1], "the one whose drop stays by the floor first");
  // With the shaft filled the nearer goes first again (the order by distance alone).
  for (let y = 41; y <= 64; y++) put(w, new Vec3(2, y, 1), "stone");
  const again = nextVeinBlock(bot, "iron", [new Vec3(2, 65, 0)], new Set(), eye);
  assert.deepEqual(again && [again.cell.x, again.cell.y, again.cell.z], [2, 65, 1]);
});

test("fell1: a log's drop seen where the log was comes to rest on the floor of the trunk's place, under it", () => {
  // The trunk's place at (5, 3): open from y 200 up, the floor's top block at 199 (the probe's birch of 2026-12-07).
  const at = world((p) => p.y >= 200);
  // Seen 0.6 s after the dig, still in the cell of the log dug three up (the walk went there and set two dirt for it).
  assert.deepEqual(dropRest(at, new Vec3(5.34, 202.75, 3.65)), new Vec3(5.34, 200, 3.65));
  assert.deepEqual(dropRest(at, new Vec3(5.63, 200.27, 3.35)), new Vec3(5.63, 200, 3.35), "a little over the floor: its own cell");
  assert.deepEqual(dropRest(at, new Vec3(5.5, 200, 3.5)), new Vec3(5.5, 200, 3.5), "lying there already");
  // Over a leaf (solid) it rests on the leaf: the cell over it.
  const leaf = world((p) => p.y >= 200 && !(p.y === 204 && p.x === 6));
  assert.deepEqual(dropRest(leaf, new Vec3(6.2, 206.4, 3.5)), new Vec3(6.2, 205, 3.5));
  // No floor a walk goes to: lava under it, or nothing in the look.
  assert.equal(dropRest(world((p) => p.y >= 200, (p) => (p.y === 199 ? "lava" : null)), new Vec3(5.5, 203.2, 3.5)), null);
  assert.equal(dropRest(() => null, new Vec3(5.5, 203.2, 3.5)), null);
});
