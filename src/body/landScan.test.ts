// 6w: mc.nearestLand under a roof, on the blocks of 6w's drownings (testing/fixtures/sites/6w-*.json.gz,
// read from the servers' region files after the runs), and on worlds built in memory.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { columnGround, landFrom, type LandCell } from "./landScan";
import { nearestLand } from "./swim";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}

/** A site's blocks, and rock all round its box (over a cave the world is rock). */
function siteWorld(name: string): (p: Vec3) => LandCell | null {
  const inner = siteLookup(readSite(name));
  return (p) => (inner(p) as LandCell | null) ?? (make("stone") as unknown as LandCell);
}

const botAt = (blockAt: (p: Vec3) => LandCell | null, at: Vec3): Bot => ({ entity: { position: at }, blockAt: (p: Vec3) => blockAt(p) }) as unknown as Bot;

test("z1k A (150 min): from the aquifer at y 3 the land is the stair's step 2 off, not the rock 21 over the bot", () => {
  const world = siteWorld("6w-z1k-aquifer");
  const at = new Vec3(8846.7, 3.8, 843.5);
  // The line's reading (swim.ts): the rock 20 over the bot, as the run was told ({x:8847,y:25,z:844}).
  const old = nearestLand(botAt(world, at), 64);
  assert.ok(old && old.position.y >= 20, `the line's: ${JSON.stringify(old)}`);
  const land = landFrom(world, at, 64, Date.now() + 5000);
  assert.ok(land, "land found");
  assert.ok(land.position.y >= 3 && land.position.y <= 6, JSON.stringify(land));
  assert.ok(land.distance <= 4, JSON.stringify(land));
  // From the drowning's start, 5 off in the water under the roof: the same stair.
  const far = landFrom(world, new Vec3(8841.4, 3.2, 845.5), 64, Date.now() + 5000);
  assert.ok(far && far.position.y <= 8 && Math.abs(far.position.x - 8846) <= 2 && Math.abs(far.position.z - 843) <= 3, JSON.stringify(far));
});

test("z1l C (132 min): in the roofed flooded cave, no land through the rock over it; the dry cave beside it is", () => {
  const world = siteWorld("6w-z1l-flooded");
  const at = new Vec3(19626.7, 33.6, 3383.4);
  const old = nearestLand(botAt(world, at), 64);
  assert.ok(old && old.position.y >= 50, `the line's: ${JSON.stringify(old)}`);
  const land = landFrom(world, at, 64, Date.now() + 5000);
  assert.ok(land, "land found");
  assert.ok(land.position.y <= 37, `no land in the rock over the cave: ${JSON.stringify(land)}`);
  // From where it drowned (19604.6, 25, 3383.4): the dry cave to the west, a few blocks off, below the water's roof.
  const there = landFrom(world, new Vec3(19604.6, 25, 3383.4), 64, Date.now() + 5000);
  assert.ok(there && there.position.y <= 30 && there.distance <= 10, JSON.stringify(there));
});

test("a column's ground: open air over the ground; rock at the top gone through; water under the rock is no land", () => {
  const col = (cells: Record<number, string>, rest = "air") => (p: Vec3): LandCell => make(cells[p.y] ?? rest) as unknown as LandCell;
  // Open sky over grass at 64.
  assert.equal(columnGround(col({ 64: "grass_block", 63: "dirt" }), 0, 0, 84, 24), 64);
  // A cave: rock from 84 down to 41, air 40..36, the floor at 35.
  const cave: Record<number, string> = {};
  for (let y = 41; y <= 84; y++) cave[y] = "stone";
  cave[35] = "stone";
  assert.equal(columnGround(col(cave), 0, 0, 84, 24), 35, "the cave's floor, not the rock at 84");
  // A flooded cave: rock, then water to its roof: no land.
  const flooded: Record<number, string> = {};
  for (let y = 41; y <= 84; y++) flooded[y] = "stone";
  for (let y = 30; y <= 40; y++) flooded[y] = "water";
  assert.equal(columnGround(col(flooded), 0, 0, 84, 24), null);
  // A lake: water under the open air.
  assert.equal(columnGround(col({ 62: "water", 61: "water", 60: "sand" }), 0, 0, 84, 24), null);
});

test("from open water the beach, as before: a floor at most a block over the surface first", () => {
  // The sea's top cell at 62, a beach from x 10 at 62 (feet at 63), a bridge 2 over the water at x 2.
  const world = (p: Vec3): LandCell => {
    if (p.x === 2 && p.y === 64 && p.z === 0) return make("cobblestone") as unknown as LandCell;
    if (p.x >= 10 && p.y <= 62) return make("sand") as unknown as LandCell;
    return make(p.y <= 50 ? "stone" : p.y <= 62 ? "water" : "air") as unknown as LandCell;
  };
  const land = landFrom(world, { x: 0.5, y: 61.5, z: 0.5 }, 40, Date.now() + 5000);
  assert.ok(land && land.distance >= 5 && land.position.y === 63, JSON.stringify(land));
});
