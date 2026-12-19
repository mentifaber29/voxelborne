// What the eyes reach (phase 5g), in a world built in memory with the game's own block states.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { blockInSight, entityInSight, entityRenderDistance, lineOfSight, viewDistance, visibleSurface } from "./sight";
import { compassDirection, soundSource } from "./hearing";
import { VANILLA, describePerception, parsePerception, perceivedFindBlocks, resolvePerception, setPerception } from "./perception";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void };

function world(): SyncWorld {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  return w;
}

function put(w: SyncWorld, p: Vec3, name: string, properties: Record<string, unknown> = {}): void {
  w.setBlockStateId(p, BlockFor.fromProperties(name, properties, 0).stateId);
}

/** A bot standing at (0.5, 64, 0.5) on a stone floor; eyes at 65.62. */
function botIn(w: SyncWorld, dimension = "overworld"): Bot {
  for (let x = -20; x < 20; x++) for (let z = -20; z < 20; z++) put(w, new Vec3(x, 63, z), "stone");
  return {
    world: w,
    registry,
    version: "1.21.11",
    entity: { position: new Vec3(0.5, 64, 0.5), eyeHeight: 1.62 },
    game: { dimension: `minecraft:${dimension}`, serverViewDistance: 10 },
    settings: { viewDistance: "far" },
    blockAt: (p: Vec3) => w.getBlock(p)
  } as unknown as Bot;
}

const eye = new Vec3(0.5, 65.62, 0.5);

test("a block behind a stone wall is out of sight; behind glass, a fence or barriers it is seen", () => {
  const w = world();
  const bot = botIn(w);
  const ore = new Vec3(5, 64, 0);
  put(w, ore, "diamond_ore");
  assert.equal(blockInSight(bot, ore), true, "in the open");
  for (let y = 64; y < 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(3, y, z), "stone");
  assert.equal(blockInSight(bot, ore), false, "behind stone");
  for (let y = 64; y < 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(3, y, z), "glass");
  assert.equal(blockInSight(bot, ore), true, "through glass");
  for (let y = 64; y < 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(3, y, z), "barrier");
  assert.equal(blockInSight(bot, ore), true, "through barriers");
  for (let y = 64; y < 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(3, y, z), "oak_fence", { north: false, south: false, east: false, west: false, waterlogged: false });
  assert.equal(blockInSight(bot, ore), true, "between fence posts");
  for (let y = 64; y < 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(3, y, z), "tinted_glass");
  assert.equal(blockInSight(bot, ore), false, "tinted glass hides it");
});

test("lava and water: lava hides what is behind it, water does not", () => {
  const w = world();
  const bot = botIn(w);
  const ore = new Vec3(5, 64, 0);
  put(w, ore, "gold_ore");
  for (let y = 64; y < 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(3, y, z), "water");
  assert.equal(blockInSight(bot, ore), true, "through water");
  for (let y = 64; y < 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(3, y, z), "lava");
  assert.equal(blockInSight(bot, ore), false, "not through lava");
});

test("a buried block is out of sight; the block one under the floor's surface too, the floor's own top is seen", () => {
  const w = world();
  const bot = botIn(w);
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) put(w, new Vec3(x, 62, z), "stone");
  put(w, new Vec3(2, 62, 2), "iron_ore");
  assert.equal(blockInSight(bot, new Vec3(2, 62, 2)), false, "under the floor");
  assert.equal(blockInSight(bot, new Vec3(2, 63, 2)), true, "the floor itself");
});

test("an entity behind a wall is out of sight; a dropped item is not drawn beyond 16 blocks, a zombie up to about 67", () => {
  const w = world();
  const bot = botIn(w);
  const zombie = { position: new Vec3(6.5, 64, 0.5), width: 0.6, height: 1.95 } as unknown as Entity;
  assert.equal(entityInSight(bot, zombie, eye), true);
  for (let y = 64; y < 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(3, y, z), "cobblestone");
  assert.equal(entityInSight(bot, zombie, eye), false, "behind the wall");
  assert.equal(Math.round(entityRenderDistance({ width: 0.25, height: 0.25 } as unknown as Entity)), 16);
  assert.equal(Math.round(entityRenderDistance(zombie)), 67);
  const item = { position: new Vec3(0.5, 64, -18.5), width: 0.25, height: 0.25 } as unknown as Entity;
  assert.equal(entityInSight(bot, item, eye), false, "an item 19 blocks off");
});

test("the view distance: the server's chunks in the overworld, the Nether's fog at half of it", () => {
  const w = world();
  assert.equal(viewDistance(botIn(w)), 160);
  assert.equal(viewDistance(botIn(world(), "the_nether")), 80);
});

test("a line ends in its target cell even when that cell is a solid block", () => {
  const w = world();
  const bot = botIn(w);
  put(w, new Vec3(4, 65, 0), "stone");
  assert.equal(lineOfSight(bot, eye, new Vec3(4.01, 65.5, 0.5), new Vec3(4, 65, 0)), true);
  assert.equal(lineOfSight(bot, eye, new Vec3(4.5, 65.5, 0.5)), false, "without a target the stone hides the point inside it");
});

test("hearing: the compass direction toward a sound, and what made it", () => {
  assert.equal(compassDirection({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -10 }), "north");
  assert.equal(compassDirection({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 10 }), "south-east");
  assert.equal(compassDirection({ x: 0, y: 0, z: 0 }, { x: -10, y: 0, z: -1 }), "west");
  assert.equal(compassDirection({ x: 0, y: 0, z: 0 }, { x: 0.2, y: 5, z: 0.3 }), "here");
  assert.equal(soundSource("minecraft:entity.zombie.ambient"), "zombie");
  assert.equal(soundSource("entity.lightning_bolt.thunder"), "thunder");
  assert.equal(soundSource("block.stone.break"), "stone");
  assert.equal(soundSource("ambient.cave"), "ambient.cave");
});

test("perception settings: the modes, their settings, and which source wins", () => {
  assert.deepEqual(parsePerception("vanilla"), { mode: "vanilla" });
  assert.deepEqual(parsePerception(" open:radius=48,walls=off "), { mode: "open", radius: 48, throughWalls: false });
  assert.deepEqual(parsePerception("vanilla:hearing=off"), { mode: "vanilla", hearing: false });
  assert.throws(() => parsePerception("xray"), /neither open nor vanilla/);
  assert.throws(() => parsePerception("vanilla:radius=10"), /no setting of vanilla/);
  assert.equal(describePerception({ mode: "open", radius: 48, throughWalls: false }), "open:radius=48,walls=off");
  const env = { MC_PERCEPTION: "open" } as NodeJS.ProcessEnv;
  assert.deepEqual(resolvePerception({ flag: "vanilla", env, scenario: "open", fallback: "open" }), { perception: { mode: "vanilla" }, from: "flag" });
  assert.deepEqual(resolvePerception({ env, scenario: "vanilla", fallback: "vanilla" }), { perception: { mode: "open" }, from: "env" });
  assert.deepEqual(resolvePerception({ env: {} as NodeJS.ProcessEnv, scenario: "open", fallback: "vanilla" }), { perception: { mode: "open" }, from: "scenario" });
  assert.deepEqual(resolvePerception({ env: {} as NodeJS.ProcessEnv, fallback: "vanilla" }), { perception: { mode: "vanilla" }, from: "default" });
});

test("vanilla findBlocks finds a far cliff of a common block when the nearest ones are all buried (5i, review)", () => {
  const w = world();
  const bot = botIn(w);
  // Andesite under the whole floor, out of sight; an andesite wall 25 blocks east, in sight.
  for (let x = -20; x < 20; x++) for (let z = -20; z < 20; z++) for (let y = 60; y < 63; y++) put(w, new Vec3(x, y, z), "andesite");
  for (let y = 64; y < 70; y++) for (let z = -4; z <= 4; z++) put(w, new Vec3(25, y, z), "andesite");
  const seen = visibleSurface(bot, 64);
  assert.ok(seen.has("25,66,0"), "the wall is seen");
  assert.ok(!seen.has("0,61,0"), "the buried andesite is not");
  // The nearest candidates mineflayer would give: buried ones only.
  const buried: Vec3[] = [];
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) buried.push(new Vec3(x, 62, z));
  (bot as unknown as { findBlocks: () => Vec3[]; on: () => void }).findBlocks = () => buried;
  (bot as unknown as { on: () => void }).on = () => undefined;
  setPerception(bot, VANILLA);
  const found = perceivedFindBlocks(bot, "andesite", { maxDistance: 64, count: 5 });
  assert.ok(found.length > 0 && found.every((b) => b.position.x === 25), JSON.stringify(found));
});
